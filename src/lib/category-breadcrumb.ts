import { prisma } from "@/lib/prisma";
import { SITE_URL } from "@/config/site";

export interface BreadcrumbItem {
    name: string;
    /** URL absoluta (para JSON-LD). */
    url: string;
    /** Ruta relativa (para links de UI). */
    href: string;
}

type CategoryNode = {
    id: string;
    name: string;
    slug: string;
    parentId: string | null;
    isEnabled: boolean;
};

/**
 * Devuelve la jerarquía de una categoría (raíz → hoja) como migas de pan.
 * Si la cadena tiene un ancestro desactivado o un ciclo, devuelve `[]`:
 * `getCategoryBySlugPath` tampoco resolvería esa ruta.
 */
export const getCategoryBreadcrumb = async (
    categoryId?: string | null
): Promise<BreadcrumbItem[]> => {
    if (!categoryId) return [];

    const categories = await prisma.category.findMany({
        select: {
            id: true,
            name: true,
            slug: true,
            parentId: true,
            isEnabled: true,
        },
    });

    const byId = new Map<string, CategoryNode>(
        categories.map((category) => [category.id, category])
    );

    const chain: CategoryNode[] = [];
    const visited = new Set<string>();
    let current = byId.get(categoryId);

    while (current) {
        if (visited.has(current.id) || !current.isEnabled) return [];
        visited.add(current.id);
        chain.unshift(current);
        current = current.parentId ? byId.get(current.parentId) : undefined;
    }

    if (chain.length === 0) return [];

    const segments: string[] = [];

    return chain.map((category) => {
        segments.push(category.slug);
        const href = `/categoria/${segments.join("/")}`;
        return {
            name: category.name,
            url: `${SITE_URL}${href}`,
            href,
        };
    });
};
