export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { getStockProducts } from '@/actions';
import { Pagination, Title } from '@/components';
import Link from 'next/link';
import { StockAdminPanel } from './ui/StockAdminPanel';

interface Props {
  searchParams: Promise<{
    page?: string;
    q?: string;
    includeDisabled?: string;
  }>;
}

export default async function AdminStockPage({ searchParams }: Props) {
  const resolvedSearchParams = await searchParams;
  const page = resolvedSearchParams.page ? parseInt(resolvedSearchParams.page, 10) : 1;
  const query = resolvedSearchParams.q ?? '';
  const includeDisabled = resolvedSearchParams.includeDisabled === '1';

  const result = await getStockProducts(page, 20, query, includeDisabled);

  const toggleDisabledParams = new URLSearchParams();
  if (query.trim()) toggleDisabledParams.set('q', query.trim());
  if (!includeDisabled) toggleDisabledParams.set('includeDisabled', '1');
  const toggleDisabledHref = `/admin/stock${toggleDisabledParams.toString() ? `?${toggleDisabledParams.toString()}` : ''}`;

  return (
    <>
      <Title title="Gestión de Stock" subtitle="Reingreso de mercadería y ajustes de inventario" />

      {!result.ok ? (
        <div className="mb-20 rounded-md border border-red-200 bg-red-50 p-4 text-red-700">
          {result.error || 'No se pudieron cargar los datos de stock'}
        </div>
      ) : (
        <>
          <form className="mb-3 flex flex-wrap items-center gap-2" method="GET">
            <input
              name="q"
              defaultValue={query}
              placeholder="Buscar por producto, slug o SKU"
              className="w-full max-w-xl rounded border p-2"
            />
            {includeDisabled && <input type="hidden" name="includeDisabled" value="1" />}
            <button className="btn-primary" type="submit">
              Buscar
            </button>
          </form>

          <div className="mb-6 text-sm">
            <Link href={toggleDisabledHref} className="text-blue-700 underline">
              {includeDisabled ? 'Ocultar productos y variantes desactivados' : 'Incluir productos y variantes desactivados'}
            </Link>
          </div>

          <StockAdminPanel
            products={result.products}
            movements={result.movements}
          />

          {result.totalPages > 1 && <Pagination totalPages={result.totalPages} />}
        </>
      )}
    </>
  );
}
