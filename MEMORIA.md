# MEMORIA — Carmeli Boutique

> Documento de continuidad para agentes y equipo. Registra estado, decisiones y pendientes entre sesiones.
> **Última actualización:** 2026-11-09 (ADR-C07 y cierre del snapshot de orden por novedades; America/Mexico_City).
> **Rama:** `main`; **HEAD de referencia = `fb9b3f4`** («feat: promociones de temporada y hardening de pagos/stock», 2026-11-05), previo al commit de esta actualización. `origin/main` = `fb9b3f4`.
> **Working tree:** el orden por novedades (`app/page.tsx`, `components/TiendaClient.tsx`, ADR-C07) se commitea junto con esta actualización documental. El código queda **implementado, pero sin verificación funcional con datos reales**; el hash de ese commit aún no se registra aquí. Usar `git status`/`git log` como fuente inmediata.
> **Fuente de verdad:** el código y `README.md` §Promociones; este archivo y `AGENTS.md` son continuidad, no especificación. Para la infraestructura compartida con Zoa, ver `../Zoa-boutique/MEMORIA.md`.

--

## 1. Resumen ejecutivo

- **Qué es:** Carmeli Boutique, e-commerce de moda femenina mexicana (`carmeli.mx`). Frontend editorial propio (Marcellus + Inter; crema/carbón/dorado), catálogo desde Google Sheets, pagos con Mercado Pago, envíos con Skydropx y correos con Resend.
- **Repo:** `https://github.com/webi88/carmeli-boutique` (rama `main`).
- **Deploy:** **Vercel** (decisión del usuario). Zoa, la otra marca, va en Railway; no compartir runtime ni configuración de deploy.
- **Relación con Zoa:** marcas y tiendas **separadas**, pero **inventario compartido**: mismo Google Sheet y mismo Google Apps Script. Los pedidos deben etiquetarse por marca (`CARMELI-…` / `ZOA-…`).
- **Estado:** base funcional (home, tienda, PDP, blog, checkout Brick, APIs, admin por correo). Las **promociones de temporada** y el **hardening de pagos/stock** quedaron commiteados en `fb9b3f4` (2026-11-05), pero **la verificación funcional final sigue pendiente**. El **orden por novedades** (ADR-C07) ya está implementado y se commitea junto con esta actualización documental; su verificación funcional con datos reales sigue pendiente. **Build verde: 27/27 páginas**; no valida el catálogo real porque `.env.local` no tiene `GOOGLE_SHEET_ID` ni `GOOGLE_SHEET_PUBLIC_CSV_URL`.

## 2. Stack y arquitectura

| Capa | Tecnología |
|---|---|
| Framework | Next.js `16.1.6` (App Router) + React `19.2.3` + TypeScript `^5` |
| Estilos | Tailwind CSS `^4` + `@postcss` (`app/globals.css`) |
| Estado | Zustand `^5.0.11` con `persist` (`carmeli-cart`) |
| UI | `lucide-react`, `framer-motion`, componentes propios |
| Pagos | `mercadopago` + `@mercadopago/sdk-react` (Payment Brick; el endpoint de Checkout Pro está eliminado en HEAD) |
| Envíos | Skydropx Pro (`lib/skydropx.ts`) |
| Correos | `resend` (recibo a clienta + aviso interno) |
| Deploy | **Vercel** (`waitUntil` de `@vercel/functions`, `maxDuration = 60`) |

**Scripts:** `dev`, `build`, `start`, `lint` (ESLint sin argumentos). No hay framework de tests; verificar con `npx tsc --noEmit` + `npm run lint` + `npm run build`.

### Estructura

