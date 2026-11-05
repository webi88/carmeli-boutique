# MEMORIA — Carmeli Boutique

> Documento de continuidad para agentes y equipo. Registra estado, decisiones y pendientes entre sesiones.
> **Última actualización:** 2026-11-05 (revisión documental; snapshot ~11:00 America/Mexico_City).
> **Rama:** `main`; **HEAD = `c5bc848`** («fix(skydropx): query /pickups/coverage for carrier-valid window; remove ampm from blocklist; surface failed pickup status», 2026-04-30). `origin/main` = `c5bc848`.
> **Working tree:** **SUCIO**. Hay promociones de temporada sin commitear y un port de backend en curso (pricing, cupones, idempotencia, hardening). **No se considera terminado ni verificado**; el estado puede cambiar mientras se lee este archivo. Usar `git status` como fuente inmediata.
> **Fuente de verdad:** el código y `README.md` §Promociones; este archivo y `AGENTS.md` son continuidad, no especificación. Para la infraestructura compartida con Zoa, ver `../Zoa-boutique/MEMORIA.md`.

---

## 1. Resumen ejecutivo

- **Qué es:** Carmeli Boutique, e-commerce de moda femenina mexicana (`carmeli.mx`). Frontend editorial propio (Marcellus + Inter; crema/carbón/dorado), catálogo desde Google Sheets, pagos con Mercado Pago, envíos con Skydropx y correos con Resend.
- **Repo:** `https://github.com/webi88/carmeli-boutique` (rama `main`).
- **Deploy:** **Vercel** (decisión del usuario). Zoa, la otra marca, va en Railway; no compartir runtime ni configuración de deploy.
- **Relación con Zoa:** marcas y tiendas **separadas**, pero **inventario compartido**: mismo Google Sheet y mismo Google Apps Script. Los pedidos deben etiquetarse por marca (`CARMELI-…` / `ZOA-…`).
- **Estado:** base funcional (home, tienda, PDP, blog, checkout Brick, APIs, admin por correo). La sesión de **promociones de temporada** está en el working tree sin commit; el **backend de promociones/cupones está en curso y sin verificación final**. No hay build verde registrado en esta revisión.

## 2. Stack y arquitectura

| Capa | Tecnología |
|---|---|
| Framework | Next.js `16.1.6` (App Router) + React `19.2.3` + TypeScript `^5` |
| Estilos | Tailwind CSS `^4` + `@postcss` (`app/globals.css`) |
| Estado | Zustand `^5.0.11` con `persist` (`carmeli-cart`) |
| UI | `lucide-react`, `framer-motion`, componentes propios |
| Pagos | `mercadopago` + `@mercadopago/sdk-react` (Payment Brick; el endpoint de Checkout Pro está eliminado en el working tree) |
| Envíos | Skydropx Pro (`lib/skydropx.ts`) |
| Correos | `resend` (recibo a clienta + aviso interno) |
| Deploy | **Vercel** (`waitUntil` de `@vercel/functions`, `maxDuration = 60`) |

**Scripts:** `dev`, `build`, `start`, `lint` (ESLint sin argumentos). No hay framework de tests; verificar con `npx tsc --noEmit` + `npm run lint` + `npm run build`.

### Estructura

