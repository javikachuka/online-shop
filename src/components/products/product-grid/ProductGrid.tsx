import { Product } from "@/interfaces"
import { ProductGridItem } from "./ProductGridItem"


interface Props {
    products: Product[]
    className?: string
    compact?: boolean
}

export const ProductGrid = ({ products, className, compact = false }: Props) => {

  return (
  <div className={className ?? "grid grid-cols-2 max-md:px-4 sm:grid-cols-3 gap-4 sm:gap-6 md:gap-8 mb-10"}>
        {
            products.map((product, index) => (
                <ProductGridItem
                    key={product.slug}
                    product={product}
                    priority={index < 3}
                    compact={compact}
                />
            ))
        }
    </div>
  )
}
