export const revalidate = 604800 // son 7 dias

import { ProductDetailContent } from "@/components/product/ProductDetailContent";
import { getPublicProductBySlug } from "@/lib/product-cache";
import { notFound } from "next/navigation";
import { Metadata, ResolvingMetadata } from "next";
import { ProductVariant } from "@/interfaces";
import { DEFAULT_OG_IMAGE } from "@/config/og";
import { resolveProductImageSrc } from "@/utils/product-image-utils";
import { SITE_URL } from "@/config/site";
import { getPublicCompanyCurrency } from "@/lib/company-cache";
import { getCategoryBreadcrumb } from "@/lib/category-breadcrumb";
import { buildBreadcrumbJsonLd, buildProductJsonLd } from "@/lib/structured-data";
import { JsonLd } from "@/components/seo/JsonLd";
import { Breadcrumb, RelatedProducts } from "@/components";

interface Props {
  params: Promise<{
    slug: string
  }>
}

export async function generateMetadata(
  { params }: Props,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const resolvedParams = await params;
  // read route params
  const slug = resolvedParams.slug
 
  // fetch data
  const product = await getPublicProductBySlug(slug)

  // Un producto desactivado no debe exponer metadata ni ser indexable.
  if (!product || !product.isEnabled) {
    notFound();
  }
 
  // optionally access and extend (rather than replace) parent metadata
  // const previousImages = (await parent).openGraph?.images || []
 
  return {
    title: product?.title || 'Producto no encontrado',
    description: product?.description || ' ',
    openGraph: {
      title: product?.title || 'Producto no encontrado',
      description: product?.description || ' ',
      // Misma regla que ProductImage: Cloudinary (http) tal cual, relativa bajo /products/.
      // Sin imagen propia cae a la default del sitio para no compartir una URL rota.
      images: [resolveProductImageSrc(product?.ProductImage?.[0]?.url, DEFAULT_OG_IMAGE.url)],
    },
    // La variante seleccionada se refleja solo como query params al compartir; para indexación
    // siempre debe consolidarse en la URL base del producto, sin params.
    alternates: {
      canonical: `/product/${slug}`,
    },
  }
}

// Función para obtener los filtros posibles
const getAvailableFilters = (variants: ProductVariant[]) => {
    const filters: { [attributeName: string]: Set<string> } = {};
    variants.forEach((variant) => {
        variant.attributes.forEach((attr) => {
            const attrName = attr.attribute.name;
            if (!filters[attrName]) {
                filters[attrName] = new Set();
            }
            filters[attrName].add(typeof attr.value === 'string' ? attr.value : attr.value.value);
        });
    });
    
    return Object.fromEntries(
        Object.entries(filters).map(([k, v]) => [k, Array.from(v)])
    );
};



export default async function ProductPage({params} : Props) {
  
  const resolvedParams = await params;
  const {slug} = resolvedParams;

  const product = await getPublicProductBySlug(slug)

  // Defensa en profundidad: el action ya filtra por isEnabled.
  if (!product || !product.isEnabled) {
    notFound();
  }
  
  const filters = getAvailableFilters(product.variants || []);  

  const [currency, categoryBreadcrumb] = await Promise.all([
    getPublicCompanyCurrency(),
    getCategoryBreadcrumb(product.categories?.[0]?.categoryId),
  ]);

  const productJsonLd = buildProductJsonLd(product, currency);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Inicio", url: `${SITE_URL}/` },
    ...categoryBreadcrumb,
    { name: product.title, url: `${SITE_URL}/product/${product.slug}` },
  ]);
  const breadcrumbItems = [
    { name: "Inicio", href: "/" },
    ...categoryBreadcrumb.map((item) => ({ name: item.name, href: item.href })),
    { name: product.title, href: `/product/${product.slug}` },
  ];

  return (
    <>
      {productJsonLd && <JsonLd data={productJsonLd} />}
      <JsonLd data={breadcrumbJsonLd} />
      <Breadcrumb items={breadcrumbItems} className="mt-4 mb-2" />
      <ProductDetailContent product={product} filters={filters} />
      <RelatedProducts productId={product.id} />
    </>
  );
}