| Ruta | Contenido |
|---|---|
| `app/` | `page.tsx` (home), `tienda/`, `product/[id]/`, `blog/` + `blog/[slug]/`, `checkout/` (`page`, `success`, `failure`, y `pending` sin commitear), legales (`privacidad`, `terminos`, `devoluciones`), `layout.tsx`, `globals.css`, `sitemap.ts` |
| `app/api/` | `process-payment`, `webhooks/mercadopago`, `webhooks/payment-success`, `validate-coupon`, `reviews`, `vendido`, `shipping-rates`, `debug-sheet`, `debug-skydropx`; `checkout` (Checkout Pro) está eliminado en el working tree |
| `components/` | Navbar, Footer, HeroSection, CartDrawer, TiendaClient, ProductCard, ProductGalleryClient, CTABanner, CollectionIndex, BlogCard, ReadingProgress, Marquee, WhatsAppButton, MercadoPago*, ProductSearch, ProductReviews; `PromoBanner` y `ui/PromoCode` sin commitear |
| `lib/` | `googleSheets.ts` (CMS y escrituras), `mercadopago.ts`, `skydropx.ts`, `blog.ts`, `types.ts`; en curso: `promotions.ts`, `pricing.ts`, `shipping.ts`, `mercadopagoPublicKey.ts` |
| `store/` | `cartStore.ts` (carrito, cupón, VIP), `checkoutStore.ts` (quick buy/dirección) |
| `public/` | `bannercarmeli.png`, `blog-*.png`, assets legacy de Next y `promos/{amor,madres,buenfin,navidad}.webp` (placeholders sin commitear) |

### Flujo de datos

1. **Catálogo:** Google Sheets, pestaña `Oficial`, mismas columnas A–T que Zoa; lectura CSV pública con ISR 60 s. `NUM` (col. A) es el ID; `SKU` es display.
2. **Escrituras:** Google Apps Script (`APPS_SCRIPT_URL`) para descontar stock y registrar ventas. La hoja/script son compartidos con Zoa: cada escritura debe llevar `orderId` y marca.
3. **Pagos:** Payment Brick → `POST /api/process-payment`; en aprobación descuenta stock, registra venta y crea envío Skydropx. En Vercel el envío se hace síncrono antes de responder porque `waitUntil` de Hobby no alcanza; el correo sale en `waitUntil`.
4. **Webhook MP:** `POST /api/webhooks/mercadopago` para Checkout Pro/IPN; verifica el pago y ejecuta stock/envío/correo. El working tree añade idempotencia y secreto de webhook.
5. **Correos:** Resend en `payment-success` y `reviews`.

## 3. Deploy e infraestructura

- **Vercel** es el target de Carmeli.`maxDuration = 60` es Vercel-only; no copiar el patrón `waitUntil` a Zoa (Railway usa `after()`).
- Variables sensibles viven en Vercel → Settings → Environment Variables; `.env*` está gitignored.
- Los `NEXT_PUBLIC_*` se inlinean en build: **redeploy obligatorio** tras cambiarlos.
- Dominio canónico: `https://carmeli.mx` (fallbacks en metadata y URLs base).
- `npm-cache/` apareció en el working tree y **no está ignorado**; no debe commitearse.

## 4. Estado actual

### 4.1 HEAD `c5bc848` (committed)

- Base de e-commerce funcional en Vercel con Mercado Pago, Skydropx y Resend.
- Últimos commits centrados en Skydropx: cobertura de pickups por carrier, ventana válida, exclusión de carriers sin recolección y exposición de errores.
- **Sin promociones de temporada** en el código comprometido.
- Deuda conocida: lint con errores, fallback hardcodeado del Sheet en `lib/googleSheets.ts` y `app/api/reviews/route.ts`, y Public Key de MP leída con dos nombres distintos.

### 4.2 Working tree (sin commit; snapshot 2026-11-05)

**Promociones (UI):**
- `README.md` documenta las campañas; `app/page.tsx` renderiza `PromoBanner` solo si `getActivePromo()` devuelve campaña vigente; `app/globals.css` añade el focal point responsive.
- Nuevos: `components/PromoBanner.tsx`, `components/ui/PromoCode.tsx`, `lib/promotions.ts`, `public/promos/*.webp`.
- `app/page.tsx` retira el banner fijo de Día de las Madres y lo sustituye por el condicional.

