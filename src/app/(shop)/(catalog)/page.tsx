export const revalidate = 60; //60 seg

import type { Metadata } from 'next';
import { getMenuLinks, getPaginatedProductsWithImages } from "@/actions";
import { getFeaturedAttributeValues } from "@/actions/catalog/get-featured-attribute-values";
import { Pagination, ProductGrid } from "@/components";
import { CategoryQuickLinks } from "@/components/home/CategoryQuickLinks";
import { ShopByAttribute } from "@/components/home/ShopByAttribute";
import { storefront } from "@/config/storefront";
import { DEFAULT_OG_IMAGE } from "@/config/og";

export const metadata: Metadata = {
  title: 'Accesorios para celular — Fundas, Cargadores y más',
  description:
    'Comprá accesorios para celular en iOS Pro: fundas para iPhone, cargadores, auriculares y protectores de pantalla. Envíos a todo Argentina.',
  openGraph: {
    title: 'iOS Pro — Accesorios para celular en Argentina',
    description:
      'Fundas, cargadores, auriculares y protectores de pantalla para iPhone y Samsung. Envíos a todo el país.',
    url: '/',
    type: 'website',
    images: [DEFAULT_OG_IMAGE],
  },
  alternates: {
    canonical: '/',
  },
};

interface Props {
  searchParams: Promise<{
    page?: string
  }>
}

export default async function ShopPage({searchParams} : Props) {
  const resolvedSearchParams = await searchParams;
  const page = resolvedSearchParams.page ? parseInt(resolvedSearchParams.page) : 1

  const [productsResult, featuredAttribute, menuLinks] = await Promise.all([
    getPaginatedProductsWithImages({ page }),
    storefront.home.shopByAttribute.attributeNames
      ? getFeaturedAttributeValues(
          storefront.home.shopByAttribute.attributeNames,
          storefront.home.shopByAttribute.limit,
          storefront.home.shopByAttribute.sortBy
        )
      : Promise.resolve({ ok: true, attribute: null, values: [] }),
    storefront.home.categories.enabled
      ? getMenuLinks()
      : Promise.resolve({ ok: true, data: [] as any[] }),
  ]);

  const { products, totalPages } = productsResult;
  const categories = (menuLinks.ok ? menuLinks.data : []) as any[];

  const hasProducts = products.length > 0;
  const emptyStateTitle = page > 1
    ? 'No encontramos más productos para mostrar'
    : 'No hay productos disponibles en este momento';
  const emptyStateMessage = page > 1
    ? 'Probá con otra búsqueda o volvé a intentarlo más tarde.'
    : 'Estamos preparando novedades para vos. Volvé pronto para ver nuestro catálogo.';

  const showShopByAttribute = storefront.home.shopByAttribute.attributeNames && featuredAttribute.values.length > 0;
  const showCategories = storefront.home.categories.enabled && categories.length > 0;
  const showQuickLinks = showShopByAttribute || showCategories;

  return (
    <>
      <header className="max-md:px-4 mt-3 mb-4">
        <h1 className="text-2xl sm:text-3xl font-semibold text-gray-900 leading-tight">
          Accesorios para celular
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Fundas, cargadores, auriculares y más
        </p>
      </header>

      {showQuickLinks && (
        <section className="max-md:px-4 mb-5 flex flex-col gap-2">
          {showShopByAttribute && (
            <ShopByAttribute
              data={featuredAttribute}
              titleOverride={storefront.home.shopByAttribute.title}
            />
          )}

          {showCategories && (
            <CategoryQuickLinks
              categories={categories}
              title={storefront.home.categories.title}
              limit={storefront.home.categories.limit}
            />
          )}
        </section>
      )}

      <section className="max-md:px-4 mb-3">
        <h2 className="text-base font-semibold text-gray-900">{storefront.home.newArrivals.title}</h2>
      </section>

      {hasProducts ? (
        <>
          <ProductGrid
            products={products}
          />

          <Pagination totalPages={totalPages} />
        </>
      ) : (
        <div className="mt-8 rounded-lg border border-dashed border-gray-300 bg-white p-10 text-center">
          <h2 className="text-xl font-semibold text-gray-800">{emptyStateTitle}</h2>
          <p className="mt-2 text-sm text-gray-500">
            {emptyStateMessage}
          </p>
        </div>
      )}

    </>
  );
}
