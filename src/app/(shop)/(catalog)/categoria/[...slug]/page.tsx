export const revalidate = 604800 // 7 días

import { getProductsByCategorySlug } from '@/actions';
import { getCategoryBySlugPath } from '@/actions/category/getCategoryBySlugPath';
import { Pagination, ProductGrid, Title } from '@/components';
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

export default async function CategoryPage({ params, searchParams }: Props) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  const slugArray = resolvedParams.slug || [];
  const page = resolvedSearchParams.page ? parseInt(resolvedSearchParams.page) : 1;

  // Busca la categoría actual por la ruta completa
  const category = await getCategoryBySlugPath(slugArray);
  if (!category) notFound();
  
  // Obtiene los productos paginados de la categoría usando el id
  const { products, currentPage, totalPages } = await getProductsByCategoryId({ id: category.id, page });

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Inicio', url: `${SITE_URL}/` },
    ...(await getCategoryBreadcrumb(category.id)),
  ]);

  
  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />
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
  { params }: Props,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const resolvedParams = await params;
  const slugArray = resolvedParams.slug || [];
  const category = await getCategoryBySlugPath(slugArray);

  if (!category) {
    return {
      title: "Categoría no encontrada",
      description: "La categoría solicitada no existe.",
    };
  }

  return {
    title: category.name,
    description: category.description || `Productos de la categoría ${category.name}`,
    openGraph: {
      title: category.name,
      description: category.description || `Productos de la categoría ${category.name}`,
      // Las páginas de categoría no tienen imagen propia: usan la default del sitio.
      images: [DEFAULT_OG_IMAGE],
    },
  };
}