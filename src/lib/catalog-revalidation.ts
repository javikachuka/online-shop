import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";

type CategoryNode = {
    id: string;
    slug: string;
    parentId: string | null;
    isEnabled: boolean;
};

const uniqueStrings = (values: (string | null | undefined)[]): string[] =>
    [...new Set(values.filter((value): value is string => Boolean(value && value.trim())))];

/**
 * Arma la RUTA pública de cada categoría (raíz → hoja). Una categoría con un
 * ancestro desactivado o con ciclo no genera path: esa ruta no es indexable.
 */
const buildPathsByCategoryId = (categories: CategoryNode[]): Map<string, string> => {
    const byId = new Map(categories.map((category) => [category.id, category]));
    const paths = new Map<string, string>();

    for (const category of categories) {
        const segments: string[] = [];
        const visited = new Set<string>();
        let current: CategoryNode | undefined = category;
        let isValid = true;

        while (current) {
            if (visited.has(current.id) || !current.isEnabled) {
                isValid = false;
                break;
            }

            visited.add(current.id);
            segments.unshift(current.slug);
            current = current.parentId ? byId.get(current.parentId) : undefined;
        }

        if (isValid && segments.length > 0) {
            paths.set(category.id, `/categoria/${segments.join("/")}`);
        }
    }

    return paths;
};

/** Paths públicos de las categorías dadas, ya resueltos con su jerarquía. */
export const getCategoryPublicPaths = async (
    categoryIds: (string | null | undefined)[]
): Promise<string[]> => {
    const ids = uniqueStrings(categoryIds);
    if (ids.length === 0) return [];

    const categories = await prisma.category.findMany({
        select: { id: true, slug: true, parentId: true, isEnabled: true },
    });

    const paths = buildPathsByCategoryId(categories);

    return uniqueStrings(ids.map((id) => paths.get(id)));
};

/** La categoría y todos sus descendientes (para cuando cambia slug o padre). */
export const getCategoryAndDescendantIds = async (categoryId: string): Promise<string[]> => {
    const categories = await prisma.category.findMany({
        select: { id: true, parentId: true },
    });

    const childrenByParent = new Map<string, string[]>();
    for (const category of categories) {
        if (!category.parentId) continue;
        const children = childrenByParent.get(category.parentId) ?? [];
        children.push(category.id);
        childrenByParent.set(category.parentId, children);
    }

    const ids: string[] = [];
    const queue = [categoryId];
    const visited = new Set<string>();

    while (queue.length > 0) {
        const current = queue.shift()!;
        if (visited.has(current)) continue;
        visited.add(current);
        ids.push(current);
        queue.push(...(childrenByParent.get(current) ?? []));
    }

    return ids;
};

/**
 * Revalida las rutas públicas afectadas por un cambio de catálogo. Se usa en
 * las actions de admin porque producto/categoría tienen revalidate de 7 días:
 * sin esto, un alta o un cambio de precio tarda una semana en verse.
 */
export const revalidateCatalogPublicPaths = async ({
    productSlugs = [],
    categoryIds = [],
}: {
    productSlugs?: (string | null | undefined)[];
    categoryIds?: (string | null | undefined)[];
}): Promise<void> => {
    revalidatePath("/");
    revalidatePath("/search");

    for (const slug of uniqueStrings(productSlugs)) {
        revalidatePath(`/product/${slug}`);
    }

    for (const path of await getCategoryPublicPaths(categoryIds)) {
        revalidatePath(path);
    }
};
