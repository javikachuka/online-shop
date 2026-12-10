import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";

import { prisma } from "@/lib/prisma";
import { SITE_INDEXABLE, SITE_URL } from "@/config/site";

// El build de producción corre sin base de datos (ver Dockerfile), así que el
// sitemap no puede prerenderizarse. Se renderiza en el primer request y las
// consultas quedan cacheadas una hora; las server actions del admin invalidan
// el tag "sitemap" para que el cambio se vea al instante.
export const dynamic = "force-dynamic";

type CategoryNode = {
  id: string;
  slug: string;
  parentId: string | null;
  isEnabled: boolean;
  // `take: 1`: solo interesa saber si la categoría tiene al menos un producto
  // activo con alguna variante activa.
  products: { productId: string }[];
};

/**
 * Arma la ruta completa (`/categoria/padre/hijo`) subiendo por `parentId`.
 * Devuelve `null` si la cadena está rota o si algún ancestro está desactivado:
 * `getCategoryBySlugPath` exige que toda la jerarquía esté activa para resolver.
 */
function buildCategoryPath(
  category: CategoryNode,
  byId: Map<string, CategoryNode>
): string | null {
  const segments: string[] = [];
  const visited = new Set<string>();
  let current: CategoryNode | undefined = category;

  while (current) {
    if (visited.has(current.id)) return null; // ciclo en parentId
    visited.add(current.id);

    if (!current.isEnabled) return null;
    segments.unshift(current.slug);

    current = current.parentId ? byId.get(current.parentId) : undefined;
  }

  return `/categoria/${segments.join("/")}`;
}

const getEntries = unstable_cache(
  async (): Promise<MetadataRoute.Sitemap> => {
    const [categories, products] = await Promise.all([
      prisma.category.findMany({
        select: {
          id: true,
          slug: true,
          parentId: true,
          isEnabled: true,
          products: {
            where: {
              product: {
                isEnabled: true,
                variants: { some: { isEnabled: true } },
              },
            },
            select: { productId: true },
            take: 1,
          },
        },
      }),
      prisma.product.findMany({
        where: {
          isEnabled: true,
          variants: { some: { isEnabled: true } },
        },
        select: { slug: true, updatedAt: true, createdAt: true },
      }),
    ]);

    const byId = new Map(categories.map((category) => [category.id, category]));

    const urls: MetadataRoute.Sitemap = [
      {
        url: `${SITE_URL}/`,
        changeFrequency: "daily",
        priority: 1,
      },
    ];

    for (const category of categories) {
      // Sin productos activos la categoría es una página sin contenido propio.
      if (category.products.length === 0) continue;

      const path = buildCategoryPath(category, byId);
      if (!path) continue;

      urls.push({
        url: `${SITE_URL}${path}`,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }

    for (const product of products) {
      urls.push({
        url: `${SITE_URL}/product/${product.slug}`,
        // String para que sobreviva el round-trip JSON del cache de datos.
        lastModified: (product.updatedAt ?? product.createdAt).toISOString(),
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }

    return urls;
  },
  ["sitemap-entries"],
  { revalidate: 3600, tags: ["sitemap"] }
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // En staging y previews el sitemap existe pero vacío: publicar el listado de
  // URLs de producción (o peor, las del propio entorno) es una fuga. En
  // `next dev` sí se genera completo para poder verificarlo localmente.
  if (!SITE_INDEXABLE && process.env.NODE_ENV !== "development") {
    return [];
  }

  return getEntries();
}
