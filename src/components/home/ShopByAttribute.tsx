import Link from 'next/link';
import { FeaturedAttributeResult } from '@/actions/catalog/get-featured-attribute-values';

interface Props {
  data: FeaturedAttributeResult;
  titleOverride?: string | null;
}

export const ShopByAttribute = ({ data, titleOverride }: Props) => {
  const { attribute, values } = data;
  if (!attribute || values.length === 0) return null;

  const label = titleOverride || attribute.name;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <span className="text-xs font-medium text-gray-500">{label}:</span>
      {values.map((item) => (
        <Link
          key={item.valueId}
          href={`/search?attr_${attribute.id}=${encodeURIComponent(item.valueId)}`}
          className="inline-flex items-center rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-700 hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50 transition-colors"
          title={`${item.value} (${item.productCount} ${item.productCount === 1 ? 'producto' : 'productos'})`}
        >
          {item.value}
        </Link>
      ))}
      <Link
        href="/search"
        className="text-xs text-blue-600 hover:underline whitespace-nowrap"
      >
        Ver todo
      </Link>
    </div>
  );
};
