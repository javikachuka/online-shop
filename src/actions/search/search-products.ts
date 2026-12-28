'use server';

import {prisma} from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { normalizeSearchText, validateSearchTerm, calculateRelevance } from '@/utils/search-utils';

export interface SearchFilters {
  query?: string;
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  attributes?: { [key: string]: string[] }; // attributeId: [valueIds]
  sortBy?: 'relevance' | 'price-asc' | 'price-desc' | 'newest' | 'name';
  page?: number;
  limit?: number;
}

export interface SearchResult {
  products: any[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  filters: {
    categories: { id: string; name: string; count: number }[];
    priceRange: { min: number; max: number };
    attributes: {
      id: string;
      name: string;
      values: { id: string; value: string; count: number }[];
    }[];
  };
  searchInfo: {
    query: string;
    normalizedQuery: string;
    totalResults: number;
    executionTime: number;
    // Presentes solo cuando se relajó la búsqueda por no haber coincidencias exactas
    isFallback?: boolean;
    effectiveQuery?: string;
    removedTerms?: string[];
  };
}

const productInclude = {
  ProductImage: {
    orderBy: { sortOrder: 'asc' },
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
                  value: { select: { value: true } }
                }
              }
            }
          }
        }
      }
    }
  },
  variants: {
    where: { stock: { gt: 0 }, isEnabled: true },
    select: {
      id: true,
      price: true,
      discountPercent: true,
      stock: true,
      isEnabled: true,
      attributes: {
        select: {
          id: true,
          attributeId: true,
          valueId: true,
          attribute: { select: { id: true, name: true } },
          value: { select: { id: true, value: true } }
        }
      }
    },
    orderBy: { order: 'asc' }
  },
  categories: {
    include: {
      category: {
        select: { id: true, name: true, slug: true }
      }
    }
  }
} satisfies Prisma.ProductInclude;

const buildProductTokenConditions = (token: string) => ({
  OR: [
    { title: { contains: token, mode: 'insensitive' as const } },
    { description: { contains: token, mode: 'insensitive' as const } },
    { tags: { has: token } },
    {
      categories: {
        some: {
          category: {
            name: { contains: token, mode: 'insensitive' as const }
          }
        }
      }
    },
    {
      variants: {
        some: {
          isEnabled: true,
          attributes: {
            some: {
              OR: [
                { attribute: { name: { contains: token, mode: 'insensitive' as const } } },
                { value: { value: { contains: token, mode: 'insensitive' as const } } }
              ]
            }
          }
        }
      }
    }
  ]
});

const buildSuggestionTokenConditions = (token: string) => ({
  OR: [
    { title: { contains: token, mode: 'insensitive' as const } },
    { tags: { has: token } },
    {
      variants: {
        some: {
          stock: { gt: 0 },
          isEnabled: true,
          attributes: {
            some: {
              OR: [
                { attribute: { name: { contains: token, mode: 'insensitive' as const } } },
                { value: { value: { contains: token, mode: 'insensitive' as const } } }
              ]
            }
          }
        }
      }
    }
  ]
});

/**
 * Relaja progresivamente un término multi-palabra descartando primero los tokens
 * con menos coincidencias, y conservando la mayor cantidad de términos posible.
 * Ej: "funda iphone 17 base" -> "funda iphone 17" (se descarta "base").
 */
const relaxTokens = async (
  tokens: string[],
  countMatches: (tokens: string[]) => Promise<number>
): Promise<{ tokens: string[]; removedTerms: string[] } | null> => {
  const counts = await Promise.all(tokens.map(token => countMatches([token])));

  // Los tokens más escasos (o sin coincidencias) se descartan primero
  const indicesByScarcity = tokens
    .map((_, index) => index)
    .sort((a, b) => counts[a] - counts[b] || b - a);

  for (let dropCount = 1; dropCount < tokens.length; dropCount++) {
    const droppedIndices = indicesByScarcity.slice(0, dropCount);
    const droppedSet = new Set(droppedIndices);
    const candidateTokens = tokens.filter((_, index) => !droppedSet.has(index));
    if (candidateTokens.length === 0) break;

    if ((await countMatches(candidateTokens)) > 0) {
      return {
        tokens: candidateTokens,
        removedTerms: tokens.filter((_, index) => droppedSet.has(index))
      };
    }
  }

  return null;
};

