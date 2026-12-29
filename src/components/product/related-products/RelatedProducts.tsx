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
      className="max-w-7xl mx-auto max-md:px-4 mb-20"
      aria-labelledby={config.title ? "related-products-heading" : undefined}
    >
      {config.title && (
        <h2
          id="related-products-heading"
          className="text-lg sm:text-xl font-semibold text-gray-900 mb-4"
        >
          {config.title}
        </h2>
      )}
      <ProductGrid products={products} />
    </section>
  );
};
