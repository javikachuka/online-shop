/**
 * Genera un slug URL-safe: sin acentos, en minúsculas y con espacios/símbolos
 * normalizados a guiones. Se usa en el formulario (preview del slug) y en la
 * server action del producto, que es la fuente de verdad.
 */
export const generateSlug = (value: string) => {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // quita diacríticos
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-") // espacios medios por -
    .replace(/[^a-z0-9-]/g, "") // solo letras, números y guiones
    .replace(/-+/g, "-") // colapsa guiones repetidos
    .replace(/^-+|-+$/g, ""); // sin guiones al inicio/fin
};
