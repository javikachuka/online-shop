'use client'

import { ProductImage } from "@/components/product/product-image/ProductImage"
import { Product } from "@/interfaces"
import { currencyFormat, getColorDot, isColorAttributeName } from "@/utils"
import { getProductImageForVariantUrl } from "@/utils/product-image-utils"
import Link from "next/link"
import { useMemo, useState } from "react"

interface Props {
    product: Product
    priority?: boolean
    compact?: boolean
}

type VisualAttribute = {
    id: string
    name: string
    values: { valueId: string; value: string; variantId: string }[]
}

const getUniqueValuesForAttribute = (
    variants: NonNullable<Product["variants"]>,
    attributeId: string
) => {
    const seen = new Set<string>()
    const values: VisualAttribute["values"] = []
    for (const variant of variants) {
        const match = variant.attributes.find(a => a.attributeId === attributeId)
        if (!match || seen.has(match.valueId)) continue
        seen.add(match.valueId)
        values.push({ valueId: match.valueId, value: match.value.value, variantId: variant.id })
    }
    return values
}

// Solo mostramos opciones de color: el modelo ya está definido por el producto.
const getVisualAttribute = (product: Product): VisualAttribute | null => {
    const variants = (product.variants || []).filter(v => v.isEnabled !== false)
    if (variants.length === 0) return null

    const attributesById = new Map<string, { id: string; name: string }>()
    for (const attr of variants.flatMap(v => v.attributes)) {
        if (!attributesById.has(attr.attributeId)) {
            attributesById.set(attr.attributeId, { id: attr.attributeId, name: attr.attribute.name })
        }
    }

    // Prioriza el atributo usado para agrupar imágenes solo si efectivamente es un color.
    const candidates = [...attributesById.values()].sort((a, b) => {
        const aIsGrouping = a.id === product.imageGroupingAttributeId ? 1 : 0
        const bIsGrouping = b.id === product.imageGroupingAttributeId ? 1 : 0
        return bIsGrouping - aIsGrouping
    })

    for (const attr of candidates) {
        if (!isColorAttributeName(attr.name)) continue
        const values = getUniqueValuesForAttribute(variants, attr.id)
        if (values.length > 0) return { ...attr, values }
    }

    return null
}

const getVariantForAttributeValue = (
    product: Product,
    attributeId: string,
    valueId: string
) => {
    const variants = (product.variants || []).filter(v => v.isEnabled !== false)
    return variants.find(v =>
        v.attributes.some(a => a.attributeId === attributeId && a.valueId === valueId)
    ) || null
}

