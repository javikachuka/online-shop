import { getRelatedProducts } from "@/actions";
import { ProductGrid } from "@/components/products/product-grid/ProductGrid";
import { storefront } from "@/config/storefront";

interface Props {
  productId: string;
}

export const RelatedProducts = async ({ productId }: Props) => {
  const config = storefront.product.relatedProducts;
  if (!config.enabled || config.limit <= 0) return null;

  const products = await getRelatedProducts(productId, config.limit);
  if (products.length === 0) return null;

  return (
    <section
      className="max-w-7xl mx-auto max-md:px-4 mb-10 sm:mb-14"
      aria-labelledby={config.title ? "related-products-heading" : undefined}
    >
      {config.title && (
        <h2
          id="related-products-heading"
          className="text-base sm:text-lg font-semibold text-gray-900 mb-3"
        >
          {config.title}
        </h2>
      )}
      <ProductGrid
        products={products}
        compact
        className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"
      />
    </section>
  );
};
