import { NextResponse, type NextRequest } from "next/server";
import { SITE_INDEXABLE } from "@/config/site";

// Rutas privadas/funcionales: no deben indexarse aunque estén en producción.
// Se mantiene alineado con PRIVATE_PATHS de src/app/robots.ts.
const PRIVATE_PREFIXES = [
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

const isPrivatePath = (pathname: string) =>
  PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

export async function middleware(req: NextRequest) {
  // Defense-in-depth: block external requests carrying internal Next.js headers.
  const hasMiddlewareSubrequestHeader = req.headers.has("x-middleware-subrequest");
  const hasNextResumeHeader = req.headers.has("next-resume");

  if (hasMiddlewareSubrequestHeader || hasNextResumeHeader) {
    return NextResponse.json({ error: "Invalid request headers" }, { status: 400 });
  }

  const response = NextResponse.next();

  // En entornos que no son producción (staging, local, previews) bloqueamos la
  // indexación también por header: cubre páginas sin metadata y respuestas no HTML.
  if (!SITE_INDEXABLE) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // En producción, las rutas privadas/funcionales igual deben ir noindex.
  if (isPrivatePath(req.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};