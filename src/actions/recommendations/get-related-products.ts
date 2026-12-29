'use server'

import { prisma } from "@/lib/prisma";
import { withDbRetry } from "@/lib/db-retry";
import { productGridInclude } from "@/lib/product-grid-include";
import { storefront } from "@/config/storefront";
import { isColorAttributeName } from "@/utils/color-dots";
import type { Product } from "@/interfaces";

const COMPATIBLE_ATTRIBUTES = (storefront.home.shopByAttribute.attributeNames ?? [])
  .map((name) => name.toLowerCase());

interface ScoredCandidate {
  id: string;
  score: number;
  sales: number;
  inStock: boolean;
  createdAt: Date;
  title: string;
}

// Sugerencias basadas en similitud de catálogo (atributos, categorías y tags),
// sin depender de sesión ni de historial: la ficha de producto se sirve con ISR.
// Si no hay coincidencias, el desempate por ventas/novedad completa el bloque.
export const getRelatedProducts = async (
  productId: string,
  limit: number = storefront.product.relatedProducts.limit
): Promise<Product[]> => {
  const safeLimit = Math.min(Math.max(Math.floor(limit), 0), 12);
  if (safeLimit === 0) return [];

  try {
    const current = await withDbRetry(() => prisma.product.findUnique({
      where: { id: productId },
      select: {
        categories: { select: { categoryId: true } },
        tags: true,
        variants: {
          where: { isEnabled: true },
          select: {
            attributes: {
              select: {
                attributeId: true,
                valueId: true,
                attribute: { select: { name: true } },
              },
            },
          },
        },
      },
    }));

    if (!current) return [];

    const currentCategoryIds = new Set(current.categories.map((c) => c.categoryId));
    const mainCategoryId = current.categories[0]?.categoryId ?? null;
    const currentTags = new Set(current.tags.map((t) => t.toLowerCase()));
    const currentAttributeValues = new Map<string, string>();
    for (const variant of current.variants) {
      for (const attr of variant.attributes) {
        currentAttributeValues.set(`${attr.attributeId}:${attr.valueId}`, attr.attribute.name);
      }
    }

    const candidates = await withDbRetry(() => prisma.product.findMany({
      where: {
        isEnabled: true,
        id: { not: productId },
        variants: { some: { isEnabled: true } },
      },
      select: {
        id: true,
        title: true,
        createdAt: true,
        tags: true,
        categories: { select: { categoryId: true } },
        variants: {
          where: { isEnabled: true },
          select: {
            stock: true,
            attributes: {
              select: {
                attributeId: true,
                valueId: true,
                attribute: { select: { name: true } },
              },
            },
          },
        },
      },
    }));

    if (candidates.length === 0) return [];

    const sales = await withDbRetry(() => prisma.orderItem.groupBy({
      by: ['productId'],
      where: {
        productId: { in: candidates.map((c) => c.id) },
        order: {
          isPaid: true,
          orderStatus: { notIn: ['cancelled', 'expired'] },
        },
      },
      _sum: { quantity: true },
    }));
    const salesByProduct = new Map(sales.map((s) => [s.productId, s._sum.quantity ?? 0]));

    const scored: ScoredCandidate[] = candidates.map((candidate) => {
      let score = 0;

      // Atributos compartidos: prioriza Modelo/Compatibilidad y descarta colores.
      const sharedAttributes = new Set<string>();
      for (const variant of candidate.variants) {
        for (const attr of variant.attributes) {
          if (isColorAttributeName(attr.attribute.name)) continue;
          const key = `${attr.attributeId}:${attr.valueId}`;
          if (!currentAttributeValues.has(key) || sharedAttributes.has(key)) continue;
          sharedAttributes.add(key);
          const name = (currentAttributeValues.get(key) ?? attr.attribute.name).toLowerCase();
          score += COMPATIBLE_ATTRIBUTES.includes(name) ? 4 : 3;
        }
      }

      const sharedCategories = candidate.categories.filter((c) =>
        currentCategoryIds.has(c.categoryId)
      );
      if (sharedCategories.length > 0) {
        score += 2;
        if (mainCategoryId && sharedCategories.some((c) => c.categoryId === mainCategoryId)) {
          score += 1;
        }
      }

      score += Math.min(
        candidate.tags.filter((t) => currentTags.has(t.toLowerCase())).length,
        2
      );

      const inStock = candidate.variants.some((v) => v.stock > 0);
      if (inStock) score += 1;

      return {
        id: candidate.id,
        score,
        sales: salesByProduct.get(candidate.id) ?? 0,
        inStock,
        createdAt: candidate.createdAt,
        title: candidate.title,
      };
    });

    scored.sort((a, b) =>
      b.score - a.score ||
      b.sales - a.sales ||
      Number(b.inStock) - Number(a.inStock) ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      a.title.localeCompare(b.title, 'es')
    );

    const rankedIds = scored.slice(0, safeLimit).map((c) => c.id);
    const products = await withDbRetry(() => prisma.product.findMany({
      where: { id: { in: rankedIds } },
      include: productGridInclude,
    }));

    const byId = new Map(products.map((p) => [p.id, p]));
    return rankedIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  } catch (error) {
    console.log(error);
    return [];
  }
};
