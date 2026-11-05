// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/process-payment
//  1. Valida catálogo/stock y recalcula el pedido en servidor (precio autoritativo)
//  2. Crea el pago en MercadoPago
//  3. Si se aprueba:
//     a. Descuenta stock (Apps Script, con orderId + brand)
//     b. Registra la venta en «Ventas» (con consentimiento y desglose)
//     c. Crea el envío Skydropx de forma síncrona (Vercel)
//     d. Envía el correo con waitUntil (Vercel) — NO se usa after()
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import MercadoPagoConfig, { Payment } from "mercadopago";
import { waitUntil } from "@vercel/functions";
import type { CartItem, Size } from "@/lib/types";
import type { ShippingAddress } from "@/store/checkoutStore";
import { deductStock, getProducts, logSale } from "@/lib/googleSheets";
import {
  clientTotalMatches,
  getOrderBreakdown,
  VIP_CODE,
} from "@/lib/pricing";
import {
  getCarmeliNow,
  getPromoByCode,
  isPromoActive,
} from "@/lib/promotions";
import { createSkydropxShipment } from "@/lib/skydropx";

// Extend function timeout to 60 s on Vercel Pro (background task needs this)
export const maxDuration = 60;

const VALID_SIZES = new Set<Size>(["XS", "S", "M", "L", "LOV", "XL"]);

let _client: MercadoPagoConfig | null = null;
let _payment: Payment | null = null;

function getPayment(): Payment {
  if (!_payment) {
    const token = process.env.MERCADOPAGO_ACCESS_TOKEN!;
    _client = new MercadoPagoConfig({ accessToken: token, options: { timeout: 5000 } });
    _payment = new Payment(_client);
  }
  return _payment;
}