| Ruta | Contenido |
|---|---|
| `app/` | `page.tsx` (home), `tienda/`, `product/[id]/`, `blog/` + `blog/[slug]/`, `checkout/` (`page`, `success`, `failure`, `pending`), legales (`privacidad`, `terminos`, `devoluciones`), `layout.tsx`, `globals.css`, `sitemap.ts`, `admin/ventas/` |
| `app/api/` | `process-payment`, `webhooks/mercadopago`, `webhooks/payment-success`, `validate-coupon`, `reviews`, `vendido`, `shipping-rates`, `debug-sheet`, `debug-skydropx`; `checkout` (Checkout Pro) está eliminado en HEAD |
| `components/` | Navbar, Footer, HeroSection, CartDrawer, TiendaClient, ProductCard, ProductGalleryClient, CTABanner, BlogCard, Marquee, WhatsAppButton, MercadoPago*, ProductSearch, ProductReviews, `PromoBanner`, `ui/PromoCode` |
| `lib/` | `googleSheets.ts` (CMS y escrituras), `mercadopago.ts`, `skydropx.ts`, `blog.ts`, `types.ts`, `promotions.ts`, `pricing.ts`, `shipping.ts`, `mercadopagoPublicKey.ts`, `physicalSale.ts` (los últimos, commiteados en `fb9b3f4`, sin verificación funcional final) |
| `store/` | `cartStore.ts` (carrito, cupón, VIP), `checkoutStore.ts` (quick buy/dirección) |
| `public/` | `bannercarmeli.png`, `blog-*.png`, assets legacy de Next y `promos/{amor,madres,buenfin,blackfriday,navidad}.webp` (placeholders; arte final pendiente) |

### Flujo de datos

1. **Catálogo:** Google Sheets, pestaña `Oficial`, mismas columnas A–T que Zoa; lectura CSV pública con ISR 60 s. `NUM` (col. A) es el ID; `SKU` es display.
2. **Escrituras:** Google Apps Script (`APPS_SCRIPT_URL`) para descontar stock y registrar ventas. La hoja/script son compartidos con Zoa: cada escritura debe llevar `orderId` y marca.
3. **Pagos:** Payment Brick → `POST /api/process-payment`; en aprobación descuenta stock, registra venta y crea envío Skydropx. En Vercel el envío se hace síncrono antes de responder porque `waitUntil` de Hobby no alcanza; el correo sale en `waitUntil`.
4. **Webhook MP:** `POST /api/webhooks/mercadopago` para Checkout Pro/IPN; verifica el pago y ejecuta stock/envío/correo. `fb9b3f4` añade idempotencia y secreto de webhook.
5. **Correos:** Resend en `payment-success` y `reviews`.

## 3. Deploy e infraestructura

- **Vercel** es el target de Carmeli.`maxDuration = 60` es Vercel-only; no copiar el patrón `waitUntil` a Zoa (Railway usa `after()`).
- Variables sensibles viven en Vercel → Settings → Environment Variables; `.env*` está gitignored.
- Los `NEXT_PUBLIC_*` se inlinean en build: **redeploy obligatorio** tras cambiarlos.
- Dominio canónico: `https://carmeli.mx` (fallbacks en metadata y URLs base).
- `npm-cache/` ya está ignorado en `.gitignore` (`/npm-cache`); no debe versionarse.

## 4. Estado actual

### 4.1 HEAD `fb9b3f4` (committed, 2026-11-05)

- Base de e-commerce funcional en Vercel con Mercado Pago, Skydropx y Resend.
- `fb9b3f4` incorpora **promociones de temporada** (`lib/promotions.ts`, `PromoBanner`, `PromoCode`), código de **pricing/shipping autoritativos**, validación de cupones, idempotencia por `orderId` + marca, secretos internos, `middleware.ts`, admin de ventas y `checkout/pending`. **Sin verificación funcional final.**
- El commit anterior (`c5bc848`) cerró el trabajo de Skydropx: cobertura de pickups por carrier, ventana válida, exclusión de carriers sin recolección y exposición de errores.
- Deuda corregida en `fb9b3f4`: el fallback hardcodeado del Sheet se sustituyó por `getSpreadsheetId()` (falla si falta `GOOGLE_SHEET_ID`) y la Public Key de MP se resuelve con un solo valor validado (`lib/mercadopagoPublicKey.ts` + `next.config.ts`). Persisten pendientes de configuración/verificación (ver §7).

