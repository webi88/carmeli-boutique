# AGENTS.md — Carmeli Boutique

E-commerce Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4 + Zustand. Catálogo desde Google Sheets, pagos con Mercado Pago, envíos con Skydropx y correos con Resend. **Deploy: Vercel.** UI y comentarios en español (MX). `params`/`searchParams` son Promises (Next 16).

**Lee `MEMORIA.md` primero** — estado real, decisiones y pendientes. El working tree puede estar sucio: no asumas que lo que ves está commiteado. Para la infraestructura compartida con Zoa, lee `../Zoa-boutique/MEMORIA.md`.

## Commands

- `npm run dev` / `npm run build` / `npm start`
- `npm run lint` → ESLint sin argumentos
- `npx tsc --noEmit` → typecheck
- No hay tests automatizados. Verifica con `npx tsc --noEmit` + `npm run lint` + `npm run build`.
- **No commitees** `.env.local` ni `npm-cache/`.

## Data / env

`.env*` está gitignored, con excepción de `.env.example` (plantilla sin valores reales, habilitada con `!.env.example` en el working tree). En Vercel, configura las variables en Settings → Environment Variables. Los `NEXT_PUBLIC_*` se inlinean: **redeploy después de cambiarlos**.

### Requeridas (HEAD y working tree)

- `GOOGLE_SHEET_ID` — **obligatoria**. En HEAD hay un fallback hardcodeado en `lib/googleSheets.ts` y `app/api/reviews/route.ts`; el working tree los migra a `getSpreadsheetId()`. No reintroduzcas el fallback ni imprimas/commitees el ID.
- `GOOGLE_SHEET_NAME` — default `Oficial`.
- `APPS_SCRIPT_URL` — Apps Script del Sheet compartido; stock, ventas, cupones legacy y reseñas.
- `MERCADOPAGO_ACCESS_TOKEN` — backend.
- `NEXT_PUBLIC_MP_PUBLIC_KEY` **y** `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY` — el working tree resuelve ambas a una sola Public Key válida (`APP_USR-…`/`TEST-…`). Rechaza Application IDs (UUID) y vacíos. Mantén ambas con el mismo valor y redeploya.
- `SKYDROPX_API_KEY` / `SKYDROPX_API_SECRET` / `SKYDROPX_PICKUP_*` (`NAME`, `STREET`, `NUMBER`, `APARTMENT`, `COLONIA`, `CITY`, `STATE`, `ZIP`, `PHONE`, `TIME_FROM`, `TIME_TO`).
- `RESEND_API_KEY`; `RESEND_FROM_EMAIL` (working tree; si falta, el código fija `Carmeli <hola@carmeli.mx>`). El remitente debe pertenecer a un dominio verificado en Resend.
- `NEXT_PUBLIC_BASE_URL` — metadata; fallback `https://carmeli.mx`.
- `NEXT_PUBLIC_SITE_URL` — URLs absolutas de webhooks/correos; fallback `https://carmeli.mx`.

### Solo development

- `PROMO_PREVIEW=<amor|madres|buenfin|blackfriday|navidad>` — fuerza una campaña fuera de fecha.
- `PROMO_NOW=<ISO 8601>` — simula el reloj de `America/Mexico_City`.

En production ambas se ignoran. Reinicia `npm run dev` tras cambiarlas.

### Añadidas por el working tree (verifica antes de deploy)

- `INTERNAL_API_SECRET` — header `x-internal-secret` para `/api/vendido`, `/api/debug-sheet`, `/api/debug-skydropx`.
- `INTERNAL_WEBHOOK_SECRET` — header `x-internal-secret` para `/api/webhooks/payment-success`.
- `MERCADOPAGO_WEBHOOK_SECRET` — verificación del webhook MP (si el código final la exige).
- `DEBUG_SHEET_SECRET` / `DEBUG_SKYDROPX_SECRET` — auth de diagnósticos (`x-debug-secret` o `?secret=`).
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (o `KV_REST_API_URL` / `KV_REST_API_TOKEN`) — lock de idempotencia en el webhook, si el código final lo usa.

Sin estas variables, el working tree puede fallar cerrado (404/401/503) en producción. Es intencional; no las omitas.

## Arquitectura y flujos

- **Catálogo:** `lib/googleSheets.ts`, pestaña `Oficial`, CSV público, ISR 60 s. `NUM` (col. A) es el ID; `SKU` es display. No hardcodees columnas nuevas sin actualizar el mapping.
- **Escrituras:** `deductStock`/`logSale` vía `APPS_SCRIPT_URL`. El working tree añade `orderId` y `brand` (`CARMELI`) para deduplicar y separar marcas. **La hoja/script son compartidos con Zoa**: no cambies el contrato sin coordinarlo.
- **Payment Brick:** `components/MercadoPagoWrapper` (drawer) y `app/checkout/page.tsx` → `POST /api/process-payment`. En aprobación: stock, venta, Skydropx síncrono y correo en `waitUntil`.
- **Checkout Pro:** existía en HEAD (`app/api/checkout` + webhook MP); el working tree lo elimina. Confirma el flujo final antes de tocar `back_urls` o el webhook.
- **Webhook MP:** `app/api/webhooks/mercadopago/route.ts`. No dupliques stock si el working tree ya incorpora idempotencia; revisa `orderId` y el lock.
- **Correo interno:** `app/api/webhooks/payment-success/route.ts`. En producción debe exigir `INTERNAL_WEBHOOK_SECRET`.
- **Ventas físicas:** `POST /api/vendido`, solo con `INTERNAL_API_SECRET`.
- **Dead code:** `components/MercadoPagoBrick.tsx` y `app/api/shipping-rates/route.ts` no tienen consumidores claros; no copies sus patrones.

