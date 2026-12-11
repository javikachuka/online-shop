import Link from 'next/link';
import { Category } from '@/interfaces';

interface Props {
  categories: Category[];
  title?: string;
  limit?: number;
}

export const CategoryQuickLinks = ({ categories, title = 'Categorías', limit = 4 }: Props) => {
  const items = categories.filter((c) => c.isEnabled).slice(0, limit);
  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <span className="text-xs font-medium text-gray-500">{title}:</span>
      {items.map((category) => (
        <Link
          key={category.id}
          href={`/categoria/${category.slug}`}
          className="inline-flex items-center rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-700 hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50 transition-colors"
        >
          {category.name}
        </Link>
      ))}
    </div>
  );
};
