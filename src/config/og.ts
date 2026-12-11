// Imagen Open Graph por defecto (1200x630). Se usa en home, categorías y en
// cualquier página sin imagen propia, para que los previews al compartir
// (WhatsApp, Instagram, Google) nunca salgan sin imagen.
//
// Es un PNG generado con `npm run og:generate` (scripts/generate-og-image.mjs).
// Para cambiar el texto, editá BRAND/TAGLINE en ese script y volvé a correrlo.
export const DEFAULT_OG_IMAGE = {
    url: '/imgs/og-default.png',
    width: 1200,
    height: 630,
    alt: 'iOS Pro — Tienda oficial',
} as const;