const getOrderBy = (sortBy: SearchFilters['sortBy']): any => {
  switch (sortBy) {
    case 'price-asc':
      return { variants: { _min: { price: 'asc' } } };
    case 'price-desc':
      return { variants: { _min: { price: 'desc' } } };
    case 'newest':
      return { createdAt: 'desc' };
    case 'name':
      return { title: 'asc' };
    default: // relevance: se ordena por relevancia en memoria
      return { title: 'asc' };
  }
};

export const searchProducts = async (filters: SearchFilters = {}): Promise<SearchResult> => {
  const startTime = Date.now();

  const {
    query = '',
    categoryId,
    minPrice,
    maxPrice,
    attributes = {},
    sortBy = 'relevance',
    page = 1,
    limit = 12
  } = filters;

  // Validar término de búsqueda
  const validation = validateSearchTerm(query);
  const searchQuery = validation.cleanTerm;
  const normalizedQuery = normalizeSearchText(searchQuery);
  const searchTokens = normalizedQuery
    .split(' ')
    .map(token => token.trim())
    .filter(token => token.length > 1);

  try {
    // Condiciones base (sin texto): siempre filtran productos/variantes habilitados y con stock
    const baseWhere: any = {
      isEnabled: true,
      variants: {
        some: {
          stock: { gt: 0 },
          isEnabled: true,
        }
      }
    };

    // Filtro por categoría
    if (categoryId) {
      baseWhere.categories = {
        some: {
          categoryId: categoryId
        }
      };
    }

    // Filtro por precio
    if (minPrice !== undefined || maxPrice !== undefined) {
      baseWhere.variants = {
        some: {
          AND: [
            { stock: { gt: 0 }, isEnabled: true },
            ...(minPrice !== undefined ? [{ price: { gte: minPrice } }] : []),
            ...(maxPrice !== undefined ? [{ price: { lte: maxPrice } }] : [])
          ]
        }
      };
    }

    // Filtros por atributos (se agregan a AND, sin sobrescribir las condiciones de texto)
    const extraAnd: any[] = Object.keys(attributes).length > 0
      ? Object.entries(attributes).map(([attributeId, valueIds]) => ({
          variants: {
            some: {
              isEnabled: true,
              attributes: {
                some: {
                  attributeId: attributeId,
                  valueId: { in: valueIds }
                }
              }
            }
          }
        }))
      : [];

    const buildWhere = (tokens: string[]) => ({
      ...baseWhere,
      ...(searchQuery && validation.isValid
        ? { AND: [...extraAnd, ...tokens.map(buildProductTokenConditions)] }
        : extraAnd.length > 0 ? { AND: extraAnd } : {})
    });

    const orderBy = getOrderBy(sortBy);

    const runQuery = (tokens: string[], currentPage: number) => {
      const where = buildWhere(tokens);
      return Promise.all([
        prisma.product.findMany({
          where,
          include: productInclude,
          skip: (currentPage - 1) * limit,
          take: limit,
          orderBy
        }),
        prisma.product.count({ where })
      ]);
    };

    let activeTokens = searchTokens;
    let effectivePage = page;
    let [products, total] = await runQuery(activeTokens, effectivePage);
    let isFallback = false;
    let removedTerms: string[] = [];

    // Sin coincidencias exactas: relajar los términos menos frecuentes para sugerir productos relacionados
    if (total === 0 && searchTokens.length > 1) {
      const relaxed = await relaxTokens(searchTokens, async (tokens) =>
        prisma.product.count({ where: buildWhere(tokens) })
      );

      if (relaxed) {
        activeTokens = relaxed.tokens;
        removedTerms = relaxed.removedTerms;
        isFallback = true;
        effectivePage = 1;
        [products, total] = await runQuery(activeTokens, effectivePage);
      }
    }

    const effectiveQuery = activeTokens.join(' ');

    // Ordenar por relevancia si es necesario (usando la consulta efectiva tras el fallback)
    let sortedProducts = products;
    if (sortBy === 'relevance' && effectiveQuery) {
      sortedProducts = products.sort((a, b) => {
        const searchableTextA = [
          a.title,
          a.description,
          ...(a.categories?.map((categoryRelation: any) => categoryRelation.category?.name || '') || []),
          ...(a.variants?.flatMap((variant: any) =>
            variant.attributes?.flatMap((attribute: any) => [
              attribute.attribute?.name || '',
              attribute.value?.value || ''
            ]) || []
          ) || [])
        ].join(' ');

        const searchableTextB = [
          b.title,
          b.description,
          ...(b.categories?.map((categoryRelation: any) => categoryRelation.category?.name || '') || []),
          ...(b.variants?.flatMap((variant: any) =>
            variant.attributes?.flatMap((attribute: any) => [
              attribute.attribute?.name || '',
              attribute.value?.value || ''
            ]) || []
          ) || [])
        ].join(' ');

        const relevanceA = calculateRelevance(searchableTextA, effectiveQuery);
        const relevanceB = calculateRelevance(searchableTextB, effectiveQuery);
        return relevanceB - relevanceA;
      });
    }

    // Obtener filtros disponibles sobre la consulta efectiva
    const filtersResult = await getAvailableFilters(buildWhere(activeTokens));

    const executionTime = Date.now() - startTime;

    return {
      products: sortedProducts.map(product => {
        const cheapestVariant = (product.variants || []).reduce(
          (cheapest: any, variant: any) => (!cheapest || variant.price < cheapest.price ? variant : cheapest),
          null
        );
        return {
          ...product,
          image: product.ProductImage[0]?.url || '/imgs/placeholder.jpg',
          minPrice: cheapestVariant?.price || 0,
          discountPercent: cheapestVariant?.discountPercent || 0,
          inStock: product.variants?.some(v => v.stock > 0) || false
        };
      }),
      total,
      page: effectivePage,
      limit,
      totalPages: Math.ceil(total / limit),
      filters: filtersResult,
      searchInfo: {
        query: searchQuery,
        normalizedQuery,
        totalResults: total,
        executionTime,
        ...(isFallback ? { isFallback: true, effectiveQuery, removedTerms } : {})
      }
    };

  } catch (error) {
    console.error('Error in searchProducts:', error);

    return {
      products: [],
      total: 0,
      page,
      limit,
      totalPages: 0,
      filters: {
        categories: [],
        priceRange: { min: 0, max: 0 },
        attributes: []
      },
      searchInfo: {
        query: searchQuery,
        normalizedQuery,
        totalResults: 0,
        executionTime: Date.now() - startTime
      }
    };
  }
};

