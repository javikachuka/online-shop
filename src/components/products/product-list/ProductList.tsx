'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ProductImage } from '@/components/product/product-image/ProductImage';
import { currencyFormat, getColorDot, isColorAttributeName } from '@/utils';
import { getProductImageForVariantUrl } from '@/utils/product-image-utils';

interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  image: string;
  minPrice: number;
  discountPercent: number;
  inStock: boolean;
  ProductImage?: { id?: string; url: string; sortOrder?: number; variantAssignments?: any[] }[];
  variants?: any[];
  imageGroupingAttributeId?: string | null;
}

interface VisualAttribute {
  id: string;
  name: string;
  values: { valueId: string; value: string; variantId: string }[];
}

interface Props {
  products: Product[];
}

const getUniqueValuesForAttribute = (variants: any[], attributeId: string) => {
  const seen = new Set<string>();
  const values: VisualAttribute['values'] = [];
  for (const variant of variants) {
    const match = (variant.attributes || []).find((a: any) => a.attributeId === attributeId);
    if (!match || seen.has(match.valueId)) continue;
    seen.add(match.valueId);
    values.push({ valueId: match.valueId, value: match.value?.value ?? '', variantId: variant.id });
  }
  return values;
};

// Solo mostramos opciones de color: el modelo ya está definido por el producto.
const getVisualAttribute = (product: Product): VisualAttribute | null => {
  const variants = (product.variants || []).filter((v: any) => v.isEnabled !== false);
  if (variants.length === 0) return null;

  const attributesById = new Map<string, { id: string; name: string }>();
  for (const attr of variants.flatMap((v: any) => v.attributes || [])) {
    if (!attributesById.has(attr.attributeId)) {
      attributesById.set(attr.attributeId, { id: attr.attributeId, name: attr.attribute?.name ?? '' });
    }
  }

  const candidates = [...attributesById.values()].sort((a, b) => {
    const aIsGrouping = a.id === product.imageGroupingAttributeId ? 1 : 0;
    const bIsGrouping = b.id === product.imageGroupingAttributeId ? 1 : 0;
    return bIsGrouping - aIsGrouping;
  });

  for (const attr of candidates) {
    if (!isColorAttributeName(attr.name)) continue;
    const values = getUniqueValuesForAttribute(variants, attr.id);
    if (values.length > 0) return { ...attr, values };
  }

  return null;
};

const getVariantForAttributeValue = (product: Product, attributeId: string, valueId: string) => {
  const variants = (product.variants || []).filter((v: any) => v.isEnabled !== false);
  return variants.find((v: any) =>
    (v.attributes || []).some((a: any) => a.attributeId === attributeId && a.valueId === valueId)
  ) || null;
};

