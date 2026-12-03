import { cache } from "react";
import { getProductBySlug } from "@/actions";

// Deduplica las consultas de `generateMetadata`, el layout y la page dentro del
// mismo request. Todos piden el mismo producto público.
export const getPublicProductBySlug = cache((slug: string) =>
  getProductBySlug(slug)
);