// Función auxiliar para obtener filtros disponibles
const getAvailableFilters = async (baseWhereConditions: any) => {
  try {
    // Obtener categorías con conteo
    const categoriesWithCount = await prisma.category.findMany({
      where: {
        isEnabled: true,
        products: {
          some: {
            product: baseWhereConditions
          }
        }
      },
      include: {
        _count: {
          select: {
            products: {
              where: {
                product: baseWhereConditions
              }
            }
          }
        }
      }
    });

    // Obtener rango de precios
    const priceStats = await prisma.productVariant.aggregate({
      where: {
        stock: { gt: 0 },
        product: baseWhereConditions
      },
      _min: { price: true },
      _max: { price: true }
    });

    // Obtener atributos disponibles
    const attributesWithValues = await prisma.attribute.findMany({
      where: {
        variants: {
          some: {
            variant: {
              stock: { gt: 0 },
              product: baseWhereConditions
            }
          }
        }
      },
      include: {
        values: {
          where: {
            variants: {
              some: {
                variant: {
                  stock: { gt: 0 },
                  product: baseWhereConditions
                }
              }
            }
          },
          include: {
            _count: {
              select: {
                variants: {
                  where: {
                    variant: {
                      stock: { gt: 0 },
                      product: baseWhereConditions
                    }
                  }
                }
              }
            }
          }
        }
      }
    });

    return {
      categories: categoriesWithCount.map(cat => ({
        id: cat.id,
        name: cat.name,
        count: cat._count.products
      })),
      priceRange: {
        min: priceStats._min.price || 0,
        max: priceStats._max.price || 0
      },
      attributes: attributesWithValues.map(attr => ({
        id: attr.id,
        name: attr.name,
        values: attr.values.map(val => ({
          id: val.id,
          value: val.value,
          count: val._count.variants
        }))
      }))
    };
  } catch (error) {
    console.error('Error getting available filters:', error);
    return {
      categories: [],
      priceRange: { min: 0, max: 0 },
      attributes: []
    };
  }
};