### 4.2 Orden por novedades (snapshot 2026-11-09)

**Orden por novedades (implementado; verificación funcional pendiente):**
- `app/page.tsx`: el enlace "Ver todo" de la sección "Lo nuevo" apunta a `/tienda?orden=novedades`.
- `components/TiendaClient.tsx`: lee `orden=novedades` de los searchParams, invierte el arreglo ya filtrado y agrega el toggle "Novedades primero" en el sidebar (desktop y móvil), además del chip "Novedades".
- Sidebar de escritorio: `max-h-[calc(100dvh-7rem)]` + `overflow-y-auto` para que los filtros largos hagan scroll dentro del viewport.
- **Contrato de URL:** `?orden=novedades` activa el orden descendente por posición en el Sheet; sin el parámetro (o con otro valor) se conserva el orden original del catálogo. Convive con los filtros existentes. No hay columna de fecha ni cambios de Sheet/Apps Script/API/tipos/checkout.
- **Estado:** implementado en el working tree y se commitea junto con esta actualización documental. La verificación funcional con el catálogo real sigue pendiente; no presentar como verificado.

**Nota:** los cambios de promociones/backend que antes estaban en el working tree ya están commiteados en `fb9b3f4`; su verificación funcional sigue pendiente. El detalle no se duplica aquí.

> **Regla:** el código commiteado en `fb9b3f4` tampoco cuenta como “hecho” hasta verificarlo; el orden por novedades se commitea con esta actualización, pero sigue sin verificación funcional con datos reales. `README.md` aún describe cupones/checkout como fase Backend y cita `c5bc848` (desactualizado).

### 4.3 Verificación

- **Lint (snapshot 2026-11-09, durante el trabajo en curso):** `npm run lint` → **0 errores, 0 warnings**. La cifra anterior (17 errores/10 warnings) corresponde a una revisión previa y ya no aplica; re-ejecutar al cerrar el cambio.
- **Typecheck (snapshot 2026-11-09):** `npx tsc --noEmit` → sin errores. Es una comprobación estática, no verificación funcional.
- **Build (snapshot 2026-11-09):** `npm run build` ejecutado con éxito por el agente Frontend → **27/27 páginas generadas**. La verificación funcional con catálogo real sigue pendiente: `.env.local` no tiene `GOOGLE_SHEET_ID` ni `GOOGLE_SHEET_PUBLIC_CSV_URL`, así que el build no valida datos reales.
- No hay tests automatizados.

## 5. Promociones de temporada (estado y contrato)

Detalle operativo e imágenes: `README.md` §Promociones. Resumen:

| Campaña | Slug | Ventana anual (America/Mexico_City) | Código |
|---|---|---|---|
| Día del Amor y la Amistad | `amor` | 10–20 de febrero | `AMOR15` |
| Día de las Madres | `madres` | 5–15 de mayo | `MAMA15` |
| Buen Fin | `buenfin` | 13–17 de noviembre | `BUENFIN15` |
| Black Friday | `blackfriday` | 1 día, calculado: viernes tras el 4.º jueves de noviembre (2026-11-27, 2027-11-26, 2028-11-24) | `BLACKFRIDAY15` |
| Navidad y Año Nuevo | `navidad` | 20 de diciembre–1 de enero | `NAVIDAD15` |

- Todas: **15% OFF**, no acumulables, no aplican a piezas con `discount` propio; ventanas inclusivas; `navidad` cruza el año.
- Fuente única: `lib/promotions.ts` (server-only; no importar desde componentes cliente). Evaluación con ISR 60 s.
- Preview solo en development: `PROMO_PREVIEW=<slug>` y `PROMO_NOW=<ISO>`; en production se ignoran.
- **Backend (commit `fb9b3f4`, sin verificación final):** el código de validación de cupones de campaña, pricing y checkout está commiteado, pero no hay pruebas funcionales registradas. No anunciar como funcional hasta cerrar la verificación.

