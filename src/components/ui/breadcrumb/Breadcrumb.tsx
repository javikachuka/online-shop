import Link from "next/link";

export interface BreadcrumbItem {
  name: string;
  href: string;
}

interface Props {
  items: BreadcrumbItem[];
  className?: string;
}

export const Breadcrumb = ({ items, className }: Props) => {
  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className={`max-md:px-4 ${className ?? ""}`}>
      <ol className="flex flex-wrap items-center gap-1 text-sm text-gray-500">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <li key={`${item.href}-${index}`} className="flex items-center gap-1 min-w-0">
              {index > 0 && (
                <span aria-hidden="true" className="text-gray-400 select-none">
                  /
                </span>
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className="text-gray-800 font-medium truncate max-w-[220px] sm:max-w-none"
                  title={item.name}
                >
                  {item.name}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="hover:text-gray-800 hover:underline transition-colors truncate max-w-[180px] sm:max-w-none"
                  title={item.name}
                >
                  {item.name}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
