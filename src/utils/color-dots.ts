// Mapeo simple de nombres de color comunes a un puntito para los chips.
// Se usa tanto en las cards del catálogo como en el selector de la PDP.
const COLOR_DOTS: Record<string, string> = {
    negro: '#111827',
    blanco: '#ffffff',
    gris: '#6b7280',
    rojo: '#dc2626',
    azul: '#2563eb',
    'azul claro': '#60a5fa',
    verde: '#16a34a',
    amarillo: '#eab308',
    naranja: '#f97316',
    rosa: '#ec4899',
    violeta: '#7c3aed',
    dorado: '#d4af37',
}

export const isColorAttributeName = (name: string) => /color|colour|tono/i.test(name)

export const getColorDot = (value: string) => {
    const key = value.trim().toLowerCase()
    return COLOR_DOTS[key] || COLOR_DOTS[key.split(' ')[0]] || '#d1d5db'
}