// ── Rejection reason helper ───────────────────────────────────────────────────
function getRejectMessage(statusDetail: string): string {
  const map: Record<string, string> = {
    cc_rejected_bad_filled_card_number: "Número de tarjeta incorrecto. Verifica los datos e intenta de nuevo.",
    cc_rejected_bad_filled_date:        "Fecha de vencimiento incorrecta. Verifica e intenta de nuevo.",
    cc_rejected_bad_filled_other:       "Dato de tarjeta incorrecto. Verifica e intenta de nuevo.",
    cc_rejected_bad_filled_security_code: "CVV/CVC incorrecto. Verifica el código de seguridad.",
    cc_rejected_blacklist:              "No pudimos procesar tu pago. Intenta con otra tarjeta.",
    cc_rejected_call_for_authorize:     "Tu banco necesita que autorices este pago. Llámales o intenta con otra tarjeta.",
    cc_rejected_card_disabled:          "Tu tarjeta está desactivada. Contáctate con tu banco.",
    cc_rejected_card_error:             "No pudimos procesar tu tarjeta. Intenta de nuevo o usa otra.",
    cc_rejected_duplicated_payment:     "Pago duplicado. Ya realizaste este pago recientemente.",
    cc_rejected_high_risk:              "Pago rechazado por seguridad. Intenta con otra tarjeta o método de pago.",
    cc_rejected_insufficient_amount:    "Fondos insuficientes en tu tarjeta.",
    cc_rejected_invalid_installments:   "No se permiten meses sin intereses con esta tarjeta.",
    cc_rejected_max_attempts:           "Alcanzaste el límite de intentos. Intenta más tarde o usa otra tarjeta.",
    cc_rejected_other_reason:           "Tu banco rechazó el pago. Contáctate con ellos o usa otra tarjeta.",
  };
  return map[statusDetail] ?? "Pago rechazado. Intenta con otra tarjeta o método de pago.";
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function serializeConsent(consent: unknown): string {
  if (consent === undefined || consent === null || consent === "") {
    return "not_provided";
  }
  if (typeof consent === "string") return consent.slice(0, 1000);
  try {
    return JSON.stringify(consent).slice(0, 1000);
  } catch {
    return "unserializable";
  }
}

function formatAddress(address: ShippingAddress): string {
  return [
    address.street,
    address.numExterior ? `#${address.numExterior}` : "",
    address.numInterior ? `Int. ${address.numInterior}` : "",
    address.colonia ? `Col. ${address.colonia}` : "",
    address.city,
    address.state,
    address.zip,
  ]
    .filter(Boolean)
    .join(", ");
}

function internalWebhookHeaders(): Record<string, string> {
  const secret = process.env.INTERNAL_WEBHOOK_SECRET?.trim();
  return secret
    ? { "Content-Type": "application/json", "x-internal-secret": secret }
    : { "Content-Type": "application/json" };
}

type LegacyCouponResult =
  | { ok: true; type: string; discount: number; code: string }
  | { ok: false; status: number; error: string };

/**
 * Valida un cupón legacy en Apps Script. El descuento que manda el cliente
 * (`couponDiscount`) se ignora por completo.
 */
async function validateLegacyCoupon(code: string): Promise<LegacyCouponResult> {
  const appsScriptUrl = process.env.APPS_SCRIPT_URL?.trim();
  if (!appsScriptUrl) {
    return {
      ok: false,
      status: 503,
      error: "La validación de cupones no está configurada.",
    };
  }

  try {
    const res = await fetch(appsScriptUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "validateCoupon", code }),
      redirect: "follow",
    });

    if (!res.ok) {
      console.error("[process-payment] Coupon validation HTTP error:", res.status);
      return {
        ok: false,
        status: 503,
        error: "No pudimos validar el cupón. Intenta de nuevo.",
      };
    }

    const data: unknown = await res.json();
    if (!isRecord(data) || data.ok !== true) {
      return {
        ok: false,
        status: 400,
        error:
          isRecord(data) && typeof data.error === "string"
            ? data.error
            : "El cupón no es válido o ya expiró.",
      };
    }

    const type = typeof data.type === "string" ? data.type : "";
    const discount = Number(data.discount);
    if (!Number.isFinite(discount) || discount < 0) {
      return {
        ok: false,
        status: 400,
        error: "El cupón no es válido o ya expiró.",
      };
    }

    return {
      ok: true,
      type,
      discount,
      code: typeof data.code === "string" && data.code.trim()
        ? data.code.trim().toUpperCase()
        : code,
    };
  } catch (error) {
    console.error("[process-payment] Coupon validation failed:", error);
    return {
      ok: false,
      status: 503,
      error: "No pudimos validar el cupón. Intenta de nuevo.",
    };
  }
}