## 6. Decisiones clave (ADR)

| ID | Fecha | Decisión | Motivo / consecuencias |
|---|---|---|---|
| **ADR-C01** | 2026-11-05 | **Marcas separadas con inventario compartido.** Carmeli y Zoa mantienen tiendas, dominios, deploy y comunicación separados, pero comparten el mismo Google Sheet y Apps Script. | Una sola verdad de stock evita sobreventa entre marcas. Obliga a etiquetar pedidos (`CARMELI-…`/`ZOA-…`), separar reportes y no hardcodear IDs. Ver también ADR-15 de Zoa. |
| **ADR-C02** | 2026-11-05 | **Carmeli en Vercel; Zoa en Railway.** No se comparte runtime ni pipeline. | Carmeli puede usar `waitUntil`/`maxDuration` de Vercel; Zoa usa `after()`. Variables y webhooks se configuran por separado. No copiar patrones de deploy entre repos. |
| **ADR-C03** | 2026-11-05 | **Promociones dinámicas por ventana de fechas**, con el mismo contrato que Zoa: `lib/promotions.ts`, 4 campañas, 15%, no acumulables, excluyen rebajadas. | Evita banners hardcodeados y permite programar el año. El banner solo existe dentro de temporada; fuera de ventana no se renderiza. Backend de cupones queda como fase posterior. |
| **ADR-C04** | 2026-11-05 (**en curso**) | **Precio autoritativo en servidor** para todo el checkout: catálogo/stock frescos, recálculo con `lib/pricing.ts`, rechazo 409 si el total del cliente difiere > 1 MXN. | Cierra la manipulación de precios y el drift cliente/servidor. **No cerrado:** el código está commiteado en `fb9b3f4`, pero sin pruebas finales; validar VIP, cupones legacy, envío y redondeo. |
| **ADR-C05** | 2026-11-05 (**en curso**) | **Idempotencia de stock/webhook por `orderId` + marca.** Apps Script debe deduplicar; el webhook usa lock/estado persistido donde esté disponible. | Evita doble descuento por reintentos de MP o doble ejecución Brick/webhook. **No cerrado:** depende de cambios en Apps Script y de la verificación de concurrencia; no asumir que el script actual deduplica. |
| **ADR-C06** | 2026-11-05 (**en curso**) | **Endpoints internos con secreto y “fail closed” en producción.** `INTERNAL_API_SECRET` para debug/vendido, `INTERNAL_WEBHOOK_SECRET` para el correo interno, `DEBUG_*` para diagnósticos y verificación de webhook MP. | Reduce exposición de inventario, ventas y correos. **No cerrado:** `fb9b3f4` añade auth, pero faltan envs en Vercel y pruebas 401/404. |
| **ADR-C07** | 2026-11-09 (**implementado / verificación pendiente**) | **La recencia del catálogo es el orden de filas del Sheet `Oficial`.** El Sheet se captura en orden cronológico y los productos nuevos se agregan al final; "Novedades" invierte ese orden en el frontend. No se agrega columna de fecha ni se ordena por `NUM`, `id`, precio o nombre. | Evita migrar la hoja y mantiene una sola fuente de recencia. Contrato de URL: `/tienda?orden=novedades` (toggle "Novedades primero" en el sidebar; "Ver todo" de "Lo nuevo" enlaza ahí); sin el parámetro se conserva el orden del Sheet. Alcance **solo frontend**: sin cambios de Sheet/Apps Script/API/tipos/checkout. **Limitación aceptada:** la agrupación por nombre mantiene el grupo en la posición de su primera aparición, así que una nueva variante de color de un producto existente no reordena el grupo; es el mismo comportamiento actual del carrusel "Lo nuevo". **Estado:** implementado y commiteado junto con esta actualización documental; verificación funcional con datos reales pendiente. |
| **ADR-C08** | 2026-11-20 (**implementado y commiteado / verificación pendiente**) | **Campaña Black Friday de un solo día con ventana calculada.** `blackfriday` / `BLACKFRIDAY15`, 15%, `excludeDiscounted`, `couponScope` "eligible". `Promo.getWindow(year)` tiene prioridad sobre `start`/`end`; `blackFridayMonthDay(year)` calcula en UTC el viernes posterior al 4.º jueves de noviembre. | Hardcodear "11-27" fallaría en 2027. Las 4 campañas fijas no cambian. **Pendiente:** arte final de la clienta (`public/promos/blackfriday.webp` es copia de `buenfin.webp`). |

