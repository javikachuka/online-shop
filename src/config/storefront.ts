export const storefront = {
  home: {
    search: {
      // La home ya no muestra buscador propio porque el header tiene uno.
      enabled: false,
      placeholder: "Buscá por producto, modelo o marca...",
    },
    shopByAttribute: {
      // Nombres de atributo candidatos (case-insensitive). Se usa el primero que exista.
      // Poné null para ocultar el bloque.
      attributeNames: ["Modelo", "Compatibilidad"] as string[] | null,
      title: null as string | null, // null = "Comprá por {nombre del atributo}"
      limit: 5,
      // "best_sellers": prioriza valores con más unidades vendidas (órdenes pagas, no canceladas/expiradas).
      // "catalog": ordena por cantidad de productos disponibles. Si no hay ventas, se usa catálogo como fallback.
      sortBy: "best_sellers" as "best_sellers" | "catalog",
    },
    categories: {
      enabled: true,
      title: "Categorías",
      limit: 4,
    },
    newArrivals: {
      title: "Novedades",
    },
  },
  product: {
    relatedProducts: {
      enabled: true,
      limit: 8, // 2 filas x 4 columnas en desktop
      title: "También te puede interesar" as string | null, // null = ocultar el título
    },
  },
};
