---
name: SEO tienda
description: Reglas de SEO específicas de esta tienda (iOS Pro) sobre Next 15 App Router y Prisma. Complementa a la skill seo-audit con el mapa real de rutas, precios en ARS con descuento por variante, isEnabled, JSON-LD de Product/Offer y sitemap/robots. Usar al auditar SEO o al implementar metadata, canonical o structured data en este repo.
---

# SEO tienda (iOS Pro)

Cargá primero `seo-audit`: esto no lo reemplaza, lo aterriza al código real.
No repitas acá las reglas de `AGENTS.md`.

## Mapa real del sitio

- Base de URLs: `src/app/layout.tsx` → `metadataBase` = `NEXT_PUBLIC_BASE_URL ?? https://iospro.com.ar`.
  Escribí canónicas relativas (`/product/<slug>`) y Next las absolutiza.
- Indexables: `/` (`src/app/(shop)/page.tsx`), `/product/[slug]`, `/categoria/[...slug]`
  (el array de slug es la jerarquía completa de categorías).
- No indexables: `/search`, `/cart`, `/checkout`, `/orders`, `/profile`, `/admin/*`,
  `/mercadopago/*`, `/api/*`. Hoy solo `/search` es indexable por error: no tiene `metadata`.
- `src/middleware.ts` ya excluye `robots.txt` y `sitemap.xml` del matcher, así que
  `src/app/robots.ts` y `src/app/sitemap.ts` funcionan sin tocar el middleware.
- Estado actual (nov 2026): sin `sitemap.ts`, sin `robots.ts`, sin JSON-LD. `metadata` solo en
  root layout, home, producto y categoría.

## Datos que van al schema

| Dato | Origen real | Ojo |
|---|---|---|
| Precio | `ProductVariant.price` | Final = `price * (1 - discountPercent/100)`, misma fórmula que `src/utils/analytics-mappers.ts`. Nunca uses `Product` para precio |
| Variantes con distinto precio | `Product.diffPrice` | Si es `true`, `AggregateOffer` (lowPrice/highPrice/offerCount); si no, `Offer` simple |
| Moneda | `Company.currency` (default `ARS`) | En JSON-LD va ISO 4217 (`ARS`), nunca `$` |
| Stock | `ProductVariant.stock` | Sin stock = todas las variantes habilitadas con `stock <= 0` |
| SKU | `ProductVariant.sku` | Nullable: omitir si falta |
| Imágenes | `ProductImage.url` | Si no empieza con `http` → `/products/<url>` (regla de `src/components/product/product-image/ProductImage.tsx`). Absolutizar con `metadataBase` |
| Categoría | `Category.name` / `description` | `Category.isEnabled` es `false` por defecto |

Modelo completo: `prisma/schema.prisma`.

## Reglas duras

1. **Nada deshabilitado se indexa.** Productos `isEnabled: false` y variantes `isEnabled: false`
   fuera de sitemap, metadata y schema. Toda lectura pública filtra `isEnabled: true`.
2. **Hueco conocido en producto:** `getProductBySlug` (`src/actions/product/get-product-by-slug.ts`)
   filtra variantes pero **no** `Product.isEnabled`, y `product/[slug]/page.tsx` no lo chequea.
   Un producto desactivado sigue devolviendo 200. Si tocás SEO de producto, cerralo:
   `if (!product?.isEnabled) notFound()` en la página y en `generateMetadata`.
3. **Canonical de producto = `/product/<slug>` sin query params.** La variante se elige por query
   y no se indexa por separado. Ya está implementado (comentario en `generateMetadata`): no romperlo.
4. **`/search` va `robots: { index: false, follow: true }`**, no `Disallow` en robots.txt.
   Bloquear por robots.txt impide que Google lea el `noindex`.
5. **Sitemap:** home, categorías `isEnabled` con al menos un producto habilitado, productos `isEnabled`
   con al menos una variante `isEnabled`. Excluir admin, cart, checkout, orders, profile, search,
   api y mercadopago. `revalidate` propio si el sitio crece.
6. **`revalidate = 604800`** en producto y categoría: si cambiás metadata o JSON-LD, acordate de
   `revalidatePath` en las server actions de admin o el cambio tarda 7 días.
7. **`reactStrictMode: false` es intencional** (galería Swiper). No lo toques "para mejorar CWV".
8. **Indexación por entorno:** `src/config/site.ts` expone `SITE_URL` y `SITE_INDEXABLE`.
   Staging/local/preview van `noindex` por meta y `X-Robots-Tag`; producción indexa.
   `SITE_INDEXABLE` sale de `VERCEL_ENV` > `NEXT_PUBLIC_SITE_ENV` > hostname de
   `NEXT_PUBLIC_BASE_URL`. `robots.ts` y `sitemap.ts` tienen que respetarlo: un sitemap
   en staging es una fuga de URLs. Usá `SITE_URL`, no `NEXT_PUBLIC_BASE_URL`, para
   armar absolutas.

## JSON-LD de producto (base para copiar)

```ts
const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://iospro.com.ar'
const variant = product.variants[0] // orden asc, solo habilitadas
const price = variant.price * (1 - (variant.discountPercent ?? 0) / 100)
const image = product.ProductImage.map(({ url }) =>
  url.startsWith('http') ? url : `${baseUrl}/products/${url}`
)

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: product.title,
  description: product.description,
  image,
  sku: variant.sku ?? undefined,
  brand: { '@type': 'Brand', name: 'iOS Pro' },
  offers: {
    '@type': 'Offer',
    url: `${baseUrl}/product/${product.slug}`,
    priceCurrency: 'ARS',
    price: price.toFixed(2),
    itemCondition: 'https://schema.org/NewCondition',
    availability: variant.stock > 0
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock',
  },
}
```

Se renderiza con `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />`.
Agregá `BreadcrumbList` en producto y categoría usando la jerarquía de `categoria/[...slug]`.

## Checklist de e-commerce que aplica a este repo

- Categorías finas: `Category.description` vacía genera páginas sin contenido propio.
- Descripciones duplicadas entre productos (vienen del admin) → contenido único.
- Navegación facetada: los filtros de `/search` usan `attr_<id>`, `minPrice`, `maxPrice`, `sortBy`.
  Nunca indexar esas combinaciones.
- Producto sin stock: no borrar ni 404; `OutOfStock` + seguir visible.
- Imágenes: alt descriptivo con el nombre del producto, no `alt=""`.

## Verificación

1. `npx tsc --noEmit --pretty false --skipLibCheck`.
2. `npm run build` (corre migraciones + `next build`).
3. En el navegador: `document.querySelectorAll('script[type="application/ld+json"]')` sobre la URL
   real. `webfetch`/`curl` no ven JSON-LD, no los uses para validar schema.
4. Rich Results Test para `Product` y `BreadcrumbList`.
