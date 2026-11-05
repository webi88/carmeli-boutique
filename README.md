# Carmeli Boutique

E-commerce de moda femenina mexicana (`carmeli.mx`): catálogo editorial, carrito, checkout con Mercado Pago, envíos con Skydropx y correos con Resend. El catálogo se administra desde Google Sheets.

- **Producción:** [carmeli.mx](https://carmeli.mx)
- **Deploy:** **Vercel**
- **Marca hermana:** Zoa Boutique (`zoa.mx`, Railway). Carmeli y Zoa son marcas/tiendas separadas, pero **comparten inventario** (mismo Google Sheet y Apps Script).
- **Continuidad:** [`MEMORIA.md`](./MEMORIA.md) y [`AGENTS.md`](./AGENTS.md).

## Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js `16.1.6` (App Router), React `19.2.3`, TypeScript |
| Estilos | Tailwind CSS `^4` + `@tailwindcss/postcss`; tokens en `app/globals.css` |
| Estado | Zustand `^5` (`persist` del carrito) |
| Animación | Framer Motion |
| Pagos | Mercado Pago: Payment Brick + SDK server-side |
| Envíos | Skydropx Pro |
| Correos | Resend |
| UI | `lucide-react` + componentes propios |

No hay framework de tests. Verificación: `npx tsc --noEmit` + `npm run lint` + `npm run build`.

## Requisitos

- Node.js 20+ (desarrollo con Node 22)
- npm
- Acceso al Google Sheet compartido con Zoa (pestaña `Oficial`) y al Apps Script
- Credenciales de Mercado Pago, Skydropx y Resend para probar pagos/envíos/correos

## Setup local

```bash
npm install
cp .env.example .env.local   # plantilla sin valores reales; complétala localmente
npm run dev
```

Abre `http://localhost:3000`.

> `.env*` está gitignored. **Nunca** commitees `.env.local`, `npm-cache/`, tokens, IDs de Sheet ni secretos.

### Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `GOOGLE_SHEET_ID` | Sí | ID del Sheet compartido; no usar fallbacks hardcodeados |
| `GOOGLE_SHEET_NAME` | No (`Oficial`) | Pestaña del catálogo |
| `APPS_SCRIPT_URL` | Sí para escrituras | Stock, ventas, cupones legacy y reseñas |
| `MERCADOPAGO_ACCESS_TOKEN` | Sí | Cobros server-side |
| `NEXT_PUBLIC_MP_PUBLIC_KEY` | Sí | Public Key del Brick (`APP_USR-…`/`TEST-…`) |
| `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY` | Sí | Mismo valor; el working tree resuelve ambos nombres |
| `NEXT_PUBLIC_BASE_URL` / `NEXT_PUBLIC_SITE_URL` | Recomendada | Metadata/URLs; fallback `https://carmeli.mx` |
| `SKYDROPX_API_KEY` / `SKYDROPX_API_SECRET` | Sí para envíos | OAuth2 de Skydropx |
| `SKYDROPX_PICKUP_*` | Según operación | Dirección/ventana de recolección |
| `RESEND_API_KEY` | Sí para correos | Recibos/avisos |
| `RESEND_FROM_EMAIL` | Recomendada | Remitente verificado; si falta, el código usa `Carmeli <hola@carmeli.mx>` |
| `PROMO_PREVIEW` | Solo dev | Fuerza una campaña (`amor`/`madres`/`buenfin`/`navidad`) |
| `PROMO_NOW` | Solo dev | Simula el reloj (`ISO 8601`) en `America/Mexico_City` |

`PROMO_PREVIEW` y `PROMO_NOW` se ignoran en producción.

> **En curso (working tree, sin commit):** `INTERNAL_API_SECRET`, `INTERNAL_WEBHOOK_SECRET`, `MERCADOPAGO_WEBHOOK_SECRET`, `DEBUG_SHEET_SECRET`, `DEBUG_SKYDROPX_SECRET` y las variables de Upstash/KV para idempotencia (si el código final las usa). Confirma el estado en `AGENTS.md`/`MEMORIA.md` antes de desplegar.

### Mercado Pago

- Usa una **Public Key real**, no un Application ID (UUID).
- El HEAD leía dos nombres distintos en `checkout` vs `MercadoPagoWrapper`/`Brick`; el working tree unifica la resolución en `lib/mercadopagoPublicKey.ts`/`next.config.ts`.
- Los `NEXT_PUBLIC_*` se inlinean en build: **redeploy** después de cambiarlos.

## Scripts

| Comando | Efecto |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm start` | Sirve el build |
| `npm run lint` | ESLint sin argumentos |
| `npx tsc --noEmit` | Typecheck |

**Estado de verificación (2026-11-05):** `npm run lint` → **17 errores, 10 warnings** al inicio de la revisión; el **build no es concluyente** y no hay tests. Re-ejecutar sobre el working tree final antes de publicar.

## Estructura

```text
app/                 App Router: home, tienda, PDP, blog, checkout, legales
app/api/             Pagos, webhooks, cupones, reseñas, envíos, debug
components/          UI de dominio + PromoBanner + ui/PromoCode
lib/                 Sheet, Mercado Pago, Skydropx, promociones, pricing, envío, blog
store/               Carrito y checkout (Zustand)
public/              Banners, blog, assets legacy y promos/
```

- **Catálogo:** Google Sheets `Oficial` (A–T), lectura CSV pública con ISR 60 s. `NUM` es el ID; `SKU` es display.
- **Escrituras:** Google Apps Script (`APPS_SCRIPT_URL`), compartido con Zoa. Usa `orderId` + marca (`CARMELI-…`).
- **Pagos:** Payment Brick → `/api/process-payment`; en aprobación descuenta stock, registra venta y crea el envío Skydropx. En Vercel, el envío se hace síncrono antes de responder; el correo sale en `waitUntil`.
- **Webhook MP:** `/api/webhooks/mercadopago`.
- **Correo interno:** `/api/webhooks/payment-success`.
- **Ventas físicas:** `/api/vendido` (requiere secreto interno en el working tree).

## Promociones

La home muestra un banner de campaña **solo dentro de su ventana anual**. La fuente única de verdad es `lib/promotions.ts` (módulo de servidor); `app/page.tsx` llama a `getActivePromo()` y renderiza `components/PromoBanner.tsx` entre los badges de colección y la sección «Lo nuevo». Fuera de temporada no se renderiza nada.

Todas las campañas aplican **15% OFF** y no son acumulables.

| Campaña | Slug | Ventana (America/Mexico_City) | Código |
| --- | --- | --- | --- |
| Día del Amor y la Amistad | `amor` | 10–20 de febrero | `AMOR15` |
| Día de las Madres | `madres` | 5–15 de mayo | `MAMA15` |
| Buen Fin | `buenfin` | 13–17 de noviembre | `BUENFIN15` |
| Navidad y Año Nuevo | `navidad` | 20 de diciembre–1 de enero | `NAVIDAD15` |

- Las fechas de inicio y fin son **inclusivas** y se evalúan en `America/Mexico_City`.
- `navidad` cruza el año (`start` 12-20 > `end` 01-01): sigue activa el 1 de enero.
- La vigencia se revisa con ISR (`revalidate = 60`), por lo que un cambio de campaña puede tardar hasta ~60 s en reflejarse.
- Términos mostrados: «Válido en toda la tienda · No acumulable con otros descuentos ni aplicable a piezas ya rebajadas.»
- Los códigos de campaña se validan localmente en el servidor; los **cupones legacy siguen en Apps Script**.

### Estado del backend

**Backend pendiente/en curso.** En el HEAD `c5bc848` no hay validación de cupones de campaña en carrito/checkout. El working tree implementa `lib/pricing.ts`, `lib/shipping.ts`, validación server-side, consentimiento e idempotencia, pero **no está commiteado ni verificado**. No anuncies los cupones como funcionales hasta cerrar la verificación. Ver `MEMORIA.md` §4/§7.

### Preview local (solo development)

En `.env.local`:

```bash
# Fuerza una campaña aunque esté fuera de fecha (slug: amor | madres | buenfin | navidad)
PROMO_PREVIEW=madres

# Simula el reloj (cualquier ISO válido)
PROMO_NOW=2026-05-10T12:00:00-06:00
```

Reinicia `npm run dev` después de cambiar estas variables. En producción (`NODE_ENV=production`) ambas se ignoran. Quita el override al terminar el QA.

### Imágenes de campaña

Las rutas finales son `public/promos/amor.webp`, `madres.webp`, `buenfin.webp` y `navidad.webp`. Hoy contienen **placeholders 1920×1080 (16:9, ~123 KB)** derivados de `public/bannercarmeli.png`; las cuatro campañas comparten la misma imagen provisional.

Cuando la clienta entregue las fotos:

1. Sustituye cada archivo conservando el nombre (`/promos/{slug}.webp`).
2. Entrega idealmente arte **21:9 para desktop** y **4:5 para móvil** (o una imagen con suficiente aire alrededor del sujeto).
3. Ajusta el punto focal por campaña en `lib/promotions.ts`:
   - `image.positionMobile` → `object-position` en móvil.
   - `image.positionDesktop` → `object-position` desde 768 px.
   - Valor provisional actual: `"60% 50%"`.

El banner es full-bleed y usa `object-cover`, así que recorta la imagen al aspecto de la sección; el punto focal evita cortar la cara o el producto principal.

## Deploy en Vercel

1. Conecta el repo `webi88/carmeli-boutique` (rama `main`).
2. Configura las variables en Vercel → Settings → Environment Variables.
3. Redeploya después de cambiar `NEXT_PUBLIC_*`.
4. Verifica `/`, `/tienda`, un pago de prueba, el Brick y los webhooks.
5. `maxDuration = 60` es Vercel-only; el envío Skydropx se crea antes de responder porque `waitUntil` de Hobby no alcanza.

## Seguridad y deuda conocida

- No commitear `.env.local` ni `npm-cache/` (este último no está en `.gitignore`).
- En HEAD `lib/googleSheets.ts` y `app/api/reviews/route.ts` tienen un fallback hardcodeado del Sheet; el working tree los migra a `getSpreadsheetId()`. Verificar el commit final y exigir `GOOGLE_SHEET_ID`.
- Endpoints debug: el HEAD los tenía abiertos/con secreto hardcodeado; el working tree añade auth. Configura los secretos y verifica 404/401 en producción.
- Resend: confirmar el dominio verificado y el remitente exacto; no asumir que el fallback es válido.
- El inventario es compartido con Zoa: probar stock con `orderId` de prueba y confirmar el entorno.

## Documentación

- [`MEMORIA.md`](./MEMORIA.md) — estado, ADRs, pendientes P0/P1.
- [`AGENTS.md`](./AGENTS.md) — comandos, envs, deploy, diseño y traps.
- [`../Zoa-boutique/MEMORIA.md`](../Zoa-boutique/MEMORIA.md) — infraestructura compartida y decisión de deploy.
