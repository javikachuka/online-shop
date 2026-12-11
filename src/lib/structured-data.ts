import { DEFAULT_OG_IMAGE } from "@/config/og";
import { SITE_URL } from "@/config/site";
import { Product, ProductVariant } from "@/interfaces";
import { resolveProductImageSrc } from "@/utils/product-image-utils";

const SCHEMA_AVAILABILITY_IN_STOCK = "https://schema.org/InStock";
const SCHEMA_AVAILABILITY_OUT_OF_STOCK = "https://schema.org/OutOfStock";
const SCHEMA_CONDITION_NEW = "https://schema.org/NewCondition";

type JsonLd = Record<string, unknown>;

// Misma fórmula que `src/utils/analytics-mappers.ts` y que el precio mostrado
// en la página: precio de la variante menos su descuento.
export const getVariantFinalPrice = (
    variant: Pick<ProductVariant, "price" | "discountPercent">
): number => {
    const discount = variant.discountPercent ?? 0;
    return Number((variant.price * (1 - discount / 100)).toFixed(2));
};

const toAbsoluteUrl = (path: string) =>
    path.startsWith("http") ? path : `${SITE_URL}${path}`;

const getProductImageUrls = (product: Product): string[] => {
    const images = product.ProductImage ?? [];

    if (images.length === 0) {
        // Sin imagen propia: misma imagen default del sitio (ver issue #6).
        return [toAbsoluteUrl(DEFAULT_OG_IMAGE.url)];
    }

    // Misma regla que ProductImage: Cloudinary (http) tal cual, relativa bajo /products/.
    return images.map(({ url }) => toAbsoluteUrl(resolveProductImageSrc(url)));
};

const getAvailability = (variants: ProductVariant[]) =>
    variants.some((variant) => variant.stock > 0)
        ? SCHEMA_AVAILABILITY_IN_STOCK
        : SCHEMA_AVAILABILITY_OUT_OF_STOCK;

/**
 * JSON-LD `Product` con `Offer` (precio único) o `AggregateOffer` (variantes
 * con distinto precio). Solo considera variantes habilitadas: el action público
 * ya las filtra, y acá se defiende de nuevo por si llega un payload del admin.
 */
export const buildProductJsonLd = (
    product: Product,
    currency: string
): JsonLd | null => {
    const variants = (product.variants ?? []).filter(
        (variant) => variant.isEnabled !== false
    );

    if (variants.length === 0) return null;

    const productUrl = `${SITE_URL}/product/${product.slug}`;
    const priceCurrency = currency || "ARS";
    const availability = getAvailability(variants);

    const offers: JsonLd = product.diffPrice
        ? {
              "@type": "AggregateOffer",
              url: productUrl,
              priceCurrency,
              lowPrice: Math.min(...variants.map(getVariantFinalPrice)).toFixed(2),
              highPrice: Math.max(...variants.map(getVariantFinalPrice)).toFixed(2),
              offerCount: variants.length,
              availability,
              itemCondition: SCHEMA_CONDITION_NEW,
          }
        : (() => {
              const variant =
                  variants.find((candidate) => candidate.stock > 0) ?? variants[0];

              return {
                  "@type": "Offer",
                  url: productUrl,
                  priceCurrency,
                  price: getVariantFinalPrice(variant).toFixed(2),
                  availability,
                  itemCondition: SCHEMA_CONDITION_NEW,
              };
          })();

    const sku = product.diffPrice
        ? undefined
        : (variants.find((variant) => variant.stock > 0) ?? variants[0]).sku;

    const images = getProductImageUrls(product);

    return {
        "@context": "https://schema.org",
        "@type": "Product",
        name: product.title,
        description: product.description || undefined,
        ...(images.length > 0 ? { image: images } : {}),
        sku: sku ?? undefined,
        brand: {
            "@type": "Brand",
            name: "iOS Pro",
        },
        offers,
    };
};

export const buildBreadcrumbJsonLd = (
    items: { name: string; url: string }[]
): JsonLd => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: item.url,
    })),
});
