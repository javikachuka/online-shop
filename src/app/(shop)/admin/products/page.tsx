// https://tailwindcomponents.com/component/hoverable-table
// Agregar a todas las páginas de admin que usen headers
export const dynamic = 'force-dynamic';
// O alternativamente:
export const revalidate = 0;
import { getPaginatedProducts } from "@/actions/product/get-paginated-products";
import { Pagination, ProductImage, SearchForm, Title } from "@/components";
import { DeleteProductButton } from "./ui/DeleteProductButton";
import { DuplicateProductButton } from "./ui/DuplicateProductButton";

import Link from "next/link";

interface Props {
    searchParams: Promise<{
        page?: string;
        q?: string | string[];
    }>;
}

export default async function OrdersPage({ searchParams }: Props) {
    const resolvedSearchParams = await searchParams;
    const page = resolvedSearchParams.page ? parseInt(resolvedSearchParams.page) : 1;
    const query = typeof resolvedSearchParams.q === 'string'
        ? resolvedSearchParams.q.trim().slice(0, 100)
        : '';

    const { products, totalPages, ok } = await getPaginatedProducts(page, 10, query);

    return (
        <>
            <Title title="Mantenimiento de Productos" />

            {!ok ? (
                <div className="flex justify-center items-center mb-72">
                    <p className="text-red-500 text-lg">No se pudieron cargar los productos.</p>
                </div>
            ) : (
                <>
                <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <SearchForm
                        action="/admin/products"
                        defaultValue={query}
                        label="Buscar productos"
                        placeholder="Buscar por título, SKU o slug..."
                    />
                    <div className="flex items-center gap-3">
                        <Link href={'/admin/precios'} className="btn-secondary">
                            Actualización masiva de precios
                        </Link>
                        <Link href={'/admin/product/new'} className="btn-primary">
                            Nuevo Producto
                        </Link>
                    </div>
                </div>

            <div className="mb-10">
                <div className="overflow-x-auto">
                    <table className="min-w-full">
                        <thead className="bg-gray-200 border-b">
                            <tr>
                                <th
                                    scope="col"
                                    className="text-sm font-medium text-gray-900 px-6 py-4 text-left"
                                >
                                    Imagen
                                </th>
                                <th
                                    scope="col"
                                    className="text-sm font-medium text-gray-900 px-6 py-4 text-left"
                                >
                                    Titulo
                                </th>
                                <th
                                    scope="col"
                                    className="text-sm font-medium text-gray-900 px-6 py-4 text-left"
                                >
                                    Categoria Padre
                                </th>
                                <th
                                    scope="col"
                                    className="text-sm font-medium text-gray-900 px-6 py-4 text-left"
                                >
                                    Variantes
                                </th>
                                <th
                                    scope="col"
                                    className="text-sm font-medium text-gray-900 px-6 py-4 text-left"
                                >
                                    Habilitado
                                </th>
                                <th
                                    scope="col"
                                    className="text-sm font-medium text-gray-900 px-6 py-4 text-left"
                                >
                                    Acciones
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {products?.length === 0 && (
                                <tr className="bg-white border-b transition duration-300 ease-in-out hover:bg-gray-100">
                                    <td
                                        colSpan={6}
                                        className="px-6 py-4 text-sm font-medium text-gray-900 text-center"
                                    >
                                        No hay productos disponibles
                                    </td>
                                </tr>
                            )}
                            {products?.map((product) => (
                                <tr
                                    key={product.id}
                                    className={`border-b transition duration-300 ease-in-out hover:bg-gray-100 ${product.isEnabled ? 'bg-white' : 'bg-gray-50 opacity-75'}`}
                                > 
                                    <td className="px-6 py-4 whitespace-nowrap">

                                            <Link href={`/product/${product.slug}`}>
                                                <ProductImage
                                                    src={product.ProductImage[0]?.url}
                                                    alt={product.title}
                                                    width={64}
                                                    height={64}
                                                    className="w-16 h-16 object-cover rounded"
                                                />
                                            </Link>
                                    </td>  
                                    <td>
                                        <Link
                                            href={`/admin/product/${product.slug}`}
                                            className="text-blue-600 hover:underline"
                                        >
                                            {product.title}
                                        </Link>
                                    </td>                                 
                                <td className="text-center">
                                    {product.categories && product.categories.length > 0 ? (
                                        product.categories
                                            .filter((cat: any) => !cat.category.parentId)
                                            .map((parent: any) => (
                                                <div key={parent.category.id} className="text-sm text-gray-700">
                                                    {parent.category.name}
                                                </div>
                                            ))
                                    ) : (
                                        <span className="text-sm text-gray-400">Sin categoría</span>
                                    )}
                                </td>
                                    <td className="px-6 py-4 align-top">
                                        <div className="flex flex-col gap-1.5 min-w-[260px] max-w-[360px]">
                                            <span className="text-xs text-gray-500">
                                                {product.variants.length} variante{product.variants.length === 1 ? '' : 's'}
                                            </span>
                                            {product.variants.length === 0 && (
                                                <span className="text-xs text-gray-400">Sin variantes</span>
                                            )}
                                            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
                                                {product.variants.map((variant) => {
                                                    const attrs = variant.attributes
                                                        ?.map((a) => a.value?.value)
                                                        .filter(Boolean)
                                                        .join(' / ');
                                                    const label = attrs || 'Sin atributos';
                                                    const sku = variant.sku?.trim();
                                                    const hasDiscount = (variant.discountPercent ?? 0) > 0;
                                                    const finalPrice = hasDiscount
                                                        ? Math.round(variant.price * (1 - (variant.discountPercent ?? 0) / 100))
                                                        : variant.price;

                                                    return (
                                                        <div
                                                            key={variant.id}
                                                            className={`rounded border px-2 py-1 text-xs ${
                                                                variant.isEnabled === false
                                                                    ? 'border-gray-200 bg-gray-50 text-gray-400'
                                                                    : 'border-gray-200 bg-white text-gray-700'
                                                            }`}
                                                            title={sku ? `SKU: ${sku}` : undefined}
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className={`font-medium truncate ${variant.isEnabled === false ? 'line-through' : ''}`}>
                                                                    {label}
                                                                </span>
                                                                <span className="whitespace-nowrap text-gray-500">
                                                                    stock {variant.stock}
                                                                </span>
                                                            </div>
                                                            <div className="flex items-center justify-between gap-2 mt-0.5">
                                                                <span className="whitespace-nowrap">
                                                                    ${finalPrice.toLocaleString('es-AR')}
                                                                    {hasDiscount && (
                                                                        <span className="ml-1 text-green-600">-{variant.discountPercent}%</span>
                                                                    )}
                                                                </span>
                                                                {sku ? (
                                                                    <span className="truncate text-[11px] text-gray-400 max-w-[140px]">
                                                                        SKU {sku}
                                                                    </span>
                                                                ) : (
                                                                    <span className="text-[11px] text-gray-300">Sin SKU</span>
                                                                )}
                                                            </div>
                                                            {variant.isEnabled === false && (
                                                                <span className="text-[11px] text-amber-600">Desactivada</span>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-center">
                                        {
                                            product.isEnabled ? (
                                                <span className="inline-block w-3 h-3 rounded-full bg-green-500"></span>
                                            ) : (
                                                <span className="inline-block w-3 h-3 rounded-full bg-red-500"></span>
                                            )
                                        }
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="flex items-center gap-4">
                                            <Link
                                                href={`/admin/product/${product.slug}`}
                                                className="text-blue-600 hover:underline"
                                            >
                                                Editar
                                            </Link>
                                            <DuplicateProductButton
                                                productId={product.id}
                                                productTitle={product.title}
                                            />
                                            {product.isEnabled ? (
                                                <DeleteProductButton
                                                    productId={product.id}
                                                    productTitle={product.title}
                                                />
                                            ) : (
                                                <span className="text-sm text-gray-400">Desactivado</span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {totalPages && totalPages > 1 && (
                    <Pagination totalPages={totalPages}/>
                )}
            </div>
                </>
            )}
        </>
    );
}
