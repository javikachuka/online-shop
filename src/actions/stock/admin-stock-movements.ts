'use server'

import { auth } from '@/auth.config';
import { prisma } from '@/lib/prisma';
import { applyStockChange } from '@/lib/stock-movements';
import { StockMovementType } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { revalidateCatalogPublicPaths } from '@/lib/catalog-revalidation';
import { getNameAttributes } from '@/utils/getNameAttributes';

// La forma de `attributes` coincide con ProductVariantAttribute para reutilizar getNameAttributes.
const variantAttributesSelect = {
  id: true,
  attributeId: true,
  valueId: true,
  attribute: { select: { id: true, name: true } },
  value: { select: { id: true, value: true, attributeId: true } },
} as const;

export interface StockVariantRow {
  id: string;
  sku: string | null;
  stock: number;
  price: number;
  isEnabled: boolean;
  updatedAt: Date | null;
  label: string;
}

export interface StockProductRow {
  id: string;
  title: string;
  slug: string;
  isEnabled: boolean;
  totalStock: number;
  variants: StockVariantRow[];
}

export interface StockMovementRow {
  id: string;
  type: string;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  reason: string | null;
  createdAt: Date;
  variant: {
    sku: string | null;
    label: string;
    product: {
      title: string;
      slug: string;
    };
  };
  actorUser: {
    email: string;
    firstName: string;
    lastName: string;
  } | null;
}

export interface GetStockProductsResult {
  ok: boolean;
  error?: string;
  products: StockProductRow[];
  movements: StockMovementRow[];
  totalPages: number;
  currentPage: number;
  totalCount: number;
}

export interface StockMovementItemInput {
  variantId: string;
  quantity: number;
}

export interface CreateStockMovementsInput {
  items: StockMovementItemInput[];
  movementType: 'RESTOCK' | 'ADJUSTMENT';
  reason?: string;
}

const getAdminSession = async () => {
  const session = await auth();
  const userId = session?.user?.id;
  const role = session?.user?.role;

  if (!userId) return { ok: false as const, error: 'User not authenticated' };
  if (role !== 'admin') return { ok: false as const, error: 'No autorizado' };
  return { ok: true as const, userId };
};

export const getStockProducts = async (
  page: number = 1,
  take: number = 20,
  search: string = '',
  includeDisabled: boolean = false
): Promise<GetStockProductsResult> => {
  const session = await getAdminSession();
  if (!session.ok) {
    return {
      ok: false,
      error: session.error,
      products: [],
      movements: [],
      totalPages: 0,
      currentPage: page,
      totalCount: 0,
    };
  }

  if (isNaN(Number(page)) || page < 1) page = 1;
  if (isNaN(Number(take)) || take < 1) take = 20;

  try {
    const trimmedSearch = search.trim();

    // Se busca por producto, slug o SKU de cualquier variante, pero siempre se
    // devuelve el producto completo para que sus variantes queden agrupadas.
    const whereClause = {
      ...(includeDisabled ? {} : { isEnabled: true }),
      ...(trimmedSearch
        ? {
            OR: [
              { title: { contains: trimmedSearch, mode: 'insensitive' as const } },
              { slug: { contains: trimmedSearch, mode: 'insensitive' as const } },
              {
                variants: {
                  some: { sku: { contains: trimmedSearch, mode: 'insensitive' as const } },
                },
              },
            ],
          }
        : {}),
    };

    const [rawProducts, totalCount, movements] = await Promise.all([
      prisma.product.findMany({
        where: whereClause,
        skip: (page - 1) * take,
        take,
        orderBy: [{ isEnabled: 'desc' }, { title: 'asc' }],
        select: {
          id: true,
          title: true,
          slug: true,
          isEnabled: true,
          variants: {
            where: includeDisabled ? {} : { isEnabled: true },
            orderBy: { order: 'asc' },
            select: {
              id: true,
              sku: true,
              stock: true,
              price: true,
              isEnabled: true,
              updatedAt: true,
              attributes: {
                orderBy: { attribute: { name: 'asc' } },
                select: variantAttributesSelect,
              },
            },
          },
        },
      }),
      prisma.product.count({ where: whereClause }),
      prisma.stockMovement.findMany({
        take: 40,
        orderBy: { createdAt: 'desc' },
        include: {
          variant: {
            select: {
              sku: true,
              attributes: {
                orderBy: { attribute: { name: 'asc' } },
                select: variantAttributesSelect,
              },
              product: {
                select: {
                  title: true,
                  slug: true,
                },
              },
            },
          },
          actorUser: {
            select: {
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      }),
    ]);

    const products: StockProductRow[] = rawProducts.map((product) => ({
      id: product.id,
      title: product.title,
      slug: product.slug,
      isEnabled: product.isEnabled,
      totalStock: product.variants.reduce((sum, variant) => sum + variant.stock, 0),
      variants: product.variants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        stock: variant.stock,
        price: variant.price,
        isEnabled: variant.isEnabled,
        updatedAt: variant.updatedAt,
        label: getNameAttributes(variant.attributes),
      })),
    }));

    return {
      ok: true,
      products,
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        quantity: movement.quantity,
        stockBefore: movement.stockBefore,
        stockAfter: movement.stockAfter,
        reason: movement.reason,
        createdAt: movement.createdAt,
        variant: {
          sku: movement.variant.sku,
          label: getNameAttributes(movement.variant.attributes),
          product: movement.variant.product,
        },
        actorUser: movement.actorUser,
      })),
      totalPages: Math.max(1, Math.ceil(totalCount / take)),
      currentPage: page,
      totalCount,
    };
  } catch (error) {
    console.error('Error retrieving stock admin data:', error);
    return {
      ok: false,
      error: 'No se pudieron recuperar los datos de stock',
      products: [],
      movements: [],
      totalPages: 0,
      currentPage: page,
      totalCount: 0,
    };
  }
};