export const ProductGridItem = ({ product, priority = false, compact = false }: Props) => {
    const visualAttr = useMemo(() => getVisualAttribute(product), [product])

    const defaultVariant = useMemo(() => {
        const variants = (product.variants || []).filter(v => v.isEnabled !== false)
        const firstValue = visualAttr?.values[0]
        if (firstValue) {
            return variants.find(v => v.id === firstValue.variantId) || variants[0] || null
        }
        return variants[0] || null
    }, [product, visualAttr])

    const [selectedValueId, setSelectedValueId] = useState<string | null>(
        visualAttr?.values[0]?.valueId ?? null
    )

    const selectedVariant = useMemo(() => {
        if (!visualAttr || !selectedValueId) return defaultVariant
        return getVariantForAttributeValue(product, visualAttr.id, selectedValueId) || defaultVariant
    }, [product, visualAttr, selectedValueId, defaultVariant])

    const displayImage = useMemo(() => {
        if (visualAttr && selectedVariant) {
            const images = product.ProductImage || []
            // Primero una imagen asignada exactamente a la variante elegida; después
            // el agrupamiento por atributo y, por último, la imagen principal.
            const exactImage = images.find(image =>
                image.variantAssignments?.some(assignment => assignment.variant.id === selectedVariant.id)
            )
            if (exactImage?.url) return exactImage.url

            const groupedUrl = getProductImageForVariantUrl(
                images,
                selectedVariant,
                product.imageGroupingAttributeId
            )
            if (groupedUrl) return groupedUrl
        }
        return product.ProductImage?.[0]?.url
    }, [visualAttr, selectedVariant, product])

    const [isHovering, setIsHovering] = useState(false)
    const secondaryImage = useMemo(() => {
        // Con más de un color el hover no alterna imágenes: el cambio lo hace el selector.
        // Con un solo color se conserva el hover original a la segunda imagen.
        if (visualAttr && visualAttr.values.length > 1) return null
        return product.ProductImage?.[1]?.url ?? null
    }, [product, visualAttr])

    const imageToShow = isHovering && secondaryImage ? secondaryImage : displayImage

    const price = selectedVariant?.price ?? product.variants?.[0]?.price ?? 0
    const discountPercent = selectedVariant?.discountPercent ?? 0
    const hasDiscount = discountPercent > 0

    const productHref = useMemo(() => {
        if (!visualAttr || !selectedValueId) return `/product/${product.slug}`
        const selected = visualAttr.values.find(v => v.valueId === selectedValueId)
        if (!selected) return `/product/${product.slug}`
        const params = new URLSearchParams()
        params.set(visualAttr.name, selected.value)
        return `/product/${product.slug}?${params.toString()}`
    }, [product.slug, visualAttr, selectedValueId])

    return (
        <div className="rounded-md overflow-hidden fade-in group">
            <Link href={productHref}>
                <div
                    className={
                        compact
                            ? "w-full aspect-square overflow-hidden rounded bg-gray-100 relative"
                            : "w-full aspect-square sm:aspect-[4/5] lg:aspect-[15/16] overflow-hidden rounded bg-gray-100 relative"
                    }
                    onMouseEnter={() => setIsHovering(true)}
                    onMouseLeave={() => setIsHovering(false)}
                >
                    <ProductImage
                        src={imageToShow}
                        alt={product.title}
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                        width={500}
                        height={625}
                        priority={priority}
                        sizes={compact ? "(max-width: 640px) 50vw, 25vw" : "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"}
                    />
                    {visualAttr && visualAttr.values.length > 1 && (
                        <span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] text-gray-700 shadow-sm">
                            {visualAttr.values.length} colores
                        </span>
                    )}
                </div>
            </Link>

            {visualAttr && visualAttr.values.length > 0 && (
                <div className={compact ? "flex flex-wrap gap-1 pt-1.5" : "flex flex-wrap gap-1.5 pt-2"} aria-label={`Opciones de ${visualAttr.name}`}>
                    {visualAttr.values.map(option => {
                        const isSelected = option.valueId === selectedValueId
                        const dot = (
                            <span
                                aria-hidden="true"
                                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
                                style={{ backgroundColor: getColorDot(option.value) }}
                            />
                        )
                        if (visualAttr.values.length === 1) {
                            // Un solo color: etiqueta informativa, no un botón "seleccionado".
                            return (
                                <span
                                    key={option.valueId}
                                    className={
                                        compact
                                            ? "inline-flex h-7 min-w-7 items-center gap-1 rounded-full border border-gray-200 bg-white px-1.5 text-[10px] text-gray-700"
                                            : "inline-flex h-8 min-w-8 items-center gap-1 rounded-full border border-gray-200 bg-white px-2 text-[11px] text-gray-700"
                                    }
                                >
                                    {dot}
                                    {option.value}
                                </span>
                            )
                        }
                        return (
                            <button
                                key={option.valueId}
                                type="button"
                                onClick={() => setSelectedValueId(option.valueId)}
                                title={option.value}
                                aria-label={`${visualAttr.name}: ${option.value}`}
                                aria-pressed={isSelected}
                                className={`inline-flex items-center gap-1 rounded-full border transition-colors ${
                                    compact ? 'h-7 min-w-7 px-1.5 text-[10px]' : 'h-8 min-w-8 px-2 text-[11px]'
                                } ${
                                    isSelected
                                        ? 'border-gray-900 bg-gray-900 text-white'
                                        : 'border-gray-300 bg-white text-gray-700 hover:border-gray-500'
                                }`}
                            >
                                {dot}
                                {option.value}
                            </button>
                        )
                    })}
                </div>
            )}

            <div className={compact ? "flex flex-col pt-1.5 sm:px-0.5" : "flex flex-col pt-2 md:p-4"}>
                <Link href={productHref} className={compact ? "text-xs sm:text-sm hover:text-blue-600" : "text-sm md:text-base hover:text-blue-600"}>
                    {product.title}
                </Link>
                {visualAttr && selectedValueId && (
                    <span className={compact ? "mt-0.5 text-[11px] text-gray-500" : "mt-0.5 text-xs text-gray-500"}>
                        {visualAttr.name}: {visualAttr.values.find(v => v.valueId === selectedValueId)?.value}
                    </span>
                )}
                {hasDiscount ? (
                    <div className={compact ? "mt-0.5 flex flex-wrap items-center gap-1 text-[11px] sm:text-xs" : "mt-0.5 flex flex-wrap items-center gap-1 text-xs sm:text-sm md:text-base"}>
                        <span className="line-through text-gray-400">
                            {currencyFormat(price)}
                        </span>
                        <span className="font-bold text-red-600">
                            {currencyFormat(price * (1 - discountPercent / 100))}
                        </span>
                    </div>
                ) : (
                    <span className={compact ? "mt-0.5 font-bold text-xs sm:text-sm" : "mt-0.5 font-bold text-sm md:text-base"}>
                        {currencyFormat(price)}
                    </span>
                )}
            </div>
        </div>
    )
}
