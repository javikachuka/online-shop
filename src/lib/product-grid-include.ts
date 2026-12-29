import { Prisma } from "@prisma/client";

// Include compartido por el catálogo público y las sugerencias de productos:
// garantiza el shape que consumen ProductGrid / ProductGridItem (imágenes por
// variante, variantes habilitadas y atributos para el selector de color).
export const productGridInclude = {
    ProductImage: {
        orderBy: {
            sortOrder: 'asc'
        },
        select: {
            id: true,
            url: true,
            sortOrder: true,
            variantAssignments: {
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
                                        select: { value: true }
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
        where: { isEnabled: true },
        include: {
            attributes: {
                select: {
                    id: true,
                    attribute: true,
                    value: true,
                    attributeId: true,
                    valueId: true
                }
            }
        },
        orderBy: {
            order: 'asc'
        }
    }
} satisfies Prisma.ProductInclude;
