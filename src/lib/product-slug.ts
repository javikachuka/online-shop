import { prisma } from "@/lib/prisma";

/**
 * Devuelve un slug libre para un producto. Si el slug ya está en uso (incluye
 * productos desactivados, porque el borrado es lógico) agrega los sufijos
 * -2, -3, ... igual que los CMS habituales. También informa qué producto ocupa
 * el slug pedido, para que el admin entienda qué pasó.
 *
 * Solo se usa desde server actions: importa el cliente Prisma.
 */
export const buildAvailableProductSlug = async (base: string) => {
    const existing = await prisma.product.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true, title: true, isEnabled: true },
    });

    const taken = new Map(existing.map((product) => [product.slug, product]));
    const directOwner = taken.get(base);
    if (!directOwner) return { slug: base, conflict: undefined };

    let suffix = 2;
    while (taken.has(`${base}-${suffix}`)) {
        suffix += 1;
    }

    return {
        slug: `${base}-${suffix}`,
        conflict: { title: directOwner.title, isEnabled: directOwner.isEnabled },
    };
};