## Promociones y cupones

- Fuente única: `lib/promotions.ts` (**server-only**; no importar desde `"use client"`).
- 5 campañas (`amor`, `madres`, `buenfin`, `blackfriday`, `navidad`), 15% OFF, ventanas inclusivas en `America/Mexico_City`; `navidad` cruza el año. `blackfriday` (`BLACKFRIDAY15`) dura 1 día con ventana **calculada** por año vía `getWindow` (viernes tras el 4.º jueves de noviembre); no la hardcodees en "MM-DD". No acumulables; excluyen piezas con `discount` propio.
- Home: `getActivePromo()` en `app/page.tsx`; `PromoBanner` solo se renderiza dentro de ventana.
- `PROMO_PREVIEW`/`PROMO_NOW` solo en development.
- Códigos de campaña se resuelven localmente en `validate-coupon`; **los cupones legacy siguen en Apps Script**.
- `couponScope` (`"all"` | `"eligible"`) vive en `store/cartStore.ts`; las campañas usan `"eligible"`. No lo hardcodees en componentes.
- Backend de cupones: **pendiente/en curso** (ver `MEMORIA.md`). No lo describas como terminado hasta que esté commiteado y verificado.
- Imágenes: `public/promos/{slug}.webp`; placeholders hasta que la clienta entregue arte final. Ajusta `image.positionMobile`/`positionDesktop` en `lib/promotions.ts`.

## UI / diseño

- Identidad Carmeli: **Marcellus** (display) + **Inter** (texto), paleta crema/carbón/dorado; tokens en `app/globals.css`. No importes la paleta ni las reglas de Zoa.
- Reutiliza los componentes existentes; `PromoBanner` es full-bleed (`aspect-[4/5]` móvil, `21/9` desktop), con overlay oscuro y foco dorado.
- Accesibilidad: `PromoCode` anuncia el copiado con `role="status"`/`aria-live`; mantén foco visible y contraste.
- No añadas dependencias ni cambies `package.json` para una tarea de diseño.

## Deploy (Vercel)

- Target: Vercel. No hay `vercel.json`; configuración por panel.
- `maxDuration = 60` es Vercel-only. El envío Skydropx se hace síncrono en `process-payment` porque `waitUntil` de Hobby no alcanza; el correo sí va en `waitUntil`.
- Tras cambiar `NEXT_PUBLIC_*`, **redeploy**.
- Verifica `/api/health` si existe tras el working tree; si no, usa una ruta pública (`/`, `/tienda`) y los logs del deployment.

## Traps

- **Sheet hardcodeado:** en HEAD `lib/googleSheets.ts` y `app/api/reviews/route.ts` tienen un fallback con ID; el working tree los migra a `getSpreadsheetId()`. No lo reintroduzcas: `GOOGLE_SHEET_ID` debe fallar explícitamente si falta.
- **MP Public Key:** en HEAD hay dos nombres y solo uno se inyectaba; un Application ID (UUID) rompe el Brick en silencio. Usa una Public Key real y redeploya.
- **Lint:** al inicio de la revisión 2026-11-05: **17 errores, 10 warnings** (`react-hooks/static-components` en `TiendaClient`, `set-state-in-effect` en `WhatsAppButton`, `no-explicit-any` en `skydropx`, entre otros). El build **no es concluyente**; no lo presentes como verde.
- **Endpoints debug:** en HEAD `/api/debug-sheet` estaba abierto y `/api/debug-skydropx` usaba un secreto hardcodeado en el código. El working tree añade auth; configura los secretos y verifica 404/401 en producción.
- **Reseñas públicas:** `POST /api/reviews` publica con `approved: "true"` sin verificar compra; si se mantiene, añade moderación/verificación antes de exponerlo.
- **`npm-cache/`:** no está en `.gitignore`; no lo commitees. Añádelo o bórralo del staging.
- **`.env.local`:** gitignored; nunca lo commitees ni pegues su contenido en docs.
- **Inventario compartido:** un cambio de stock en Carmeli afecta a Zoa. Usa `orderId` de prueba y confirma el entorno.
- **Sitemap/enlaces:** el working tree cambia `/colecciones/*` por `/tienda?coleccion=…`; verifica slugs reales (espacios/acentos) antes de publicar.
