'use server'

import { auth } from '@/auth.config'
import { prisma } from '@/lib/prisma'
import { revalidatePath, revalidateTag } from 'next/cache'
import { revalidateCatalogPublicPaths } from '@/lib/catalog-revalidation'
import { Prisma } from '@prisma/client'

type ActionTarget = 'price' | 'discount'
type PriceMode = 'percent_inc' | 'percent_dec' | 'fixed_inc' | 'fixed_dec' | 'set'
type DiscountMode = 'percent_set' | 'percent_inc' | 'percent_dec' | 'clear'
type Rounding = 'none' | '10' | '100' | '1000'

export interface BulkPriceUpdateInput {
  // alcance
  categoryIds?: string[]
  query?: string
  includeDisabled?: boolean
  onlyWithDiscount?: boolean
  onlyWithoutDiscount?: boolean
  // selección explícita (si se envía, limita a estas variantes)
  variantIds?: string[]
  // acción
  target: ActionTarget
  mode: PriceMode | DiscountMode
  value: number
  rounding: Rounding
  dryRun: boolean
}

type PreviewItem = {
  variantId: string
  productId: string
  productTitle: string
  variantLabel: string
  sku: string | null
  beforePrice: number
  afterPrice: number
  beforeDiscount: number | null
  afterDiscount: number | null
}

export interface BulkPriceUpdateResult {
  ok: boolean
  error?: string
  dryRun: boolean
  affectedProducts: number
  affectedVariants: number
  skippedVariants: number
  items: PreviewItem[]
  warnings?: string[]
}

const roundValue = (value: number, rounding: Rounding): number => {
  if (rounding === 'none') return Math.round(value)
  const step = Number(rounding)
  if (!step || step <= 0) return Math.round(value)
  return Math.round(value / step) * step
}

const clampPrice = (value: number) => Math.max(0, Math.round(value))
const clampDiscount = (value: number) => Math.min(100, Math.max(0, Math.round(value * 100) / 100))

const buildVariantLabel = (attributes: { value: { value: string } | null }[]) => {
  const parts = attributes.map((a) => a.value?.value).filter(Boolean) as string[]
  return parts.length > 0 ? parts.join(' / ') : 'Variante'
}

async function expandCategoryIds(categoryIds: string[]): Promise<string[]> {
  if (categoryIds.length === 0) return []
  const categories = await prisma.category.findMany({ select: { id: true, parentId: true } })
  const childrenByParent = new Map<string, string[]>()
  for (const c of categories) {
    if (!c.parentId) continue
    const arr = childrenByParent.get(c.parentId) ?? []
    arr.push(c.id)
    childrenByParent.set(c.parentId, arr)
  }
  const result = new Set<string>()
  const queue = [...categoryIds]
  while (queue.length > 0) {
    const current = queue.shift()!
    if (result.has(current)) continue
    result.add(current)
    for (const child of childrenByParent.get(current) ?? []) queue.push(child)
  }
  return Array.from(result)
}

