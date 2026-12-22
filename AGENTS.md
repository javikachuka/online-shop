# AGENTS.md — online-shop (iOS Pro)

Next.js 15 App Router e-commerce (React 18, Prisma 5 / Postgres, NextAuth v5 beta, Tailwind, Zustand). Paquete único, sin monorepo, sin suite de tests. Código, comentarios y UI en español.

## Arranque / setup
- Copiar `.env.template` → `.env` y `npm install`.
- Base de datos: `podman-compose up` (es **Podman**, no Docker, aunque exista `docker-compose.yml`). Postgres expone el host `localhost:6543` → 5432 en el contenedor; datos persistentes en `./postgres` (gitignoreado).
- **`.env.template` NO define `DATABASE_URL`**, pero `prisma/schema.prisma` y `src/lib/prisma.ts` la exigen. Agregarla a mano en `.env`: `DATABASE_URL=postgresql://<DB_USER>:<DB_PASSWORD>@localhost:6543/<DB_NAME>`.
- Orden: migrar `npx prisma migrate dev` → seed `npm run seed` → `npm run dev`. El seed corre con `ts-node src/seed/seedNew.ts` y su propio `src/seed/tsconfig.json` (`module: commonjs`).

## Comandos exactos
- `npm run dev` · `npm run build` · `npm start` · `npm run lint` (= `next lint`).
- `npm run og:generate` regenera `public/imgs/og-default.png` (1200x630, fondo blanco) desde `scripts/generate-og-image.mjs`; el texto se edita en `BRAND`/`TAGLINE` de ese script y el PNG se commitea.
- `npm run build` = `npm run prisma:deploy` (`npx prisma migrate deploy && prisma generate`) + `next build`; `build:staging` además ejecuta seed.
- No hay script de test ni de typecheck. Verificar tipos con `npx tsc --noEmit --pretty false --skipLibCheck`.

## Arquitectura / convenciones no obvias
- `@/*` → `./src/*`. Las server actions se reexportan en el barrel `src/actions/index.ts`; la UI importa desde `@/actions`, no de archivos sueltos.
- Cliente Prisma singleton en `src/lib/prisma.ts` (global en no-producción; log de queries en development).
- Auth: NextAuth v5 beta, configuración en `src/auth.config.ts` (Credentials + Google), `basePath: /api/auth`, `pages.signIn: /auth/login`.
- `reactStrictMode: false` en `next.config.mjs` es **intencional** (la galería Swiper thumbs se rompe con el doble montaje de Strict Mode en dev) — no "corregirlo".
- `next.config.mjs`: único hostname remoto de imágenes permitido es `res.cloudinary.com`; serverActions con `bodySizeLimit: '10mb'` (subida de fotos de producto) y `allowedOrigins` con devtunnels/ngrok.
- `src/middleware.ts` rechaza requests con headers `x-middleware-subrequest` o `next-resume` — no eliminar.
- Indexación por entorno: `src/config/site.ts` es la única fuente (`SITE_URL`, `SITE_INDEXABLE`). Staging, local y previews van `noindex` (meta + `X-Robots-Tag`); producción indexa. Precedencia: `VERCEL_ENV` > `NEXT_PUBLIC_SITE_ENV` > hostname de `NEXT_PUBLIC_BASE_URL` (solo `iospro.com.ar`/`www.iospro.com.ar`). Los `NEXT_PUBLIC_*` se incrustan en build: cambiar de entorno exige rebuild. `robots.ts` y `sitemap.ts` deben usar `SITE_INDEXABLE`.
- `.github/*` está en `.gitignore`; se versionan `workflows/`, `ISSUE_TEMPLATE/` y `pull_request_template.md`. Las instrucciones locales (p. ej. `copilot-instructions.md`) no se versionan. El cron `.github/workflows/cron-clean-sessions.yml` llama `CRON_URL` cada 10 min con `Authorization: Bearer <CRON_SECRET>` y header de bypass de Vercel.

## Reglas de dominio (fáciles de romper)
- Borrado lógico mediante `isEnabled` en `Product` y `ProductVariant`.
  - Toda lectura pública debe filtrar `isEnabled: true` (productos/variantes, categorías, métodos de pago, búsqueda, menú). No quitar esos `where`.
  - El admin ve variantes desactivadas con `getProductBySlug(slug, { includeDisabledVariants: true })`.
  - Listado admin de productos ordena activos primero: `orderBy: [{ isEnabled: 'desc' }, ...]`.
