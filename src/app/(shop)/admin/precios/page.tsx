import { prisma } from '@/lib/prisma'
import { Title } from '@/components'
import { BulkPriceUpdateClient } from './ui/BulkPriceUpdateClient'

export const dynamic = 'force-dynamic'
export const revalidate = 0

interface Props {
  searchParams: Promise<{
    q?: string
    categoryId?: string
    includeDisabled?: string
  }>
}

export default async function BulkPricesPage({ searchParams }: Props) {
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 100) : ''
  const categoryId = typeof sp.categoryId === 'string' ? sp.categoryId : ''
  const includeDisabled = sp.includeDisabled === '1'

  const [allCategories, rawProducts] = await Promise.all([
    prisma.category.findMany({ where: { isEnabled: true }, select: { id: true, name: true, parentId: true } }),
    prisma.product.findMany({
      where: {
        ...(includeDisabled ? {} : { isEnabled: true }),
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: 'insensitive' } },
                { slug: { contains: q, mode: 'insensitive' } },
                { variants: { some: { sku: { contains: q, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      include: {
        categories: { include: { category: { select: { id: true, name: true } } } },
        variants: {
          where: includeDisabled ? {} : { isEnabled: true },
          select: {
            id: true,
            sku: true,
            price: true,
            stock: true,
            isEnabled: true,
            discountPercent: true,
            attributes: { select: { value: { select: { value: true } } }, orderBy: { attribute: { name: 'asc' } } },
          },
          orderBy: { order: 'asc' },
        },
      },
      orderBy: [{ isEnabled: 'desc' }, { title: 'asc' }],
      take: 500,
    }),
  ])

  const childrenByParent = new Map<string, string[]>()
  for (const c of allCategories) {
    if (!c.parentId) continue
    const arr = childrenByParent.get(c.parentId) ?? []
    arr.push(c.id)
    childrenByParent.set(c.parentId, arr)
  }

  const categoryScope = new Set<string>()
  if (categoryId) {
    const queue = [categoryId]
    while (queue.length > 0) {
      const current = queue.shift()!
      if (categoryScope.has(current)) continue
      categoryScope.add(current)
      queue.push(...(childrenByParent.get(current) ?? []))
    }
  }

  const descendantsByCategoryId: Record<string, string[]> = {}
  for (const c of flatCategoryIds()) {
    const scope = new Set<string>()
    const queue = [c]
    while (queue.length > 0) {
      const current = queue.shift()!
      if (scope.has(current)) continue
      scope.add(current)
      queue.push(...(childrenByParent.get(current) ?? []))
    }
    descendantsByCategoryId[c] = Array.from(scope)
  }

  function flatCategoryIds(): string[] {
    return allCategories.map((c) => c.id)
  }

  const products = rawProducts
    .filter((p) => categoryScope.size === 0 || p.categories.some((c) => categoryScope.has(c.category.id)))
    .map((p) => ({
      ...p,
      categories: categoryScope.size > 0
        ? p.categories.filter((c) => categoryScope.has(c.category.id))
        : p.categories,
    }))

  const categoryById = new Map(allCategories.map((c) => [c.id, c]))
  const depthOf = (categoryId: string): number => {
    let depth = 0
    let current = categoryById.get(categoryId)
    const visited = new Set<string>()
    while (current?.parentId && !visited.has(current.parentId)) {
      visited.add(current.parentId)
      depth += 1
      current = categoryById.get(current.parentId)
    }
    return depth
  }

  const flatCategories = allCategories
    .map((c) => ({ id: c.id, name: c.name, depth: depthOf(c.id) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  const rows = products.map((p) => ({
    id: p.id,
    title: p.title,
    slug: p.slug,
    isEnabled: p.isEnabled,
    categories: p.categories.map((c) => ({ id: c.category.id, name: c.category.name })),
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      price: v.price,
      stock: v.stock,
      isEnabled: v.isEnabled,
      discountPercent: Number(v.discountPercent ?? 0),
      label: v.attributes.map((a) => a.value?.value).filter(Boolean).join(' / ') || 'Variante',
    })),
  }))

  return (
    <>
      <Title title="Actualización masiva de precios" subtitle="Ajustá precios o descuentos por categoría, filtro o selección manual" />
      <BulkPriceUpdateClient
        initialQuery={q}
        initialCategoryId={categoryId}
        initialIncludeDisabled={includeDisabled}
        categories={flatCategories}
        categoryDescendants={descendantsByCategoryId}
        products={rows}
      />
    </>
  )
}
