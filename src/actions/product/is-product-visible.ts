'use server'

import { prisma } from "@/lib/prisma";
import { withDbRetry } from "@/lib/db-retry";

// Chequeo liviano de visibilidad para la tienda pública. Se usa en el layout de
// la PDP antes de abrir la frontera de Suspense, para poder responder 404 real
// sin traer el producto completo (imágenes, variantes, categorías, etc.).
export const isProductVisible = async (slug: string) => {
    try {
        const product = await withDbRetry(() => prisma.product.findFirst({
            where: {
                slug,
                isEnabled: true,
            },
            select: {
                id: true,
            },
        }));

        return Boolean(product);

    } catch (error) {

        console.log(error);
        throw new Error('Error al verificar el producto')

    }
}
