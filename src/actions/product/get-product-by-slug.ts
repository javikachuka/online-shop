'use server'

import {prisma} from "@/lib/prisma";
import { withDbRetry } from "@/lib/db-retry";

interface GetProductBySlugOptions {
    includeDisabledVariants?: boolean;
    includeDisabledProduct?: boolean;
}

export const getProductBySlug = async (
    slug: string,
    options?: GetProductBySlugOptions
) => {

    try {

        const product = await withDbRetry(() => prisma.product.findFirst({
            include: {
                ProductImage: {
                    orderBy: {
                        sortOrder: 'asc'
                    },
                    select:{
                        id: true,
                        url: true,
                        sortOrder: true,
                        variantAssignments: {
                            orderBy: {
                                sortOrder: 'asc'
                            },
                            select: {
                                id: true,
                                sortOrder: true,
                                isPrimary: true,
                                variant: {
                                    select: {
                                        id: true,
                                        attributes: {
                                            select: {
                                                attributeId: true,
                                                value: {
                                                    select: {
                                                        value: true
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                },
                variants: {
                    where: options?.includeDisabledVariants ? {} : { isEnabled: true },
                    include: {
                        attributes: {
                            select: {
                                id: true,
                                value: true,
                                attributeId: true,
                                valueId: true,
                                attribute: {
                                    select: {
                                        id: true,
                                        name: true
                                    }
                                },
                            }
                        }
                    },
                    orderBy: {
                        order: 'asc'
                    }
                },
                categories: {
                    select: {
                        categoryId: true,
                    }
                }
            },
            where: {
                slug: slug,
                // La tienda pública solo debe resolver productos activos. El admin
                // necesita abrir productos desactivados, por eso opta explícitamente.
                ...(options?.includeDisabledProduct ? {} : { isEnabled: true })
            }
        }))

        if(!product) return null

        return {
            ...product
        }
        
    } catch (error) {

        console.log(error);
        throw new Error('Error al obtener el producto')
        
    }
}