'use server';

import { prisma } from '@/lib/prisma';

export interface FeaturedAttributeValue {
  valueId: string;
  value: string;
  productCount: number;
}

export interface FeaturedAttributeResult {
  ok: boolean;
  attribute: { id: string; name: string } | null;
  values: FeaturedAttributeValue[];
}

export type FeaturedAttributeSort = 'best_sellers' | 'catalog';

export const getFeaturedAttributeValues = async (
  attributeNames: string[] | null | undefined,
  limit = 12,
  sortBy: FeaturedAttributeSort = 'catalog'
): Promise<FeaturedAttributeResult> => {
  if (!attributeNames || attributeNames.length === 0) {
    return { ok: true, attribute: null, values: [] };
  }

  try {
    // Resolver el atributo por nombre (case-insensitive). Se usa el primer candidato que exista.
    const attribute = await prisma.attribute.findFirst({
      where: {
        OR: attributeNames.map((name) => ({
          name: { equals: name, mode: 'insensitive' as const },
        })),
      },
      select: { id: true, name: true },
    });

    if (!attribute) {
      return { ok: true, attribute: null, values: [] };
    }

    // Solo valores usados por variantes habilitadas de productos habilitados.
    const values = await prisma.attributeValue.findMany({
      where: {
        attributeId: attribute.id,
        variants: {
          some: {
            variant: {
              isEnabled: true,
              product: { isEnabled: true },
            },
          },
        },
      },
      select: {
        id: true,
        value: true,
      },
    });

    // Contar productos habilitados (distintos) por valor.
    const base = await Promise.all(
      values.map(async (v) => {
        const productCount = await prisma.product.count({
          where: {
            isEnabled: true,
            variants: {
              some: {
                isEnabled: true,
                attributes: {
                  some: {
                    attributeId: attribute.id,
                    valueId: v.id,
                  },
                },
              },
            },
          },
        });
        return { valueId: v.id, value: v.value, productCount };
      })
    );

    const available = base.filter((v) => v.productCount > 0);
    const byCatalog = (a: FeaturedAttributeValue, b: FeaturedAttributeValue) =>
      b.productCount - a.productCount || a.value.localeCompare(b.value, 'es');

    if (sortBy !== 'best_sellers') {
      return { ok: true, attribute, values: available.sort(byCatalog).slice(0, Math.max(0, limit)) };
    }

    // Ranking por unidades vendidas (solo órdenes pagadas y no canceladas/expiradas).
    // Se limita a valores actualmente disponibles para no mostrar modelos sin oferta.
    const sales = await prisma.orderItem.groupBy({
      by: ['variantId'],
      where: {
        order: {
          isPaid: true,
          orderStatus: { notIn: ['cancelled', 'expired'] },
        },
        variant: {
          isEnabled: true,
          product: { isEnabled: true },
          attributes: {
            some: {
              attributeId: attribute.id,
              valueId: { in: available.map((v) => v.valueId) },
            },
          },
        },
      },
      _sum: { quantity: true },
    });

    const variantIds = sales.map((s) => s.variantId);
    const soldByVariant = new Map(sales.map((s) => [s.variantId, s._sum.quantity ?? 0]));

    const variantValues = variantIds.length
      ? await prisma.productVariantAttribute.findMany({
          where: {
            attributeId: attribute.id,
            variantId: { in: variantIds },
            valueId: { in: available.map((v) => v.valueId) },
          },
          select: { variantId: true, valueId: true },
        })
      : [];

    const soldByValue = new Map<string, number>();
    for (const vv of variantValues) {
      soldByValue.set(vv.valueId, (soldByValue.get(vv.valueId) ?? 0) + (soldByVariant.get(vv.variantId) ?? 0));
    }

    const ranked = available
      .map((v) => ({ ...v, soldUnits: soldByValue.get(v.valueId) ?? 0 }))
      .sort((a, b) => {
        // Primero los que tienen ventas, ordenados por unidades vendidas; luego catálogo.
        const aHas = a.soldUnits > 0 ? 1 : 0;
        const bHas = b.soldUnits > 0 ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        if (a.soldUnits !== b.soldUnits) return b.soldUnits - a.soldUnits;
        return byCatalog(a, b);
      })
      .slice(0, Math.max(0, limit))
      .map(({ soldUnits, ...rest }) => rest);

    return { ok: true, attribute, values: ranked };
  } catch (error) {
    console.log(error);
    return { ok: false, attribute: null, values: [] };
  }
};