- Borrado de variantes (`src/actions/product/save-update-product.ts`): una variante persistida que falta en el payload se **desactiva** (`isEnabled: false`) si tiene cualquier relación (`orderItem` / `stockMovement` / `stockReservation`, count > 0); si no tiene ninguna, se **borra físicamente**. En el formulario, los borrados se marcan `pendingRemoval` (fila visible, "Guardar para aplicar" / "Deshacer") y se omiten del payload hasta guardar.
- Errores de stock: mensaje descriptivo en ambos pagos (offline y Mercado Pago): `Stock insuficiente para <título>. Disponible: X, Solicitado: Y`. `placeOrder` solo propaga desde su `catch` mensajes conocidos (prefijo `Stock insuficiente para`, cantidades, empresa no configurada); el resto cae al mensaje genérico.
- Notificaciones internas de venta: los destinatarios se administran en Admin > Notificaciones de venta (`SalesNotificationEmail`); si no hay emails guardados se usa `SALES_NOTIFICATION_EMAILS` como fallback (lista separada por comas), y si tampoco hay no se envía nada. El mail de "venta confirmada" se reclama con `Order.sellerPaidNotifiedAt` para no duplicarlo entre frontend/webhook; no eliminar ese guard.
- Datos bancarios de `Company` para transferencias: CBU y CVU son **excluyentes** (prevalece CVU si ambos estuvieran cargados) y solo se muestran los campos con valor en `/orders/[id]` y en el email de instrucciones; usar `getTransferDetailRows` / `normalizeCbuCvu` (`src/utils/company-transfer.ts`) para no duplicar la regla.
- Archivos SQL de migración deben ser UTF-8 **sin BOM**: con BOM Prisma falla con `P3006` al aplicar la shadow DB.

## Skills (agentes)
- Ubicación: `.agents/skills/<id>/SKILL.md` (lo leen OpenCode, Claude Code y GitHub Copilot). Versionadas en git.
- `AGENTS.md` = reglas cortas siempre presentes; una skill = procedimiento largo que se carga bajo demanda. No duplicar contenido entre ambos.
- SEO: `seo-audit` (tercera parte, `coreyhaines31/marketingskills`) da el framework general; `seo-tienda` lo aterriza a este repo (rutas, precios ARS, isEnabled, JSON-LD). Cargar las dos juntas.
- Para descargar más: `npx skills add <owner/repo> --skill <nombre> -a opencode --copy` (usar `--copy` en Windows: los symlinks piden Modo Desarrollador). Revisar el `SKILL.md` antes de instalar.

## Flujo de trabajo (issues)
- Todo hallazgo o tarea vive como issue en GitHub (`javikachuka/online-shop`). Nada de pendientes solo en el chat ni TODOs sueltos en el código.
- Labels: área (`seo`, `bug`, `tech-debt`, `ux`) + prioridad (`p1`, `p2`, `p3`). Milestone por objetivo (ej. `SEO base`).
- Toda tarjeta lleva evidencia (`archivo:línea`, URL, error) y criterios de aceptación tildables. Sin evidencia no se abre.
- Rama por tarjeta: `tipo/<issue>-slug` (ej. `fix/12-producto-desactivado`).
- **Todo PR debe linkear la tarjeta correspondiente**: el cuerpo del PR lleva `Closes #N` con el número de la issue (ej. `Closes #12`) para que GitHub la cierre automáticamente al mergear. Crear/verificar la tarjeta antes de abrir el PR; un PR sin `Closes #N` no está listo para revisión. La plantilla `.github/pull_request_template.md` trae el placeholder `Closes #`: completarlo, nunca dejarlo vacío.
- Una tarjeta se pasa a Done solo con los criterios tildados y la verificación anotada en el issue (qué se probó y cómo).
- `gh` está instalado: `gh issue create|list|view`, `gh issue comment`, `gh project`. Usarlo en vez de inventar un backlog paralelo.
- Tablero: https://github.com/users/javikachuka/projects/1 (view `Tablero`, columnas `Todo` / `In Progress` / `Done`). Milestone vigente: `SEO base` (#1).

## Ramas y releases
- `develop` es la rama de integración: **toda rama sale de `develop`** y vuelve por PR a `develop`. Nunca commit directo a `develop` ni a `main`.
- `main` es producción: solo recibe merges desde `develop`, cuando la tarjeta está verificada (criterios tildados + prueba anotada en el issue). No se commitea a mano.
- Nombres: `tipo/<issue>-slug` → `fix/12-producto-desactivado`, `feat/15-sitemap`, `chore/20-labels`.
- Hotfix en producción: rama desde `main`, PR a `main`, deploy, y **después** merge de vuelta a `develop` (o cherry-pick) para no reintroducir el bug.
- Al mergear: borrar la rama y tagear el release en `main` (`vX.Y.Z`) para saber qué está en producción.
- Verificación: no hay suite de tests, así que la prueba manual se documenta como comentario en el issue (qué se probó, en qué entorno, resultado) antes de mover `develop` → `main`.
