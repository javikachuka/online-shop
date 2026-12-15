'use server'

import { prisma } from "@/lib/prisma";
import { revalidatePath, revalidateTag } from "next/cache";
import {
  getCategoryAndDescendantIds,
  getCategoryPublicPaths,
} from "@/lib/catalog-revalidation";

export const saveOrUpdateCategory = async ({ id, name, slug, description, parentId, isEnabled, isExpanded }: {
  id?: string;
  name: string;
  slug: string;
  description?: string;
  parentId?: string;
  isEnabled?: boolean;
  isExpanded?: boolean;
}) => {
  try {
    if (id) {
      // Update existing category
      const affectedCategoryIds = await getCategoryAndDescendantIds(id);
      const pathsBefore = await getCategoryPublicPaths(affectedCategoryIds);

      const category = await prisma.category.update({
        where: { id },
        data: {
          name,
          slug,
          description,
          parentId: parentId || null,
          isEnabled: isEnabled ?? true,
          isExpanded: isExpanded ?? false,
        },
      });
      revalidatePath('/admin/categorias');
      revalidateTag('sitemap');

      // Un cambio de slug o de padre altera la URL de la categoría y de sus
      // descendientes: revalidamos rutas viejas y nuevas.
      const pathsAfter = await getCategoryPublicPaths(affectedCategoryIds);
      for (const path of [...pathsBefore, ...pathsAfter]) {
        revalidatePath(path);
      }

      return { ok: true, category };
    } else {
      // Create new category
      const category = await prisma.category.create({
        data: {
          name,
          slug,
          description,
          parentId: parentId || null,
          isEnabled: isEnabled ?? true,
          isExpanded: isExpanded ?? false,
        },
      });
      revalidatePath('/admin/categorias');
      revalidateTag('sitemap');
      return { ok: true, category };
    }
  } catch (error) {
    console.log(error);
    
    return { ok: false, error: 'Error saving/updating category' };
  }
};