export const bulkUpdatePrices = async (input: BulkPriceUpdateInput): Promise<BulkPriceUpdateResult> => {
  const session = await auth()
  if (!session?.user?.id) {
    return { ok: false, error: 'Usuario no autenticado', dryRun: !!input?.dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
  }
  if (session.user.role !== 'admin') {
    return { ok: false, error: 'No autorizado', dryRun: !!input?.dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
  }

  const target = input.target
  const mode = input.mode
  const value = Number(input.value)
  const rounding = (input.rounding ?? 'none') as Rounding
  const dryRun = !!input.dryRun
  const includeDisabled = !!input.includeDisabled

  if (target !== 'price' && target !== 'discount') {
    return { ok: false, error: 'Acción inválida', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
  }

  if (mode !== 'clear') {
    if (Number.isNaN(value) || !Number.isFinite(value)) {
      return { ok: false, error: 'El valor debe ser un número válido', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
    }
  }

  if (target === 'price') {
    const allowed: PriceMode[] = ['percent_inc', 'percent_dec', 'fixed_inc', 'fixed_dec', 'set']
    if (!allowed.includes(mode as PriceMode)) {
      return { ok: false, error: 'Modo de precio inválido', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
    }
    if (mode === 'percent_inc' || mode === 'percent_dec') {
      if (value < 0 || value > 1000) return { ok: false, error: 'El porcentaje debe estar entre 0 y 1000', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
    }
    if (mode === 'fixed_inc' || mode === 'fixed_dec' || mode === 'set') {
      if (value < 0) return { ok: false, error: 'El monto no puede ser negativo', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
    }
  } else {
    const allowed: DiscountMode[] = ['percent_set', 'percent_inc', 'percent_dec', 'clear']
    if (!allowed.includes(mode as DiscountMode)) {
      return { ok: false, error: 'Modo de descuento inválido', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
    }
    if (mode !== 'clear' && (value < 0 || value > 100)) {
      return { ok: false, error: 'El porcentaje de descuento debe estar entre 0 y 100', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
    }
  }

  const variantIds = Array.from(new Set((input.variantIds ?? []).filter(Boolean)))
  const hasExplicitSelection = variantIds.length > 0

  const searchTerm = (input.query ?? '').trim().slice(0, 100)
  const categoryIds = await expandCategoryIds(Array.from(new Set((input.categoryIds ?? []).filter(Boolean))))

  const andFilters: Prisma.ProductWhereInput[] = []
  if (!includeDisabled) andFilters.push({ isEnabled: true })

  if (searchTerm) {
    andFilters.push({
      OR: [
        { title: { contains: searchTerm, mode: 'insensitive' } },
        { slug: { contains: searchTerm, mode: 'insensitive' } },
        { variants: { some: { sku: { contains: searchTerm, mode: 'insensitive' } } } },
      ],
    })
  }

  if (categoryIds.length > 0) {
    andFilters.push({ categories: { some: { categoryId: { in: categoryIds } } } })
  }

  const variantWhere: Prisma.ProductVariantWhereInput = {}
  if (!includeDisabled) variantWhere.isEnabled = true
  if (hasExplicitSelection) variantWhere.id = { in: variantIds }
  if (input.onlyWithDiscount) variantWhere.discountPercent = { gt: 0 }
  if (input.onlyWithoutDiscount) {
    variantWhere.discountPercent = { lte: 0 }
  }

  andFilters.push({ variants: { some: variantWhere } })
  const where: Prisma.ProductWhereInput = andFilters.length > 0 ? { AND: andFilters } : {}

  try {
    const products = await prisma.product.findMany({
      where,
      select: {
        id: true,
        title: true,
        slug: true,
        categories: { select: { categoryId: true } },
        variants: {
          where: variantWhere,
          select: {
            id: true,
            sku: true,
            price: true,
            discountPercent: true,
            attributes: { select: { value: { select: { value: true } } }, orderBy: { attribute: { name: 'asc' } } },
          },
          orderBy: { order: 'asc' },
        },
      },
      orderBy: [{ title: 'asc' }],
    })

    const warnings: string[] = []
    const changes: { variantId: string; productId: string; beforePrice: number; afterPrice: number; beforeDiscount: number; afterDiscount: number }[] = []
    const items: PreviewItem[] = []

    for (const product of products) {
      for (const variant of product.variants) {
        const beforePrice = variant.price
        const beforeDiscount = variant.discountPercent ?? 0
        let afterPrice = beforePrice
        let afterDiscount = beforeDiscount

        if (target === 'price') {
          let computed = beforePrice
          switch (mode as PriceMode) {
            case 'percent_inc':
              computed = beforePrice * (1 + value / 100)
              break
            case 'percent_dec':
              computed = beforePrice * (1 - value / 100)
              break
            case 'fixed_inc':
              computed = beforePrice + value
              break
            case 'fixed_dec':
              computed = beforePrice - value
              break
            case 'set':
              computed = value
              break
          }
          afterPrice = clampPrice(roundValue(computed, rounding))
        } else {
          let computed = beforeDiscount
          switch (mode as DiscountMode) {
            case 'percent_set':
              computed = value
              break
            case 'percent_inc':
              computed = beforeDiscount + value
              break
            case 'percent_dec':
              computed = beforeDiscount - value
              break
            case 'clear':
              computed = 0
              break
          }
          afterDiscount = clampDiscount(computed)
        }

        const changed = afterPrice !== beforePrice || afterDiscount !== beforeDiscount
        if (!changed) continue

        if (afterPrice === 0 && beforePrice !== 0) {
          warnings.push(`"${product.title}" quedaría con precio $0.`)
        }

        changes.push({
          variantId: variant.id,
          productId: product.id,
          beforePrice,
          afterPrice,
          beforeDiscount,
          afterDiscount,
        })

        items.push({
          variantId: variant.id,
          productId: product.id,
          productTitle: product.title,
          variantLabel: buildVariantLabel(variant.attributes as any),
          sku: variant.sku ?? null,
          beforePrice,
          afterPrice,
          beforeDiscount,
          afterDiscount,
        })
      }
    }

    const affectedProductIds = Array.from(new Set(changes.map((c) => c.productId)))
    const affectedCategoryIds = Array.from(
      new Set(products.filter((p) => affectedProductIds.includes(p.id)).flatMap((p) => p.categories.map((c) => c.categoryId)))
    )
    const affectedSlugs = products.filter((p) => affectedProductIds.includes(p.id)).map((p) => p.slug)

    const previewItems = items.slice(0, 200)
    const uniqueWarnings = Array.from(new Set(warnings)).slice(0, 10)

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        affectedProducts: affectedProductIds.length,
        affectedVariants: changes.length,
        skippedVariants: 0,
        items: previewItems,
        warnings: uniqueWarnings,
      }
    }

    if (changes.length === 0) {
      return {
        ok: true,
        dryRun: false,
        affectedProducts: 0,
        affectedVariants: 0,
        skippedVariants: 0,
        items: [],
        warnings: ['No hubo cambios para aplicar (los valores ya estaban como se solicitó).'],
      }
    }

    const chunkSize = 100
    await prisma.$transaction(
      async (tx) => {
        for (let i = 0; i < changes.length; i += chunkSize) {
          const chunk = changes.slice(i, i + chunkSize)
          await Promise.all(
            chunk.map((c) =>
              tx.productVariant.update({
                where: { id: c.variantId },
                data: {
                  ...(target === 'price' ? { price: c.afterPrice } : {}),
                  ...(target === 'discount' ? { discountPercent: c.afterDiscount } : {}),
                },
              })
            )
          )
        }
      },
      { timeout: 30000 }
    )

    revalidatePath('/admin/products')
    revalidatePath('/admin/precios')
    revalidateTag('sitemap')

    await revalidateCatalogPublicPaths({
      productSlugs: affectedSlugs,
      categoryIds: affectedCategoryIds,
    })

    return {
      ok: true,
      dryRun: false,
      affectedProducts: affectedProductIds.length,
      affectedVariants: changes.length,
      skippedVariants: 0,
      items: previewItems,
      warnings: uniqueWarnings,
    }
  } catch (error) {
    console.error('bulkUpdatePrices error', error)
    return { ok: false, error: 'No se pudo aplicar la actualización masiva', dryRun, affectedProducts: 0, affectedVariants: 0, skippedVariants: 0, items: [] }
  }
}
