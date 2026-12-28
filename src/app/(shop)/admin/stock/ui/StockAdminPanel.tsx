'use client';

import { useMemo, useState } from 'react';
import { createAdminStockMovements, StockMovementRow, StockProductRow } from '@/actions';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

interface Props {
  products: StockProductRow[];
  movements: StockMovementRow[];
}

type Mode = 'RESTOCK' | 'ADJUSTMENT';

const movementTypeLabels: Record<string, string> = {
  INITIAL: 'Inicial',
  RESTOCK: 'Reingreso',
  SALE: 'Venta',
  RETURN: 'Devolución',
  ADJUSTMENT: 'Ajuste',
};

const getFirstEnabledVariantId = (products: StockProductRow[]): string => {
  for (const product of products) {
    const enabled = product.variants.find((variant) => variant.isEnabled);
    if (enabled) return enabled.id;
  }
  return '';
};

export const StockAdminPanel = ({ products, movements }: Props) => {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('RESTOCK');
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id ?? '');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [fillAllValue, setFillAllValue] = useState<string>('');
  const [adjustmentVariantId, setAdjustmentVariantId] = useState<string>(
    getFirstEnabledVariantId(products)
  );
  const [adjustmentQuantity, setAdjustmentQuantity] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedProductId) ?? products[0],
    [selectedProductId, products]
  );

  const { bulkItems, hasInvalidBulkQuantity } = useMemo(() => {
    const items: { variantId: string; quantity: number }[] = [];
    let invalid = false;

    for (const variant of selectedProduct?.variants ?? []) {
      if (!variant.isEnabled) continue;
      const raw = quantities[variant.id];
      if (raw === undefined || raw.trim() === '') continue;
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        invalid = true;
        continue;
      }
      items.push({ variantId: variant.id, quantity: parsed });
    }

    return { bulkItems: items, hasInvalidBulkQuantity: invalid };
  }, [quantities, selectedProduct]);

  const totalBulkQuantity = bulkItems.reduce((sum, item) => sum + item.quantity, 0);

  const selectedAdjustmentVariant = useMemo(() => {
    for (const product of products) {
      const found = product.variants.find((variant) => variant.id === adjustmentVariantId);
      if (found) return { product, variant: found };
    }
    return null;
  }, [adjustmentVariantId, products]);

  const adjustmentPreview = useMemo(() => {
    const parsed = Number(adjustmentQuantity);
    if (!selectedAdjustmentVariant || !Number.isInteger(parsed) || parsed === 0) return null;
    return selectedAdjustmentVariant.variant.stock + parsed;
  }, [adjustmentQuantity, selectedAdjustmentVariant]);

  const handleSelectProduct = (productId: string) => {
    setSelectedProductId(productId);
    setQuantities({});
  };

  const handleFill = (onlyOutOfStock: boolean) => {
    const parsed = Number(fillAllValue);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      toast.error('Ingresá una cantidad entera positiva para rellenar');
      return;
    }

    const nextQuantities: Record<string, string> = { ...quantities };
    let updated = 0;
    for (const variant of selectedProduct?.variants ?? []) {
      if (!variant.isEnabled) continue;
      if (onlyOutOfStock && variant.stock > 0) continue;
      nextQuantities[variant.id] = String(parsed);
      updated += 1;
    }
    if (updated === 0) {
      toast.info('No hay variantes agotadas en este producto');
      return;
    }
    setQuantities(nextQuantities);
  };

  const runMovement = async (items: { variantId: string; quantity: number }[], movementType: Mode) => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    const result = await createAdminStockMovements({
      items,
      movementType,
      reason,
    });

    if (!result.ok) {
      toast.error(result.error || 'No se pudo registrar el movimiento');
      setIsSubmitting(false);
      return;
    }

    toast.success(result.message || 'Movimiento registrado');
    setReason('');
    setQuantities({});
    setFillAllValue('');
    setAdjustmentQuantity('');
    setIsSubmitting(false);
    router.refresh();
  };

  const handleBulkSubmit = () => {
    if (hasInvalidBulkQuantity) {
      toast.error('Las cantidades a ingresar deben ser números enteros positivos');
      return;
    }
    if (bulkItems.length === 0) {
      toast.error('Ingresá una cantidad en al menos una variante');
      return;
    }
    void runMovement(bulkItems, 'RESTOCK');
  };

  const handleAdjustmentSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    const parsed = Number(adjustmentQuantity);
    if (!Number.isInteger(parsed) || parsed === 0) {
      toast.error('La cantidad debe ser un número entero distinto de 0');
      return;
    }
    if (!adjustmentVariantId) {
      toast.error('Seleccioná una variante');
      return;
    }

    await runMovement([{ variantId: adjustmentVariantId, quantity: parsed }], 'ADJUSTMENT');
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap gap-2 border-b">
        <button
          type="button"
          onClick={() => setMode('RESTOCK')}
          className={`border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
            mode === 'RESTOCK'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-gray-600 hover:text-gray-900'
          }`}
        >
          Reingreso por producto
        </button>
        <button
          type="button"
          onClick={() => setMode('ADJUSTMENT')}
          className={`border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
            mode === 'ADJUSTMENT'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-gray-600 hover:text-gray-900'
          }`}
        >
          Ajuste por variante
        </button>
      </div>

      {mode === 'RESTOCK' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-md border bg-white p-4 lg:col-span-4">
            <h2 className="mb-1 text-lg font-semibold">1. Elegí un producto</h2>
            <p className="mb-3 text-xs text-gray-500">
              Entrá por nombre, slug o SKU en el buscador de arriba.
            </p>

            {products.length === 0 ? (
              <p className="text-sm text-gray-500">No hay productos que coincidan con la búsqueda.</p>
            ) : (
              <ul className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                {products.map((product) => {
                  const isSelected = selectedProduct?.id === product.id;
                  const hasOutOfStock = product.variants.some((variant) => variant.stock === 0);
                  return (
                    <li key={product.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectProduct(product.id)}
                        className={`w-full rounded border p-3 text-left transition-colors ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50'
                            : 'hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold">{product.title}</span>
                          {!product.isEnabled && (
                            <span className="shrink-0 rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-700">
                              Desactivado
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
                          <span>{product.variants.length} variantes</span>
                          <span>
                            Stock total: <strong className="text-gray-700">{product.totalStock}</strong>
                          </span>
                          {hasOutOfStock && (
                            <span className="text-amber-700">Hay variantes agotadas</span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-md border bg-white p-4 lg:col-span-8">
            {selectedProduct ? (
              <>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">2. Cargá el ingreso</h2>
                    <p className="text-sm text-gray-600">
                      {selectedProduct.title} · Stock actual total:{' '}
                      <strong>{selectedProduct.totalStock}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="w-24 rounded border p-1.5 text-sm"
                      placeholder="Ej: 10"
                      value={fillAllValue}
                      onChange={(event) => setFillAllValue(event.target.value)}
                      aria-label="Cantidad rápida"
                    />
                    <button
                      type="button"
                      className="rounded border px-2 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
                      disabled={!Number.isInteger(Number(fillAllValue)) || Number(fillAllValue) <= 0}
                      onClick={() => handleFill(false)}
                    >
                      Aplicar a todas
                    </button>
                    <button
                      type="button"
                      className="rounded border px-2 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
                      disabled={!Number.isInteger(Number(fillAllValue)) || Number(fillAllValue) <= 0}
                      onClick={() => handleFill(true)}
                    >
                      Solo agotadas
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left text-sm">Variante</th>
                        <th className="px-3 py-2 text-left text-sm">SKU</th>
                        <th className="px-3 py-2 text-left text-sm">Stock actual</th>
                        <th className="px-3 py-2 text-left text-sm">A ingresar</th>
                        <th className="px-3 py-2 text-left text-sm">Resultante</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedProduct.variants.map((variant) => {
                        const raw = quantities[variant.id] ?? '';
                        const parsed = Number(raw);
                        const isValid = raw.trim() !== '' && Number.isInteger(parsed) && parsed > 0;
                        return (
                          <tr
                            key={variant.id}
                            className={`border-b ${!variant.isEnabled ? 'bg-gray-50 text-gray-400' : ''}`}
                          >
                            <td className="px-3 py-2 text-sm">
                              {variant.label || 'Sin atributos'}
                              {!variant.isEnabled && (
                                <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-600">
                                  Desactivada
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-xs text-gray-500">{variant.sku || '-'}</td>
                            <td className="px-3 py-2 text-sm font-semibold">{variant.stock}</td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                placeholder="0"
                                disabled={!variant.isEnabled}
                                className="w-24 rounded border p-1.5 text-sm disabled:bg-gray-100"
                                value={raw}
                                onChange={(event) =>
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [variant.id]: event.target.value,
                                  }))
                                }
                              />
                            </td>
                            <td
                              className={`px-3 py-2 text-sm font-semibold ${
                                isValid ? 'text-green-700' : 'text-gray-500'
                              }`}
                            >
                              {isValid ? variant.stock + parsed : variant.stock}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t pt-4">
                  <div className="flex flex-col gap-1">
                    <label className="text-sm font-medium">Motivo (opcional, para todo el ingreso)</label>
                    <textarea
                      className="rounded border p-2"
                      rows={2}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Ej: ingreso por compra a proveedor"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className={`text-sm ${hasInvalidBulkQuantity ? 'text-red-700' : 'text-gray-600'}`}>
                      {hasInvalidBulkQuantity
                        ? 'Las cantidades a ingresar deben ser números enteros positivos'
                        : bulkItems.length > 0
                          ? `Se registrarán ${bulkItems.length} ${
                              bulkItems.length === 1 ? 'movimiento' : 'movimientos'
                            } · Total a ingresar: ${totalBulkQuantity} unidades`
                          : 'Ingresá una cantidad en al menos una variante'}
                    </p>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={isSubmitting || bulkItems.length === 0 || hasInvalidBulkQuantity}
                      onClick={handleBulkSubmit}
                    >
                      {isSubmitting ? 'Guardando...' : 'Registrar ingreso'}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-500">No hay productos para mostrar.</p>
            )}
          </section>
        </div>
      )}

      {mode === 'ADJUSTMENT' && (
        <section className="rounded-md border bg-white p-4">
          <h2 className="mb-1 text-lg font-semibold">Ajuste individual de variante</h2>
          <p className="mb-4 text-sm text-gray-600">
            Usalo para corregir el stock de una variante puntual, sumando o descontando unidades.
          </p>

          <form onSubmit={handleAdjustmentSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">Variante</label>
              <select
                className="rounded border p-2"
                value={adjustmentVariantId}
                onChange={(event) => setAdjustmentVariantId(event.target.value)}
                required
              >
                {products
                  .filter((product) => product.variants.some((variant) => variant.isEnabled))
                  .map((product) => (
                    <optgroup key={product.id} label={product.title}>
                      {product.variants
                        .filter((variant) => variant.isEnabled)
                        .map((variant) => (
                          <option key={variant.id} value={variant.id}>
                            {variant.label || 'Sin atributos'}
                            {variant.sku ? ` (${variant.sku})` : ''} · Stock: {variant.stock}
                          </option>
                        ))}
                    </optgroup>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium">Cantidad (+ o -)</label>
              <input
                type="number"
                step="1"
                className="rounded border p-2"
                value={adjustmentQuantity}
                onChange={(event) => setAdjustmentQuantity(event.target.value)}
                placeholder="Ej: -2 / 5"
                required
              />
              <span className="text-xs text-gray-500">
                {adjustmentPreview !== null && selectedAdjustmentVariant
                  ? `Stock actual: ${selectedAdjustmentVariant.variant.stock} → nuevo stock: ${adjustmentPreview}`
                  : 'Podés usar positivos para sumar o negativos para descontar.'}
              </span>
            </div>

            <div className="flex flex-col gap-1 md:col-span-2">
              <label className="text-sm font-medium">Motivo (opcional)</label>
              <textarea
                className="rounded border p-2"
                rows={2}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Ej: corrección de inventario / producto dañado"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="btn-primary"
                disabled={isSubmitting || !adjustmentVariantId}
              >
                {isSubmitting ? 'Guardando...' : 'Registrar ajuste'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-md border bg-white p-4">
        <h2 className="mb-4 text-xl font-semibold">Últimos Movimientos</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className="bg-gray-100">
              <tr>
                <th className="px-4 py-2 text-left text-sm">Fecha</th>
                <th className="px-4 py-2 text-left text-sm">Producto / Variante</th>
                <th className="px-4 py-2 text-left text-sm">Tipo</th>
                <th className="px-4 py-2 text-left text-sm">Cantidad</th>
                <th className="px-4 py-2 text-left text-sm">Antes</th>
                <th className="px-4 py-2 text-left text-sm">Después</th>
                <th className="px-4 py-2 text-left text-sm">Usuario</th>
                <th className="px-4 py-2 text-left text-sm">Motivo</th>
              </tr>
            </thead>
            <tbody>
              {movements.length === 0 && (
                <tr>
                  <td className="px-4 py-3 text-sm text-gray-500" colSpan={8}>
                    Todavía no hay movimientos registrados.
                  </td>
                </tr>
              )}
              {movements.map((movement) => (
                <tr key={movement.id} className="border-b">
                  <td className="px-4 py-2 text-sm">{new Date(movement.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2 text-sm">
                    <div>{movement.variant.product.title}</div>
                    <div className="text-xs text-gray-500">
                      {[movement.variant.label, movement.variant.sku ? `SKU: ${movement.variant.sku}` : '']
                        .filter(Boolean)
                        .join(' · ') || '-'}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-sm">
                    {movementTypeLabels[movement.type] || movement.type}
                  </td>
                  <td className="px-4 py-2 text-sm font-semibold">{movement.quantity}</td>
                  <td className="px-4 py-2 text-sm">{movement.stockBefore}</td>
                  <td className="px-4 py-2 text-sm">{movement.stockAfter}</td>
                  <td className="px-4 py-2 text-sm">
                    {movement.actorUser
                      ? `${movement.actorUser.firstName || ''} ${movement.actorUser.lastName || ''}`.trim() ||
                        movement.actorUser.email
                      : '-'}
                  </td>
                  <td className="px-4 py-2 text-sm">{movement.reason || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