**Backend/hardening (en curso, sin commit):**
- `lib/pricing.ts` + `lib/shipping.ts`: desglose autoritativo (subtotal, descuento, envío, VIP).
- `process-payment`, `validate-coupon`, `webhooks/*`, `vendido`: validación de catálogo/stock/total en servidor, campañas locales, cupones legacy vía Apps Script, consentimiento, `orderId` + marca.
- `googleSheets.ts` / `types.ts` / `cartStore.ts`: contexto de escritura por marca, `couponScope`, consentimiento, deduplicación por `orderId`.
- `lib/mercadopagoPublicKey.ts` + `next.config.ts`: resolución única de la Public Key (rechaza UUID/Application ID).
- Endpoints internos con secreto (`INTERNAL_API_SECRET`, `INTERNAL_WEBHOOK_SECRET`, `DEBUG_*`) y verificación de webhook MP.
- `app/checkout/pending/`, arreglos de sitemap/enlaces, accesibilidad y lint.
- `app/api/checkout/route.ts` eliminado en el working tree; confirmar que el flujo queda Brick-only antes de cerrar.

> **Regla:** nada de lo anterior cuenta como “hecho” hasta que se commitee y se verifique. El propio `README.md` sigue diciendo que los cupones/checkout son fase Backend.

### 4.3 Verificación

- **Lint (al inicio de esta revisión):** `npm run lint` → **17 errores, 10 warnings**. Principales focos: `components/TiendaClient.tsx` (`react-hooks/static-components`), `components/WhatsAppButton.tsx` (`set-state-in-effect`) y `lib/skydropx.ts` (`no-explicit-any`). El working tree siguió cambiando después; **re-ejecutar**.
- **Build:** **no concluyente**. No hay resultado verde registrado para el working tree actual.
- **Typecheck:** no hay resultado final registrado en esta revisión; ejecutar `npx tsc --noEmit` después de que el agente de código termine.
- No hay tests automatizados.

## 5. Promociones de temporada (estado y contrato)

Detalle operativo e imágenes: `README.md` §Promociones. Resumen:

| Campaña | Slug | Ventana anual (America/Mexico_City) | Código |
|---|---|---|---|
| Día del Amor y la Amistad | `amor` | 10–20 de febrero | `AMOR15` |
| Día de las Madres | `madres` | 5–15 de mayo | `MAMA15` |
| Buen Fin | `buenfin` | 13–17 de noviembre | `BUENFIN15` |
| Navidad y Año Nuevo | `navidad` | 20 de diciembre–1 de enero | `NAVIDAD15` |

- Todas: **15% OFF**, no acumulables, no aplican a piezas con `discount` propio; ventanas inclusivas; `navidad` cruza el año.
- Fuente única: `lib/promotions.ts` (server-only; no importar desde componentes cliente). Evaluación con ISR 60 s.
- Preview solo en development: `PROMO_PREVIEW=<slug>` y `PROMO_NOW=<ISO>`; en production se ignoran.
- **Backend pendiente/en curso:** en HEAD no hay validación de cupones de campaña en carrito/checkout. El working tree lo implementa, pero no está commiteado ni verificado. No anunciar como funcional hasta cerrar la verificación.

## 6. Decisiones clave (ADR)

