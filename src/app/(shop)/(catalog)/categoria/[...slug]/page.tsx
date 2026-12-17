export const revalidate = 604800 // 7 días

import { getProductsByCategorySlug } from '@/actions';
import { getCategoryBySlugPath } from '@/actions/category/getCategoryBySlugPath';
import { Breadcrumb, Pagination, ProductGrid, Title } from '@/components';
import { notFound } from 'next/navigation';
import { Metadata, ResolvingMetadata } from "next";
import { getProductsByCategoryId } from '@/actions/category/getProductsByCategoryId';
import { DEFAULT_OG_IMAGE } from '@/config/og';
import { SITE_URL } from '@/config/site';
import { getCategoryBreadcrumb } from '@/lib/category-breadcrumb';
import { buildBreadcrumbJsonLd } from '@/lib/structured-data';
import { JsonLd } from '@/components/seo/JsonLd';

interface Props {
  params: Promise<{
    slug: string[];
  }>;
  searchParams: Promise<{
    page?: string;
  }>;
}

/**
 * Normaliza el número de página de la query string. Valores inválidos o < 1
 * caen a la página 1, que es la canonica sin query.
 */
const normalizePage = (value?: string): number => {
  const page = Number.parseInt(value ?? '', 10);
  return Number.isFinite(page) && page > 1 ? page : 1;
};

const buildCategoryCanonical = (slugArray: string[], page: number): string => {
  const base = `/categoria/${slugArray.join('/')}`;
  // La pagina 1 (y ?page=1) canonica a la URL limpia; las demas se autorreferencian.
  return page > 1 ? `${base}?page=${page}` : base;
};

export default async function CategoryPage({ params, searchParams }: Props) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const slugArray = resolvedParams.slug || [];
  const page = normalizePage(resolvedSearchParams.page);

  // Busca la categoría actual por la ruta completa
  const category = await getCategoryBySlugPath(slugArray);
  if (!category) notFound();
  
  // Obtiene los productos paginados de la categoría usando el id
  const [{ products, currentPage, totalPages }, categoryBreadcrumb] = await Promise.all([
    getProductsByCategoryId({ id: category.id, page }),
    getCategoryBreadcrumb(category.id),
  ]);

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Inicio', url: `${SITE_URL}/` },
    ...categoryBreadcrumb,
  ]);

  const breadcrumbItems = [
    { name: 'Inicio', href: '/' },
    ...categoryBreadcrumb.map((item) => ({ name: item.name, href: item.href })),
  ];

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
      <Breadcrumb items={breadcrumbItems} className="mt-4 mb-1" />
      <Title
        title={category.name}
        subtitle={category.description || ''}
        className="mb-2"
      />
      <ProductGrid products={products} />
      {products.length === 0 ? (
        <div className="text-center text-gray-500 my-8">
          No existen productos en esta categoría aún.
        </div>
      ) : (
        <Pagination totalPages={totalPages} />
      )}
    </>
  );
}

export async function generateMetadata(
  { params, searchParams }: Props,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const slugArray = resolvedParams.slug || [];
  const category = await getCategoryBySlugPath(slugArray);

  if (!category) {
    return {
      title: "Categoría no encontrada",
      description: "La categoría solicitada no existe.",
    };
  }

  const page = normalizePage(resolvedSearchParams.page);

  return {
    title: category.name,
    description: category.description || `Productos de la categoría ${category.name}`,
    alternates: {
      canonical: buildCategoryCanonical(slugArray, page),
    },
    openGraph: {
      title: category.name,
      description: category.description || `Productos de la categoría ${category.name}`,
      // Las páginas de categoría no tienen imagen propia: usan la default del sitio.
      images: [DEFAULT_OG_IMAGE],
    },
  };
}