// ── Main handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // Environment check
  if (!process.env.MERCADOPAGO_ACCESS_TOKEN) {
    return NextResponse.json(
      { error: "El procesador de pagos no está configurado. Agrega MERCADOPAGO_ACCESS_TOKEN en las variables de entorno de Vercel." },
      { status: 503 }
    );
  }

  try {
    const body = await req.json() as {
      formData: {
        token?: string;
        payment_method_id?: string;
        installments?: number;
        issuer_id?: string;
        payer?: { email: string; identification?: { type: string; number: string } };
      };
      items: CartItem[];
      address: ShippingAddress;
      total: number;
      vipCode?: string;
      consent?: unknown;
    };

    const { formData, items, address, total, vipCode, consent } = body;

    if (!formData || !address?.email) {
      return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "El carrito está vacío." }, { status: 400 });
    }

    // ── 1. Catálogo autoritativo (SIEMPRE, para todos los pedidos) ─────────
    // El precio, nombre, descuento propio y stock salen del catálogo vigente;
    // nunca del payload del cliente. Se lee sin caché para validar stock real.
    let catalog: Awaited<ReturnType<typeof getProducts>>;
    try {
      catalog = await getProducts({ fresh: true });
    } catch (catalogError) {
      console.error("[process-payment] Catalog validation failed:", catalogError);
      return NextResponse.json(
        { error: "No pudimos validar el catálogo. Intenta de nuevo." },
        { status: 503 },
      );
    }

    const catalogById = new Map(catalog.map((product) => [product.id, product]));
    const requestedBySize = new Map<string, number>();
    const validatedItems: CartItem[] = [];

    for (const item of items) {
      const productId = item?.product?.id;
      if (!productId) {
        return NextResponse.json(
          { error: "Uno de los productos de tu bolsa ya no está disponible." },
          { status: 409 },
        );
      }

      const product = catalogById.get(productId);
      if (!product) {
        return NextResponse.json(
          {
            error:
              "Uno de los productos de tu bolsa ya no está disponible. Actualiza e intenta de nuevo.",
          },
          { status: 409 },
        );
      }

      const size = item.size;
      if (!VALID_SIZES.has(size)) {
        return NextResponse.json(
          { error: "Talla inválida en tu bolsa." },
          { status: 400 },
        );
      }

      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        return NextResponse.json(
          { error: "Cantidad inválida en tu bolsa." },
          { status: 400 },
        );
      }

      const key = `${product.id}:${size}`;
      const requested = (requestedBySize.get(key) ?? 0) + quantity;
      requestedBySize.set(key, requested);

      const available = product.stock?.[size] ?? 0;
      if (requested > available) {
        return NextResponse.json(
          {
            error:
              `No hay suficiente stock de ${product.name} (talla ${size}). ` +
              "Actualiza tu bolsa e intenta de nuevo.",
          },
          { status: 409 },
        );
      }

      validatedItems.push({ product, size, quantity });
    }

    // ── 2. Cupones / campañas (validación en servidor) ─────────────────────
    const requestedCode = (vipCode ?? "").trim().toUpperCase();
    const campaign = requestedCode ? getPromoByCode(requestedCode) : null;
    const now = getCarmeliNow();

    if (campaign && !isPromoActive(campaign, now)) {
      return NextResponse.json(
        { error: "Este código solo está activo durante su campaña." },
        { status: 400 },
      );
    }

    // VENDIDO es un flujo interno de tienda física, no un cupón de pago.
    if (requestedCode === "VENDIDO") {
      return NextResponse.json(
        { error: "Ese código no se puede usar para pagos en línea." },
        { status: 400 },
      );
    }

    let legacyDiscount = 0;
    let legacyCode: string | undefined;

    if (!campaign && requestedCode && requestedCode !== VIP_CODE) {
      const legacy = await validateLegacyCoupon(requestedCode);
      if (!legacy.ok) {
        return NextResponse.json(
          { error: legacy.error },
          { status: legacy.status },
        );
      }

      if (legacy.type === "porcentaje") {
        const subtotal = validatedItems.reduce(
          (sum, item) => sum + item.product.price * item.quantity,
          0,
        );
        legacyDiscount = Math.round((subtotal * legacy.discount) / 100);
      } else if (legacy.type === "fijo") {
        legacyDiscount = legacy.discount;
      }
      legacyCode = legacy.code;
    }

    const breakdown = getOrderBreakdown(validatedItems, {
      promoCode: campaign?.code,
      vipCode: requestedCode,
      legacyDiscount,
      now,
    });

    // El total del cliente solo sirve para comparar: si difiere más de 1 MXN,
    // el catálogo cambió o el payload fue manipulado.
    const clientTotal = Number(total);
    if (!clientTotalMatches(clientTotal, breakdown.total)) {
      return NextResponse.json(
        { error: "El precio de tu bolsa cambió. Actualiza e intenta de nuevo." },
        { status: 409 },
      );
    }

    const couponCode = campaign?.code ?? legacyCode;
    const consentRecord = serializeConsent(consent);

    // Build payment payload
    const paymentPayload = {
      transaction_amount: breakdown.total,
      token:              formData.token,
      description:        `Carmeli — ${validatedItems.map((i) => `${i.product.name} (${i.size})`).join(", ")}`,
      installments:       formData.installments ?? 1,
      payment_method_id:  formData.payment_method_id,
      issuer_id:          formData.issuer_id ? Number(formData.issuer_id) : undefined,
      payer: {
        email:          formData.payer?.email ?? address.email,
        identification: formData.payer?.identification,
      },
      metadata: {
        // Full address object so the MP webhook can create the shipment too
        address: {
          fullName:    address.fullName,
          email:       address.email,
          phone:       address.phone,
          street:      address.street,
          numExterior: address.numExterior ?? "",
          numInterior: address.numInterior ?? "",
          colonia:     address.colonia ?? "",
          city:        address.city,
          state:       address.state,
          zip:         address.zip,
        },
        items: validatedItems.map((i) => ({
          productId: i.product.id,
          size:      i.size,
          quantity:  i.quantity,
        })),
        total:          breakdown.total,
        subtotal:       breakdown.subtotal,
        discountAmount: breakdown.discount,
        shipping:       breakdown.shipping,
        couponCode:     couponCode ?? "",
        vipCode:        requestedCode,
        brand:          "CARMELI",
        consent:        consentRecord,
      },
    };

    // Validate card token
    const isCash     = formData.payment_method_id === "oxxo" || formData.payment_method_id === "paycash";
    const isTransfer = formData.payment_method_id?.startsWith("pse") || formData.payment_method_id === "pix";
    if (!isCash && !isTransfer && !formData.token) {
      return NextResponse.json({ error: "Token de tarjeta inválido. Por favor vuelve a ingresar los datos de tu tarjeta." }, { status: 400 });
    }

    // Create payment
    let result;
    try {
      result = await getPayment().create({ body: paymentPayload });
    } catch (mpErr: unknown) {
      const mpMessage = mpErr instanceof Error ? mpErr.message : JSON.stringify(mpErr);
      console.error("[process-payment] MP SDK error:", mpMessage);
      return NextResponse.json({ error: `Error de MercadoPago: ${mpMessage}` }, { status: 502 });
    }

    const orderId = `CARMELI-${result.id ?? Date.now()}`;
    // Always log so Vercel shows the exact rejection reason
    console.log(`[process-payment] Payment result — id:${result.id} status:${result.status} detail:${result.status_detail} method:${result.payment_method_id}`);

    if (result.status === "approved") {
      // 1. Deduct stock — si falla, NO se responde éxito silencioso.
      let stockDeducted = false;
      let stockError: string | null = null;
      try {
        await deductStock(validatedItems, { orderId, brand: "CARMELI" });
        stockDeducted = true;
      } catch (e) {
        stockError = e instanceof Error ? e.message : String(e);
        console.error("[process-payment] Stock deduction failed:", stockError);
      }

      // 2. Log sale to Sheets (con consentimiento, desglose y marca)
      let saleLogged = false;
      let saleError: string | null = null;
      try {
        await logSale(
          {
            orderId,
            date:          new Date().toISOString(),
            customerName:  address.fullName,
            customerEmail: address.email,
            customerPhone: address.phone,
            address:       formatAddress(address),
            items:         validatedItems.map((ci) => ({
              name:  ci.product.name,
              sku:   ci.product.id,
              size:  ci.size,
              qty:   ci.quantity,
              price: ci.product.price,
            })),
            total:         breakdown.total,
            subtotal:      breakdown.subtotal,
            discount:      breakdown.discount,
            shipping:      breakdown.shipping,
            paymentMethod: formData.payment_method_id ?? "tarjeta",
            status:        stockDeducted ? (result.status ?? "approved") : "approved_stock_failed",
            vipCode:       requestedCode,
            couponCode,
            consent:       consentRecord,
            stockDeducted,
            brand:         "CARMELI",
          },
          { orderId, brand: "CARMELI" },
        );
        saleLogged = true;
      } catch (e) {
        saleError = e instanceof Error ? e.message : String(e);
        console.error("[process-payment] Sale log failed:", saleError);
      }

      // 3. Create Skydropx shipment SYNCHRONOUSLY (before response)
      //    On Vercel Hobby, waitUntil has only ~5-10s which is NOT enough for
      //    the full Skydropx flow (token + quotation + polling + shipment + pickup).
      //    By doing it before the response, we ensure the pickup gets scheduled.
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://carmeli.mx";

      let trackingNumber: string | null = null;
      let labelUrl:       string | null = null;
      let carrier:        string | null = null;
      let skydropxError:  string | null = null;

      if (process.env.SKYDROPX_API_KEY) {
        try {
          const shipment = await createSkydropxShipment(
            {
              ...address,
              numExterior: address.numExterior ?? "",
              numInterior: address.numInterior ?? "",
            },
            orderId,
          );
          trackingNumber = shipment?.trackingNumber ?? null;
          labelUrl       = shipment?.labelUrl       ?? null;
          carrier        = shipment?.carrier        ?? null;
          // Surface pickup-specific error even if the overall shipment succeeded
          if (shipment?.pickupError) {
            skydropxError = `Pickup failed: ${shipment.pickupError}`;
          }
          console.log("[process-payment] Skydropx done — tracking:", trackingNumber, "carrier:", carrier, "pickup:", shipment?.pickupNumber, "pickupError:", shipment?.pickupError);
        } catch (e) {
          skydropxError = e instanceof Error ? e.message : String(e);
          console.error("[process-payment] Skydropx failed:", skydropxError);
        }
      }

      // 4. Send email in background (waitUntil) — this is fast enough for Hobby
      waitUntil(
        (async () => {
          try {
            const res = await fetch(`${baseUrl}/api/webhooks/payment-success`, {
              method:  "POST",
              headers: internalWebhookHeaders(),
              body: JSON.stringify({
                paymentId: result.id,
                status:    result.status,
                items:     validatedItems,
                address,
                total:     breakdown.total,
                subtotal:  breakdown.subtotal,
                shipping:  breakdown.shipping,
                discountAmount: breakdown.discount,
                couponCode,
                vipCode:   requestedCode,
                orderId,
                trackingNumber,
                labelUrl,
                carrier,
                skydropxError,
                stockDeducted,
                stockError,
                saleLogged,
              }),
            });
            if (!res.ok) {
              const text = await res.text().catch(() => "");
              console.error("[process-payment] Email webhook failed:", res.status, text);
              return;
            }
            console.log("[process-payment] Email webhook triggered — trackingNumber:", trackingNumber, "error:", skydropxError);
          } catch (e) {
            console.error("[process-payment] Email trigger failed:", e);
          }
        })()
      );

      if (stockError) {
        // El pago ya se cobró: no se puede deshacer aquí. Se devuelve error
        // explícito para que el equipo lo vea y concilie; el correo interno
        // incluye `stockError`.
        return NextResponse.json(
          {
            error:
              "Tu pago fue aprobado, pero no pudimos actualizar el inventario. " +
              "Nuestro equipo revisará tu pedido y te contactará.",
            status: result.status,
            paymentId: result.id,
            orderId,
            stockDeducted: false,
            saleLogged,
          },
          { status: 500 },
        );
      }

      return NextResponse.json({
        status:       result.status,
        paymentId:    result.id,
        statusDetail: result.status_detail,
        orderId,
        stockDeducted,
        saleLogged,
      });
    }

    // in_process / pending (e.g. OXXO cash, bank transfer) —
    // return 202 Accepted so the frontend's !res.ok check passes and the
    // status-based routing logic can redirect to /checkout/success?pendiente=1
    if (result.status === "in_process" || result.status === "pending") {
      return NextResponse.json(
        { status: result.status, statusDetail: result.status_detail, paymentId: result.id, orderId },
        { status: 202 }
      );
    }

    // Truly rejected — return 402 so the frontend shows an error and keeps
    // the brick open for the user to retry with another card.
    const statusDetail = result.status_detail ?? "";
    return NextResponse.json(
      { error: getRejectMessage(statusDetail), status: result.status, statusDetail, paymentId: result.id, orderId },
      { status: 402 }
    );

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[process-payment]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