| ID | Fecha | Decisión | Motivo / consecuencias |
|---|---|---|---|
| **ADR-C01** | 2026-11-05 | **Marcas separadas con inventario compartido.** Carmeli y Zoa mantienen tiendas, dominios, deploy y comunicación separados, pero comparten el mismo Google Sheet y Apps Script. | Una sola verdad de stock evita sobreventa entre marcas. Obliga a etiquetar pedidos (`CARMELI-…`/`ZOA-…`), separar reportes y no hardcodear IDs. Ver también ADR-15 de Zoa. |
| **ADR-C02** | 2026-11-05 | **Carmeli en Vercel; Zoa en Railway.** No se comparte runtime ni pipeline. | Carmeli puede usar `waitUntil`/`maxDuration` de Vercel; Zoa usa `after()`. Variables y webhooks se configuran por separado. No copiar patrones de deploy entre repos. |
| **ADR-C03** | 2026-11-05 | **Promociones dinámicas por ventana de fechas**, con el mismo contrato que Zoa: `lib/promotions.ts`, 4 campañas, 15%, no acumulables, excluyen rebajadas. | Evita banners hardcodeados y permite programar el año. El banner solo existe dentro de temporada; fuera de ventana no se renderiza. Backend de cupones queda como fase posterior. |
| **ADR-C04** | 2026-11-05 (**en curso**) | **Precio autoritativo en servidor** para todo el checkout: catálogo/stock frescos, recálculo con `lib/pricing.ts`, rechazo 409 si el total del cliente difiere > 1 MXN. | Cierra la manipulación de precios y el drift cliente/servidor. **No cerrado:** el código está en working tree, sin commit ni pruebas finales; validar VIP, cupones legacy, envío y redondeo. |
| **ADR-C05** | 2026-11-05 (**en curso**) | **Idempotencia de stock/webhook por `orderId` + marca.** Apps Script debe deduplicar; el webhook usa lock/estado persistido donde esté disponible. | Evita doble descuento por reintentos de MP o doble ejecución Brick/webhook. **No cerrado:** depende de cambios en Apps Script y de la verificación de concurrencia; no asumir que el script actual deduplica. |
| **ADR-C06** | 2026-11-05 (**en curso**) | **Endpoints internos con secreto y “fail closed” en producción.** `INTERNAL_API_SECRET` para debug/vendido, `INTERNAL_WEBHOOK_SECRET` para el correo interno, `DEBUG_*` para diagnósticos y verificación de webhook MP. | Reduce exposición de inventario, ventas y correos. **No cerrado:** el HEAD tenía endpoints abiertos; el working tree añade auth, pero faltan envs en Vercel y pruebas 401/404. |

## 7. Pendientes priorizados

### P0 — antes de publicar promociones/backend

1. **Cerrar el working tree:** revisar, commitear y verificar promociones + backend. No mezclar este cambio con el `README.md` de promociones sin actualizar el estado “Backend pendiente”.
2. **Verificación real:** `npx tsc --noEmit`, `npm run lint` y `npm run build`. Hoy: lint 17 errores/10 warnings; build no concluyente. No hay tests.
3. **Quitar el fallback hardcodeado del Sheet:** en HEAD `lib/googleSheets.ts` y `app/api/reviews/route.ts` tienen un ID por defecto. El working tree los migra a `getSpreadsheetId()` (falla si falta `GOOGLE_SHEET_ID`), pero **no commitear el ID** ni depender de él. Verificar que el commit final no reintroduce el fallback.
4. **Public Key de Mercado Pago:** en HEAD `app/checkout/page.tsx` usa `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY` y `MercadoPagoWrapper`/`Brick` usan `NEXT_PUBLIC_MP_PUBLIC_KEY`; `next.config.ts` solo inyectaba una. El working tree unifica la resolución y rechaza Application IDs (UUID). Configurar una `APP_USR-…`/`TEST-…` válida en Vercel, redeployar y probar el Brick.
5. **Endpoints públicos:** en HEAD `/api/debug-sheet` no tenía auth y `/api/debug-skydropx` usaba un secreto hardcodeado en el código; `payment-success` no verificaba origen y `POST /api/reviews` publica de inmediato (`approved: "true"`) sin verificar compra. El working tree añade secretos y verificación de webhook. Configurar `INTERNAL_API_SECRET`, `INTERNAL_WEBHOOK_SECRET`, `DEBUG_SHEET_SECRET`, `DEBUG_SKYDROPX_SECRET` y `MERCADOPAGO_WEBHOOK_SECRET`; verificar que en producción sin secreto respondan 404/401 y decidir moderación de reseñas.
6. **Resend:** el usuario indica **Resend verificado**. El HEAD fija `Carmeli <hola@carmeli.mx>`; no hay `RESEND_FROM_EMAIL` en el código comprometido. Confirmar el dominio/remitente exacto, añadir override por env si aplica y probar recibo + aviso interno. No hardcodear el remitente si se quiere cambiarlo sin redeploy de código.
7. **No commitear** `.env.local` ni `npm-cache/`. Añadir `npm-cache/` a `.gitignore` (hoy no está) y borrar los logs del índice si se agregaron por error.

