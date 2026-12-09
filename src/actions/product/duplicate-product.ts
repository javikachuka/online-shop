'use server'

import { auth } from "@/auth.config";
import { prisma } from "@/lib/prisma";
import { buildAvailableProductSlug } from "@/lib/product-slug";
import { revalidatePath } from "next/cache";
import * as Sentry from "@sentry/nextjs";

/**
 * Título de la copia: agrega "(copia)" o incrementa el contador si ya venía de
 * una copia, para distinguirla en el listado del admin.
 */
const buildCopyTitle = (title: string) => {
    const copySuffix = / \(copia(?: (\d+))?\)$/;
    const match = title.match(copySuffix);

    if (!match) return `${title} (copia)`;

    const next = match[1] ? Number(match[1]) + 1 : 2;
    return title.replace(copySuffix, ` (copia ${next})`);
};

/**
 * Base del slug de la copia. Si el producto ya es una copia
 * (`x-copia`, `x-copia-2`, ...) se descarta ese sufijo para que duplicar la
 * copia genere `x-copia-2` en lugar de encadenar `x-copia-copia`.
 */
const buildCopySlugBase = (slug: string) => {
    const match = slug.match(/^(.*)-copia(?:-\d+)?$/);
    return match ? match[1] : slug;
};

/**
 * Duplica un producto como copia desactivada.
 *
 * Se copian datos de catálogo (título, descripción, tags, categorías,
 * variantes con sus atributos, imágenes y su agrupación por atributo visual).
 * NO se copian el stock (arranca en 0 y se carga por movimientos), los SKU
 * (quedarían ambiguos en stock/pedidos) ni el historial de ventas.
 */
export const duplicateProduct = async (productId: string) => {
    const session = await auth();
    const userId = session?.user?.id;
    const role = session?.user?.role;

    if (!userId) {
        return {
            ok: false,
            error: 'User not authenticated'
        }
    }

    if (role !== 'admin') {
        return {
            ok: false,
            error: 'No autorizado'
        }
    }

    try {
        const original = await prisma.product.findUnique({
            where: { id: productId },
            include: {
                variants: {
                    orderBy: { order: 'asc' },
                    include: { attributes: true },
                },
                ProductImage: {
                    orderBy: { sortOrder: 'asc' },
                    include: { variantAssignments: true },
                },
                categories: true,
            },
        });

        if (!original) {
            return {
                ok: false,
                error: 'El producto que querés duplicar no existe.'
            }
        }

        const { slug } = await buildAvailableProductSlug(`${buildCopySlugBase(original.slug)}-copia`);

        const copy = await prisma.$transaction(async (tx) => {
            const createdProduct = await tx.product.create({
                data: {
                    title: buildCopyTitle(original.title),
                    slug,
                    description: original.description,
                    tags: original.tags,
                    diffPrice: original.diffPrice,
                    // La copia nace desactivada: se publica recién cuando el
                    // admin la revisa y habilita (evita contenido duplicado).
                    isEnabled: false,
                    imageGroupingAttributeId: original.imageGroupingAttributeId,
                    categories: original.categories.length > 0
                        ? {
                            create: original.categories.map((category) => ({
                                categoryId: category.categoryId,
                            })),
                        }
                        : undefined,
                },
            });

            // Mapa variante original -> variante nueva para remapear imágenes.
            const variantIdMap = new Map<string, string>();

            for (const variant of original.variants) {
                const createdVariant = await tx.productVariant.create({
                    data: {
                        productId: createdProduct.id,
                        price: variant.price,
                        // El stock no se copia: se carga desde el panel de stock
                        // para no duplicar inventario ni romper el ledger.
                        stock: 0,
                        // Un SKU repetido hace ambigua la búsqueda en stock y pedidos.
                        sku: null,
                        discountPercent: variant.discountPercent,
                        isEnabled: variant.isEnabled,
                        order: variant.order,
                        attributes: variant.attributes.length > 0
                            ? {
                                create: variant.attributes.map((attribute) => ({
                                    attributeId: attribute.attributeId,
                                    valueId: attribute.valueId,
                                })),
                            }
                            : undefined,
                    },
                });

                variantIdMap.set(variant.id, createdVariant.id);
            }

            for (const image of original.ProductImage) {
                // Se reutiliza la URL de Cloudinary: no se vuelve a subir el archivo.
                const createdImage = await tx.productImage.create({
                    data: {
                        productId: createdProduct.id,
                        url: image.url,
                        sortOrder: image.sortOrder,
                    },
                });

                const assignments = image.variantAssignments.flatMap((assignment) => {
                    const newVariantId = variantIdMap.get(assignment.variantId);
                    if (!newVariantId) return [];

                    return [{
                        imageId: createdImage.id,
                        variantId: newVariantId,
                        sortOrder: assignment.sortOrder,
                        isPrimary: assignment.isPrimary,
                    }];
                });

                if (assignments.length > 0) {
                    await tx.productImageVariant.createMany({ data: assignments });
                }
            }

            return createdProduct;
        }, {
            timeout: 20000
        });

        revalidatePath(`/admin/products`);
        revalidatePath(`/admin/product/${copy.slug}`);

        return {
            ok: true,
            slug: copy.slug,
            productId: copy.id,
        }

    } catch (error) {
        console.error('Error duplicating product:', error);
        Sentry.captureException(error, {
            tags: { action: "duplicateProduct" },
            extra: { productId },
        });
        return {
            ok: false,
            error: 'No se pudo duplicar el producto. Revisa los logs.'
        }
    }
};