## 7. Pendientes priorizados

### P0 — antes de publicar promociones/backend

1. **Verificar `fb9b3f4`:** probar promociones, pricing/cupones, idempotencia, correos y checkout. El commit existe; faltan pruebas funcionales con datos reales. No mezclar esta verificación con el cambio de orden por novedades.
2. **Verificación real:** `npx tsc --noEmit`, `npm run lint` y `npm run build`. Snapshot 2026-11-09: typecheck y lint pasan; build verde (27/27 páginas). La verificación funcional con catálogo real sigue pendiente porque `.env.local` no tiene `GOOGLE_SHEET_ID` ni `GOOGLE_SHEET_PUBLIC_CSV_URL`. No hay tests. Re-ejecutar al cerrar el working tree.
3. **Fallback del Sheet:** **resuelto en `fb9b3f4`** con `getSpreadsheetId()` (falla si falta `GOOGLE_SHEET_ID`). Verificar `GOOGLE_SHEET_ID` y `GOOGLE_SHEET_PUBLIC_CSV_URL` en Vercel y que no se reintroduzca un ID hardcodeado.
4. **Public Key de Mercado Pago:** **resuelto en código** (`lib/mercadopagoPublicKey.ts` + `next.config.ts`, rechaza UUID/Application ID). Configurar una `APP_USR-…`/`TEST-…` válida en Vercel, redeployar y probar el Brick.
5. **Endpoints públicos:** `fb9b3f4` añade auth y verificación de webhook; `POST /api/reviews` sigue publicando de inmediato (`approved: "true"`) sin verificar compra. Configurar `INTERNAL_API_SECRET`, `INTERNAL_WEBHOOK_SECRET`, `DEBUG_SHEET_SECRET`, `DEBUG_SKYDROPX_SECRET` y `MERCADOPAGO_WEBHOOK_SECRET`; verificar 404/401 en producción y decidir moderación de reseñas.
6. **Resend:** `RESEND_FROM_EMAIL` ya existe en el código (`reviews` y `payment-success`), con fallback `Carmeli <hola@carmeli.mx>`. Confirmar el dominio/remitente exacto y probar recibo + aviso interno.
7. **No commitear** `.env.local` ni `npm-cache/`. `npm-cache/` ya está en `.gitignore` (`/npm-cache`); verificar que no haya quedado en el índice.

### P1 — deuda inmediata