### P1 — deuda inmediata

8. **Lint:** resolver los 17 errores (TiendaClient, WhatsAppButton, skydropx y los que reporte la corrida final) y los 10 warnings. No ocultarlos con `eslint-disable` genéricos.
9. **Imágenes de campaña:** `public/promos/*.webp` son placeholders 1920×1080 derivados de `bannercarmeli.png`; sustituir por arte final conservando nombres y ajustar `image.positionMobile`/`positionDesktop`.
10. **Sitemap/enlaces:** el working tree cambia `/colecciones/*` por `/tienda?coleccion=…`; verificar que los slugs coinciden con los valores reales del Sheet (incluye espacios y acentos) y que el sitemap no genera URLs inválidas.
11. **Idempotencia:** confirmar que Apps Script deduplica por `orderId` + marca y que el lock del webhook cubre concurrencia. Probar un webhook duplicado y un reintento de MP; no fiarse solo de memoria del proceso.
12. **Consentimiento:** si se conserva el registro legal, verificar que `SaleConsent` llega al log de ventas y que el Apps Script tiene columnas para `consent`, `orderId`, `brand`, `subtotal`, `discount` y `shipping`. Si no, el dato se pierde.
13. **Checkout pending:** la página `app/checkout/pending/` está sin commitear; verificar que el retorno de Mercado Pago y los enlaces antiguos no rompan.
14. **Documentación:** `README.md` debe dejar de ser boilerplate y reflejar el estado real; `AGENTS.md` y esta `MEMORIA.md` se crean en esta sesión (sin commit).

## 8. Trampas y seguridad

- **Inventario compartido:** descontar stock en Carmeli afecta a Zoa y viceversa. Nunca probar `deductStock` contra la hoja real sin `orderId` de prueba y sin confirmar el entorno.
- **ID del Sheet:** no imprimir ni commitear el ID. El fallback hardcodeado es deuda, no una configuración válida.
- **Secretos:** no exponer `MERCADOPAGO_ACCESS_TOKEN`, `APPS_SCRIPT_URL`, `RESEND_API_KEY`, Skydropx ni secretos internos en logs, README o capturas.
- **Webhooks:** el endpoint de correo interno no debe quedar abierto; el webhook de MP debe verificar firma/secreto cuando el working tree lo incorpore.
- **`npm-cache/`:** contiene logs de npm; no es código y no debe versionarse.
- **Zoa/Carmeli:** no reutilizar el código de cupón de envío gratis `ENTREAMIGAS` de Zoa en Carmeli sin decisión de negocio; `lib/shipping.ts` de Carmeli solo define las constantes base.

## 9. Fuentes de verdad y enlaces

- **Código:** [`app/`](./app), [`components/`](./components), [`lib/`](./lib), [`store/`](./store).
- **Promociones:** [`lib/promotions.ts`](./lib/promotions.ts) (contrato), [`components/PromoBanner.tsx`](./components/PromoBanner.tsx), [`components/ui/PromoCode.tsx`](./components/ui/PromoCode.tsx) y [`README.md`](./README.md) §Promociones (operación e imágenes).
- **Precios/envío:** [`lib/pricing.ts`](./lib/pricing.ts) y [`lib/shipping.ts`](./lib/shipping.ts) (en curso, sin commit).
- **Datos/escrituras:** [`lib/googleSheets.ts`](./lib/googleSheets.ts), [`app/api/process-payment/route.ts`](./app/api/process-payment/route.ts), [`app/api/webhooks/mercadopago/route.ts`](./app/api/webhooks/mercadopago/route.ts).
- **Deploy:** Vercel; variables en el panel del proyecto.
- **Infraestructura compartida:** [`../Zoa-boutique/MEMORIA.md`](../Zoa-boutique/MEMORIA.md) (Sheet/Apps Script, marcas, deploy).
- **Continuidad:** [`AGENTS.md`](./AGENTS.md) (reglas para agentes) y este archivo.
