'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { bulkUpdatePrices, type BulkPriceUpdateResult } from '@/actions'
import { currencyFormat } from '@/utils'

type ProductRow = {
  id: string
  title: string
  slug: string
  isEnabled: boolean
  categories: { id: string; name: string }[]
  variants: {
    id: string
    sku: string | null
    price: number
    stock: number
    isEnabled: boolean
    discountPercent: number
    label: string
  }[]
}

type CategoryOption = { id: string; name: string; depth: number }

type ActionTarget = 'price' | 'discount'
type PriceMode = 'percent_inc' | 'percent_dec' | 'fixed_inc' | 'fixed_dec' | 'set'
type DiscountMode = 'percent_set' | 'percent_inc' | 'percent_dec' | 'clear'
type Rounding = 'none' | '10' | '100' | '1000'

type BulkPreviewItem = {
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

type BulkUpdateResponse = Omit<BulkPriceUpdateResult, 'items'> & { items: BulkPreviewItem[] }

interface Props {
  initialQuery: string
  initialCategoryId: string
  initialIncludeDisabled: boolean
  categories: CategoryOption[]
  categoryDescendants: Record<string, string[]>
  products: ProductRow[]
}

const PRICE_MODES: { value: PriceMode; label: string; hint: string }[] = [
  { value: 'percent_inc', label: 'Aumentar %', hint: 'Ej: +25%' },
  { value: 'percent_dec', label: 'Reducir %', hint: 'Ej: -10%' },
  { value: 'fixed_inc', label: 'Sumar monto fijo', hint: 'Ej: +$1.000' },
  { value: 'fixed_dec', label: 'Restar monto fijo', hint: 'Ej: -$500' },
  { value: 'set', label: 'Setear precio exacto', hint: 'Con cuidado en selecciones grandes' },
]

const DISCOUNT_MODES: { value: DiscountMode; label: string; hint: string }[] = [
  { value: 'percent_set', label: 'Setear descuento %', hint: 'Ej: 15% para Navidad' },
  { value: 'percent_inc', label: 'Aumentar descuento %', hint: 'Ej: +5%' },
  { value: 'percent_dec', label: 'Reducir descuento %', hint: 'Ej: -5%' },
  { value: 'clear', label: 'Quitar descuento', hint: 'Vuelve a 0%' },
]

const effectivePrice = (price: number, discountPercent: number) =>
  currencyFormat(Math.round(price * (1 - discountPercent / 100)))

export const BulkPriceUpdateClient = ({
  initialQuery,
  initialCategoryId,
  initialIncludeDisabled,
  categories,
  categoryDescendants,
  products,
}: Props) => {
  const router = useRouter()
  const [query, setQuery] = useState(initialQuery)
  const [categoryId, setCategoryId] = useState(initialCategoryId)
  const [includeDisabled, setIncludeDisabled] = useState(initialIncludeDisabled)
  const [onlyWithDiscount, setOnlyWithDiscount] = useState(false)
  const [onlyWithoutDiscount, setOnlyWithoutDiscount] = useState(false)

  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>([])
  const [expandedProducts, setExpandedProducts] = useState<string[]>([])

  const [target, setTarget] = useState<ActionTarget>('price')
  const [priceMode, setPriceMode] = useState<PriceMode>('percent_inc')
  const [discountMode, setDiscountMode] = useState<DiscountMode>('percent_set')
  const [value, setValue] = useState('15')
  const [rounding, setRounding] = useState<Rounding>('100')
  const [confirmText, setConfirmText] = useState('')

  const [preview, setPreview] = useState<BulkUpdateResponse | null>(null)
  const [showApplyModal, setShowApplyModal] = useState(false)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [loadingApply, setLoadingApply] = useState(false)

  const mode = target === 'price' ? priceMode : discountMode

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase()
    const categoryScope = categoryId ? new Set(categoryDescendants[categoryId] ?? [categoryId]) : null
    return products.filter((p) => {
      if (!includeDisabled && !p.isEnabled) return false
      if (categoryScope) {
        const inCategory = p.categories.some((c) => categoryScope.has(c.id))
        if (!inCategory) return false
      }
      if (q) {
        const matches =
          p.title.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.variants.some((v) => v.sku?.toLowerCase().includes(q))
        if (!matches) return false
      }
      const matchingVariants = p.variants.filter((v) => {
        if (!includeDisabled && !v.isEnabled) return false
        if (onlyWithDiscount && !(v.discountPercent > 0)) return false
        if (onlyWithoutDiscount && v.discountPercent > 0) return false
        return true
      })
      return matchingVariants.length > 0
    })
  }, [products, query, categoryId, categoryDescendants, includeDisabled, onlyWithDiscount, onlyWithoutDiscount])

  const visibleVariantIds = useMemo(
    () => filteredProducts.flatMap((p) => p.variants.map((v) => v.id)),
    [filteredProducts]
  )

  const selectedVisibleCount = selectedVariantIds.filter((id) => visibleVariantIds.includes(id)).length

  const buildInput = (dryRun: boolean) => ({
    categoryIds: categoryId ? [categoryId] : [],
    query,
    includeDisabled,
    onlyWithDiscount,
    onlyWithoutDiscount,
    variantIds: selectedVariantIds.length > 0 ? selectedVariantIds : undefined,
    target,
    mode,
    value: mode === 'clear' ? 0 : Number(value),
    rounding: target === 'price' ? rounding : ('none' as Rounding),
    dryRun,
  })

  const handlePreview = async () => {
    setLoadingPreview(true)
    setPreview(null)
    try {
      const res = await bulkUpdatePrices(buildInput(true))
      if (!res.ok) {
        toast.error(res.error || 'No se pudo generar la vista previa')
        return
      }
      setPreview(res)
      if (res.affectedVariants === 0) {
        toast.info('No hay variantes que cambien con estos parámetros')
      }
    } catch {
      toast.error('Error al generar la vista previa')
    } finally {
      setLoadingPreview(false)
    }
  }

  const handleApply = async () => {
    setLoadingApply(true)
    try {
      const res = await bulkUpdatePrices(buildInput(false))
      if (!res.ok) {
        toast.error(res.error || 'No se pudo aplicar el cambio')
        return
      }
      toast.success(`Se actualizaron ${res.affectedVariants} variante(s) de ${res.affectedProducts} producto(s)`)
      setShowApplyModal(false)
      setSelectedVariantIds([])
      setPreview(null)
      setConfirmText('')
      setQuery('')
      setCategoryId('')
      setOnlyWithDiscount(false)
      setOnlyWithoutDiscount(false)
      router.refresh()
    } catch {
      toast.error('Error al aplicar los cambios')
    } finally {
      setLoadingApply(false)
    }
  }

  const toggleVariant = (id: string) => {
    setSelectedVariantIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]
    )
  }

  const toggleProductVariants = (variantIds: string[]) => {
    const allSelected = variantIds.every((id) => selectedVariantIds.includes(id))
    setSelectedVariantIds((prev) =>
      allSelected
        ? prev.filter((id) => !variantIds.includes(id))
        : Array.from(new Set([...prev, ...variantIds]))
    )
  }

  const applyFilters = (nextIncludeDisabled = includeDisabled) => {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (categoryId) params.set('categoryId', categoryId)
    if (nextIncludeDisabled) params.set('includeDisabled', '1')
    router.push(`/admin/precios${params.toString() ? `?${params.toString()}` : ''}`)
  }

  const highImpact = (preview?.affectedVariants ?? 0) >= 30

  return (
    <div className="max-w-7xl mx-auto px-4 pb-20 space-y-6">
      {/* Filtros */}
      <div className="bg-white border rounded-lg p-5 shadow-sm">
        <h3 className="font-semibold mb-4">1. Alcance</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Categoría (incluye subcategorías)</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full border rounded px-3 py-2 text-sm"
            >
              <option value="">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {'— '.repeat(c.depth)}{c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Buscar (título, slug o SKU)</label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej: iPhone"
              className="w-full border rounded px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end gap-2">
            <button type="button" onClick={() => applyFilters()} className="btn-primary text-sm">
              Filtrar
            </button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-5 text-sm text-gray-700">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={includeDisabled}
              onChange={(e) => {
                setIncludeDisabled(e.target.checked)
                applyFilters(e.target.checked)
              }}
            />
            Incluir productos/variantes desactivados
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={onlyWithDiscount}
              onChange={(e) => {
                setOnlyWithDiscount(e.target.checked)
                if (e.target.checked) setOnlyWithoutDiscount(false)
              }}
            />
            Solo con descuento
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={onlyWithoutDiscount}
              onChange={(e) => {
                setOnlyWithoutDiscount(e.target.checked)
                if (e.target.checked) setOnlyWithDiscount(false)
              }}
            />
            Solo sin descuento
          </label>
        </div>
      </div>

      {/* Acción */}
      <div className="bg-white border rounded-lg p-5 shadow-sm">
        <h3 className="font-semibold mb-4">2. Acción a aplicar</h3>
        <div className="flex flex-wrap gap-3 mb-4">
          <button
            type="button"
            onClick={() => setTarget('price')}
            className={`px-4 py-2 rounded border text-sm font-medium ${target === 'price' ? 'bg-black text-white border-black' : 'bg-white text-gray-700'}`}
          >
            Ajustar precio base ($)
          </button>
          <button
            type="button"
            onClick={() => setTarget('discount')}
            className={`px-4 py-2 rounded border text-sm font-medium ${target === 'discount' ? 'bg-black text-white border-black' : 'bg-white text-gray-700'}`}
          >
            Ajustar descuento de temporada (%)
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-sm font-medium mb-1">Modo</label>
            <select
              value={mode}
              onChange={(e) => {
                if (target === 'price') setPriceMode(e.target.value as PriceMode)
                else setDiscountMode(e.target.value as DiscountMode)
              }}
              className="w-full border rounded px-3 py-2 text-sm"
            >
              {(target === 'price' ? PRICE_MODES : DISCOUNT_MODES).map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              {(target === 'price' ? PRICE_MODES : DISCOUNT_MODES).find((m) => m.value === mode)?.hint}
            </p>
          </div>
          {mode !== 'clear' && (
            <div>
              <label className="block text-sm font-medium mb-1">
                {target === 'price' ? (mode.includes('percent') ? 'Porcentaje (%)' : 'Monto ($)') : 'Porcentaje (%)'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
          )}
          {target === 'price' && (
            <div>
              <label className="block text-sm font-medium mb-1">Redondeo (ARS)</label>
              <select
                value={rounding}
                onChange={(e) => setRounding(e.target.value as Rounding)}
                className="w-full border rounded px-3 py-2 text-sm"
              >
                <option value="none">Sin redondeo (entero)</option>
                <option value="10">Múltiplo de $10</option>
                <option value="100">Múltiplo de $100</option>
                <option value="1000">Múltiplo de $1.000</option>
              </select>
            </div>
          )}
          <div className="md:col-span-1">
            <button
              type="button"
              onClick={handlePreview}
              disabled={loadingPreview}
              className="btn-primary w-full text-sm disabled:opacity-50"
            >
              {loadingPreview ? 'Calculando...' : 'Ver vista previa'}
            </button>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          Si no marcás variantes, se aplica a <strong>todas las variantes habilitadas que coincidan con el filtro</strong>.
          Para afinar, marcá las variantes puntuales en la tabla de abajo.
        </p>
      </div>

      {/* Vista previa */}
      {preview && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-blue-900">
                Vista previa: {preview.affectedVariants} variante(s) en {preview.affectedProducts} producto(s)
              </h3>
              <p className="text-sm text-blue-800 mt-1">
                Mostrando hasta 200 filas. El descuento se aplica sobre el precio base, igual que en la tienda.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmText('')
                setShowApplyModal(true)
              }}
              disabled={preview.affectedVariants === 0}
              className="btn-primary disabled:opacity-50"
            >
              Aplicar cambios
            </button>
          </div>
          {preview.warnings && preview.warnings.length > 0 && (
            <ul className="mt-3 text-sm text-amber-800 list-disc pl-5">
              {preview.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
          <div className="mt-4 overflow-x-auto max-h-80">
            <table className="min-w-full text-sm">
              <thead className="bg-blue-100">
                <tr>
                  <th className="px-3 py-2 text-left">Producto</th>
                  <th className="px-3 py-2 text-left">Variante</th>
                  <th className="px-3 py-2 text-right">Precio actual</th>
                  <th className="px-3 py-2 text-right">Precio nuevo</th>
                  <th className="px-3 py-2 text-right">Desc. actual</th>
                  <th className="px-3 py-2 text-right">Desc. nuevo</th>
                  <th className="px-3 py-2 text-right">Precio final nuevo</th>
                </tr>
              </thead>
              <tbody>
                {preview.items.map((item) => (
                  <tr key={item.variantId} className="border-t border-blue-100">
                    <td className="px-3 py-2">{item.productTitle}</td>
                    <td className="px-3 py-2 text-gray-600">{item.variantLabel}</td>
                    <td className="px-3 py-2 text-right">{currencyFormat(item.beforePrice)}</td>
                    <td className="px-3 py-2 text-right font-medium">{currencyFormat(item.afterPrice)}</td>
                    <td className="px-3 py-2 text-right">{item.beforeDiscount ?? 0}%</td>
                    <td className="px-3 py-2 text-right font-medium">{item.afterDiscount ?? 0}%</td>
                    <td className="px-3 py-2 text-right font-medium">
                      {effectivePrice(item.afterPrice, item.afterDiscount ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Listado para selección manual */}
      <div className="bg-white border rounded-lg p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 className="font-semibold">3. Selección manual (opcional)</h3>
          <div className="flex items-center gap-4 text-sm">
            <span>{filteredProducts.length} producto(s)</span>
            <span>{selectedVisibleCount} variante(s) marcada(s)</span>
            {selectedVariantIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedVariantIds([])}
                className="text-blue-600 hover:underline"
              >
                Limpiar selección
              </button>
            )}
          </div>
        </div>
        <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
          {filteredProducts.length === 0 && (
            <p className="text-sm text-gray-500 py-4 text-center">No hay productos para los filtros elegidos.</p>
          )}
          {filteredProducts.map((p) => {
            const variantIds = p.variants.map((v) => v.id)
            const expanded = expandedProducts.includes(p.id)
            const allSelected = variantIds.length > 0 && variantIds.every((id) => selectedVariantIds.includes(id))
            const someSelected = variantIds.some((id) => selectedVariantIds.includes(id))
            return (
              <div key={p.id} className="border rounded">
                <div className="flex flex-wrap items-center gap-3 px-3 py-2 bg-gray-50">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected }}
                    onChange={() => toggleProductVariants(variantIds)}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedProducts((prev) =>
                        prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                      )
                    }
                    className="font-medium text-left hover:underline"
                  >
                    {expanded ? '▾' : '▸'} {p.title}
                  </button>
                  <span className="text-xs text-gray-500">
                    {p.categories.map((c) => c.name).join(', ') || 'Sin categoría'}
                  </span>
                  {!p.isEnabled && <span className="text-xs text-red-600">Desactivado</span>}
                  <span className="text-xs text-gray-500 ml-auto">{variantIds.length} variante(s)</span>
                </div>
                {expanded && (
                  <div className="divide-y">
                    {p.variants.map((v) => (
                      <label
                        key={v.id}
                        className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm cursor-pointer hover:bg-gray-50"
                      >
                        <input
                          type="checkbox"
                          checked={selectedVariantIds.includes(v.id)}
                          onChange={() => toggleVariant(v.id)}
                        />
                        <span className="font-medium">{v.label}</span>
                        {v.sku && <span className="text-xs text-gray-400">SKU {v.sku}</span>}
                        {!v.isEnabled && <span className="text-xs text-red-600">Desactivada</span>}
                        <span className="ml-auto text-gray-600">
                          {currencyFormat(v.price)}
                          {v.discountPercent > 0 && (
                            <span className="ml-1 text-green-600">-{v.discountPercent}%</span>
                          )}
                          {' → '}
                          <strong>{effectivePrice(v.price, v.discountPercent)}</strong>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Modal de confirmación */}
      {showApplyModal && preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40 p-4">
          <div className="bg-white rounded-lg shadow-lg p-6 max-w-lg w-full">
            <h3 className="text-lg font-bold mb-2">Confirmar actualización</h3>
            <p className="text-sm text-gray-700 mb-4">
              Se modificarán <strong>{preview.affectedVariants} variante(s)</strong> de{' '}
              <strong>{preview.affectedProducts} producto(s)</strong>. Esta acción actualiza precios/descuentos
              en la tienda de inmediato.
            </p>
            {highImpact && (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-3 mb-4">
                Estás por modificar más de 30 variantes. Escribí <strong>APLICAR</strong> para confirmar.
              </p>
            )}
            {highImpact && (
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="APLICAR"
                className="w-full border rounded px-3 py-2 text-sm mb-4"
              />
            )}
            <div className="flex gap-4 justify-end">
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                disabled={loadingApply}
                className="px-4 py-2 rounded bg-gray-200 text-gray-800 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApply}
                disabled={loadingApply || (highImpact && confirmText.trim() !== 'APLICAR')}
                className="px-4 py-2 rounded font-bold text-white bg-black disabled:opacity-50"
              >
                {loadingApply ? 'Aplicando...' : 'Aplicar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