8. **Lint:** el snapshot 2026-11-09 no reporta errores ni warnings. No ocultar warnings con `eslint-disable` genéricos y re-ejecutar al cerrar el cambio de orden.
9. **Imágenes de campaña:** `public/promos/*.webp` son placeholders 1920×1080 derivados de `bannercarmeli.png`; sustituir por arte final conservando nombres y ajustar `image.positionMobile`/`positionDesktop`.
10. **Sitemap/enlaces:** `fb9b3f4` cambia `/colecciones/*` por `/tienda?coleccion=…`; verificar que los slugs coinciden con los valores reales del Sheet (incluye espacios y acentos) y que el sitemap no genera URLs inválidas.
11. **Idempotencia:** confirmar que Apps Script deduplica por `orderId` + marca y que el lock del webhook cubre concurrencia. Probar un webhook duplicado y un reintento de MP; no fiarse solo de memoria del proceso.
12. **Consentimiento:** si se conserva el registro legal, verificar que `SaleConsent` llega al log de ventas y que el Apps Script tiene columnas para `consent`, `orderId`, `brand`, `subtotal`, `discount` y `shipping`. Si no, el dato se pierde.
13. **Checkout pending:** `app/checkout/pending/` ya está commiteado; verificar que el retorno de Mercado Pago y los enlaces antiguos no rompan.
14. **Documentación:** `README.md` sigue diciendo que el backend está en working tree y cita `c5bc848`; actualizarlo para reflejar `fb9b3f4` y la verificación pendiente. `AGENTS.md` y esta `MEMORIA.md` ya están commiteados.
15. **Orden por novedades:** verificar `/tienda?orden=novedades`, el toggle, la combinación con filtros y el scroll del sidebar. El código ya se commitea con esta actualización, pero la verificación funcional con datos reales sigue pendiente. Recordar la limitación de agrupación por nombre (ADR-C07).

## 8. Trampas y seguridad

- **Inventario compartido:** descontar stock en Carmeli afecta a Zoa y viceversa. Nunca probar `deductStock` contra la hoja real sin `orderId` de prueba y sin confirmar el entorno.
- **ID del Sheet:** no imprimir ni commitear el ID. `getSpreadsheetId()` falla si falta `GOOGLE_SHEET_ID`; no reintroducir un fallback hardcodeado.
- **Secretos:** no exponer `MERCADOPAGO_ACCESS_TOKEN`, `APPS_SCRIPT_URL`, `RESEND_API_KEY`, Skydropx ni secretos internos en logs, README o capturas.
- **Webhooks:** el endpoint de correo interno no debe quedar abierto; el webhook de MP ya verifica firma/secreto en `fb9b3f4` con `MERCADOPAGO_WEBHOOK_SECRET`. Falta configurarlo y probar 401 en producción.
- **`npm-cache/`:** contiene logs de npm; no es código y no debe versionarse.
- **Zoa/Carmeli:** no reutilizar el código de cupón de envío gratis `ENTREAMIGAS` de Zoa en Carmeli sin decisión de negocio; `lib/shipping.ts` de Carmeli solo define las constantes base.

## 9. Fuentes de verdad y enlaces

- **Código:** [`app/`](./app), [`components/`](./components), [`lib/`](./lib), [`store/`](./store).
- **Promociones:** [`lib/promotions.ts`](./lib/promotions.ts) (contrato), [`components/PromoBanner.tsx`](./components/PromoBanner.tsx), [`components/ui/PromoCode.tsx`](./components/ui/PromoCode.tsx) y [`README.md`](./README.md) §Promociones (operación e imágenes).
- **Precios/envío:** [`lib/pricing.ts`](./lib/pricing.ts) y [`lib/shipping.ts`](./lib/shipping.ts) (commiteados en `fb9b3f4`, sin verificación funcional final).
- **Orden por novedades (commiteado con esta actualización; verificación funcional pendiente):** [`app/page.tsx`](./app/page.tsx), [`components/TiendaClient.tsx`](./components/TiendaClient.tsx); contrato en ADR-C07.
- **Datos/escrituras:** [`lib/googleSheets.ts`](./lib/googleSheets.ts), [`app/api/process-payment/route.ts`](./app/api/process-payment/route.ts), [`app/api/webhooks/mercadopago/route.ts`](./app/api/webhooks/mercadopago/route.ts).
- **Deploy:** Vercel; variables en el panel del proyecto.
- **Infraestructura compartida:** [`../Zoa-boutique/MEMORIA.md`](../Zoa-boutique/MEMORIA.md) (Sheet/Apps Script, marcas, deploy).
- **Continuidad:** [`AGENTS.md`](./AGENTS.md) (reglas para agentes) y este archivo.