// Función para búsqueda rápida (autocompletado)
export const getSearchSuggestions = async (query: string, limit: number = 5) => {
  const validation = validateSearchTerm(query);

  if (!validation.isValid) {
    return [];
  }

  const normalizedQuery = normalizeSearchText(validation.cleanTerm);
  const tokens = normalizedQuery
    .split(' ')
    .map(token => token.trim())
    .filter(token => token.length > 1);

  if (tokens.length === 0) {
    return [];
  }

  const baseWhere = {
    isEnabled: true,
    variants: {
      some: {
        stock: { gt: 0 },
        isEnabled: true,
      }
    }
  };

  const buildWhere = (activeTokens: string[]) => ({
    ...baseWhere,
    AND: activeTokens.map(buildSuggestionTokenConditions)
  });

  const fetchProducts = (activeTokens: string[]) => prisma.product.findMany({
    where: buildWhere(activeTokens),
    select: {
      id: true,
      title: true,
      slug: true,
      ProductImage: {
        take: 1,
        orderBy: { sortOrder: 'asc' },
        select: { url: true }
      }
    },
    orderBy: { title: 'asc' },
    take: Math.max(limit * 4, 20)
  });

  try {
    let activeTokens = tokens;
    let products = await fetchProducts(activeTokens);
    let isFallback = false;
    let removedTerms: string[] = [];

    // Igual que en la página de búsqueda: si no hay coincidencias exactas, relajar los términos
    if (products.length === 0 && tokens.length > 1) {
      const relaxed = await relaxTokens(tokens, async (candidateTokens) =>
        prisma.product.count({ where: buildWhere(candidateTokens) })
      );

      if (relaxed) {
        activeTokens = relaxed.tokens;
        removedTerms = relaxed.removedTerms;
        isFallback = true;
        products = await fetchProducts(activeTokens);
      }
    }

    const effectiveQuery = activeTokens.join(' ');
    const sortedProducts = products.sort(
      (a, b) =>
        calculateRelevance(a.title, effectiveQuery) - calculateRelevance(b.title, effectiveQuery) ||
        a.title.localeCompare(b.title)
    ).slice(0, limit);

    return sortedProducts.map(product => ({
      id: product.id,
      title: product.title,
      slug: product.slug,
      image: product.ProductImage[0]?.url || '/imgs/placeholder.jpg',
      ...(isFallback ? { isFallback: true, effectiveQuery, removedTerms } : {})
    }));
  } catch (error) {
    console.error('Error in getSearchSuggestions:', error);
    return [];
  }
};
