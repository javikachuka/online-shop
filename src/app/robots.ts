import type { MetadataRoute } from "next";

import { SITE_INDEXABLE, SITE_URL } from "@/config/site";

// Rutas privadas o sin valor de búsqueda. Se bloquea la ruta entera (`/orders`
// cubre `/orders/[id]`, etc.). `/search` NO va acá a propósito: se resuelve con
// `noindex` porque un `Disallow` impide que Google lea esa metaetiqueta.
const PRIVATE_PATHS = [
  "/admin",
  "/api",
  "/auth",
  "/cart",
  "/checkout",
  "/empty",
  "/mercadopago",
  "/orders",
  "/profile",
];

export default function robots(): MetadataRoute.Robots {
  // Staging y previews no se rastrean: el entorno ya manda `noindex` por
  // header, esto lo refuerza para cualquier crawler que lo ignore.
  // En `next dev` sí se publican las reglas reales para poder verificarlas.
  if (!SITE_INDEXABLE && process.env.NODE_ENV !== "development") {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: PRIVATE_PATHS,
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