const ProductListItem = ({ product }: { product: Product }) => {
  const visualAttr = useMemo(() => getVisualAttribute(product), [product]);

  const defaultVariant = useMemo(() => {
    const variants = (product.variants || []).filter((v: any) => v.isEnabled !== false);
    const firstValue = visualAttr?.values[0];
    if (firstValue) {
      return variants.find((v: any) => v.id === firstValue.variantId) || variants[0] || null;
    }
    return variants[0] || null;
  }, [product, visualAttr]);

  const [selectedValueId, setSelectedValueId] = useState<string | null>(
    visualAttr?.values[0]?.valueId ?? null
  );

  const selectedVariant = useMemo(() => {
    if (!visualAttr || !selectedValueId) return defaultVariant;
    return getVariantForAttributeValue(product, visualAttr.id, selectedValueId) || defaultVariant;
  }, [product, visualAttr, selectedValueId, defaultVariant]);

  const displayImage = useMemo(() => {
    if (visualAttr && selectedVariant && (product.ProductImage?.length ?? 0) > 0) {
      const images = product.ProductImage || [];
      const exactImage = images.find(image =>
        image.variantAssignments?.some((assignment: any) => assignment.variant?.id === selectedVariant.id)
      );
      if (exactImage?.url) return exactImage.url;

      const url = getProductImageForVariantUrl(
        images as any,
        selectedVariant,
        product.imageGroupingAttributeId
      );
      if (url) return url;
    }
    return product.ProductImage?.[0]?.url || product.image;
  }, [visualAttr, selectedVariant, product]);

  const price = selectedVariant?.price ?? product.minPrice;
  const discountPercent = (selectedVariant?.discountPercent ?? product.discountPercent) || 0;

  const productHref = useMemo(() => {
    if (!visualAttr || !selectedValueId) return `/product/${product.slug}`;
    const selected = visualAttr.values.find(v => v.valueId === selectedValueId);
    if (!selected) return `/product/${product.slug}`;
    const params = new URLSearchParams();
    params.set(visualAttr.name, selected.value);
    return `/product/${product.slug}?${params.toString()}`;
  }, [product.slug, visualAttr, selectedValueId]);

  return (
    <div className="bg-white rounded-lg border hover:shadow-md transition-shadow">
      <div className="flex flex-col sm:flex-row gap-4 p-4">
        <div className="flex-shrink-0 w-full sm:w-32">
          <Link href={productHref}>
            <div className="relative w-full h-44 sm:h-32 overflow-hidden rounded-lg bg-gray-100">
              <ProductImage
                src={displayImage}
                alt={product.title}
                fill
                sizes="(max-width: 640px) 100vw, 128px"
                className="object-cover rounded-lg"
              />
              {discountPercent > 0 && (
                <div className="absolute -top-2 -right-2 bg-red-500 text-white text-xs px-2 py-1 rounded-full">
                  -{discountPercent}%
                </div>
              )}
              {visualAttr && visualAttr.values.length > 1 && (
                <span className="absolute bottom-1 left-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] text-gray-700 shadow-sm">
                  {visualAttr.values.length} colores
                </span>
              )}
            </div>
          </Link>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-col h-full justify-between">
            <div>
              <Link href={productHref}>
                <h3
                  className="font-semibold text-gray-900 text-lg mb-1 overflow-hidden hover:text-blue-600"
                  style={{
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    maxHeight: '3rem'
                  }}
                >
                  {product.title}
                </h3>
              </Link>
              {visualAttr && selectedValueId && (
                <p className="text-xs text-gray-500 mb-1">
                  {visualAttr.name}: {visualAttr.values.find(v => v.valueId === selectedValueId)?.value}
                </p>
              )}
              <p
                className="text-gray-600 text-sm mb-2 overflow-hidden"
                style={{
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  maxHeight: '2.5rem'
                }}
              >
                {product.description}
              </p>
              {visualAttr && visualAttr.values.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2" aria-label={`Opciones de ${visualAttr.name}`}>
                  {visualAttr.values.map(option => {
                    const isSelected = option.valueId === selectedValueId;
                    const dot = (
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: getColorDot(option.value) }}
                      />
                    );
                    if (visualAttr.values.length === 1) {
                      // Un solo color: etiqueta informativa, no un botón "seleccionado".
                      return (
                        <span
                          key={option.valueId}
                          className="inline-flex h-7 min-w-7 items-center gap-1 rounded-full border border-gray-200 bg-white px-2 text-[11px] text-gray-700"
                        >
                          {dot}
                          {option.value}
                        </span>
                      );
                    }
                    return (
                      <button
                        key={option.valueId}
                        type="button"
                        onClick={() => setSelectedValueId(option.valueId)}
                        title={option.value}
                        aria-label={`${visualAttr.name}: ${option.value}`}
                        aria-pressed={isSelected}
                        className={`inline-flex h-7 min-w-7 items-center gap-1 rounded-full border px-2 text-[11px] transition-colors ${
                          isSelected
                            ? 'border-gray-900 bg-gray-900 text-white'
                            : 'border-gray-300 bg-white text-gray-700 hover:border-gray-500'
                        }`}
                      >
                        {dot}
                        {option.value}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  {discountPercent > 0 ? (
                    <>
                      <span className="text-xl font-bold text-gray-900">
                        {currencyFormat(price * (1 - discountPercent / 100))}
                      </span>
                      <span className="text-sm text-gray-500 line-through">
                        {currencyFormat(price)}
                      </span>
                    </>
                  ) : (
                    <span className="text-xl font-bold text-gray-900">
                      {currencyFormat(price)}
                    </span>
                  )}
                </div>
                <div className="mt-1">
                  {product.inStock ? (
                    <span className="text-green-600 text-sm font-medium">En stock</span>
                  ) : (
                    <span className="text-red-600 text-sm font-medium">Sin stock</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ProductList = ({ products }: Props) => {
  return (
    <div className="space-y-4">
      {products.map(product => (
        <ProductListItem key={product.id} product={product} />
      ))}
    </div>
  );
};
