// Fuente única de verdad para la URL del sitio y para decidir si se puede indexar.
//
// Ojo: los NEXT_PUBLIC_* se incrustan en el build (ver Dockerfile), así que cambiar
// de entorno exige rebuild, igual que NEXT_PUBLIC_BASE_URL.

const PRODUCTION_HOSTS = ["iospro.com.ar", "www.iospro.com.ar"];

const rawBaseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://iospro.com.ar";

// Sin barra final: se usa para armar canónicas y JSON-LD con plantillas.
export const SITE_URL = rawBaseUrl.replace(/\/+$/, "");

// @id estable de la marca: no se deriva de SITE_URL para que un cambio de
// dominio (p. ej. shop.iospro.com.ar) no parta la entidad en dos.
export const ORGANIZATION_ID = "https://iospro.com.ar/#organization";

function hostnameOf(url: string): string {
    try {
        return new URL(url).hostname.toLowerCase();
    } catch {
        return "";
    }
}

// Precedencia:
// 1. VERCEL_ENV: en Vercel lo define la plataforma y no se puede configurar por error
//    en cada entorno (production / preview / development).
// 2. NEXT_PUBLIC_SITE_ENV: explícito para Docker/Dokploy.
// 3. Hostname del canonical: solo el dominio de producción indexa, así un build de
//    staging sin variables no se indexa por accidente.
function resolveEnvironment(): string {
    const fromVercel = (process.env.VERCEL_ENV || "").trim().toLowerCase();
    if (fromVercel) return fromVercel;

    const explicit = (process.env.NEXT_PUBLIC_SITE_ENV || "").trim().toLowerCase();
    if (explicit) return explicit;

    return PRODUCTION_HOSTS.includes(hostnameOf(SITE_URL)) ? "production" : "development";
}

export const SITE_ENV = resolveEnvironment();

// `next dev` nunca se indexa, aunque el .env local apunte al dominio de producción.
export const SITE_INDEXABLE = SITE_ENV === "production" && process.env.NODE_ENV !== "development";