const translateStockError = (message: string): string => {
  const insufficient = message.match(
    /^Insufficient stock for variant (.+?)\. Current: (-?\d+), delta: (-?\d+)$/
  );
  if (insufficient) {
    return `Stock insuficiente para la variante ${insufficient[1]}. Disponible: ${insufficient[2]}, descuento solicitado: ${Math.abs(Number(insufficient[3]))}`;
  }
  if (message.startsWith('Variant ') && message.endsWith(' not found')) {
    return 'No se encontró una de las variantes seleccionadas';
  }
  return message;
};

/**
 * Registra uno o varios movimientos de stock en una única transacción: si falla
 * una variante (por ejemplo, stock insuficiente), no se aplica ninguno.
 */
export const createAdminStockMovements = async (input: CreateStockMovementsInput) => {
  const session = await getAdminSession();
  if (!session.ok) return { ok: false, error: session.error };

  const items = input.items;
  const reason = input.reason?.trim();

  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Debe incluir al menos una variante' };
  }

  if (items.length > 100) {
    return { ok: false, error: 'No se pueden registrar más de 100 variantes a la vez' };
  }

  const variantIds = new Set<string>();
  for (const item of items) {
    const variantId = item.variantId?.trim();
    if (!variantId) return { ok: false, error: 'variantId requerido' };
    if (variantIds.has(variantId)) {
      return { ok: false, error: 'No se puede repetir la misma variante en un mismo ingreso' };
    }
    variantIds.add(variantId);

    if (!Number.isInteger(item.quantity) || item.quantity === 0) {
      return { ok: false, error: 'Las cantidades deben ser números enteros distintos de 0' };
    }
    if (input.movementType === 'RESTOCK' && item.quantity < 0) {
      return { ok: false, error: 'Para restock usá cantidades positivas' };
    }
  }

  if (input.movementType !== 'RESTOCK' && input.movementType !== 'ADJUSTMENT') {
    return { ok: false, error: 'Tipo de movimiento inválido' };
  }

  const movementType =
    input.movementType === 'RESTOCK' ? StockMovementType.RESTOCK : StockMovementType.ADJUSTMENT;

  try {
    await prisma.$transaction(async (tx) => {
      for (const item of items) {
        await applyStockChange({
          tx,
          variantId: item.variantId.trim(),
          type: movementType,
          quantityDelta: item.quantity,
          reason: reason || undefined,
          actorUserId: session.userId,
        });
      }
    });

    revalidatePath('/admin/stock');
    revalidatePath('/admin/products');

    // La disponibilidad pública (producto, categorías, home y búsqueda) también
    // cambia con el stock: sin esto se muestra hasta 7 días el valor viejo.
    const affectedVariants = await prisma.productVariant.findMany({
      where: { id: { in: Array.from(variantIds) } },
      select: {
        product: {
          select: {
            slug: true,
            categories: { select: { categoryId: true } },
          },
        },
      },
    });

    await revalidateCatalogPublicPaths({
      productSlugs: affectedVariants.map((v) => v.product.slug),
      categoryIds: affectedVariants.flatMap((v) => v.product.categories.map((c) => c.categoryId)),
    });

    return {
      ok: true,
      message:
        items.length === 1
          ? 'Movimiento registrado correctamente'
          : `${items.length} movimientos registrados correctamente`,
      affectedCount: items.length,
    };
  } catch (error: any) {
    console.error('Error creating admin stock movements:', error);
    return {
      ok: false,
      error: translateStockError(error?.message || ''),
    };
  }
};

export const createAdminStockMovement = async (input: {
  variantId: string;
  quantity: number;
  movementType: 'RESTOCK' | 'ADJUSTMENT';
  reason?: string;
}) => createAdminStockMovements({ items: [input], movementType: input.movementType, reason: input.reason });
