// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/webhooks/payment-success
//  Endpoint interno (x-internal-secret) que envía DOS correos vía Resend:
//  1. Recibo de la clienta — desglose con descuento explícito, envío y tracking
//  2. Aviso al equipo   — pedido completo, stock, guía Skydropx y errores
//
//  Todo dato proveniente del pedido se escapa antes de interpolarse en HTML.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Resend, type CreateEmailResponse } from "resend";
import type { CartItem } from "@/lib/types";
import type { ShippingAddress } from "@/store/checkoutStore";
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FLAT } from "@/lib/shipping";
import { VIP_CODE } from "@/lib/pricing";

let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY is not set");
    _resend = new Resend(key);
  }
  return _resend;
}

const ADMIN_EMAILS = ["carmen@carmeli.mx", "carmeli6521@gmail.com", "jgegmz@gmail.com"];
const FROM_EMAIL   = process.env.RESEND_FROM_EMAIL ?? "Carmeli <hola@carmeli.mx>";

// ── Internal auth ─────────────────────────────────────────────────────────────

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function checkInternalSecret(req: NextRequest): NextResponse | null {
  const expected = process.env.INTERNAL_WEBHOOK_SECRET?.trim();
  if (!expected) {
    return NextResponse.json(
      { error: "INTERNAL_WEBHOOK_SECRET no está configurada." },
      { status: 503 },
    );
  }

  const provided = req.headers.get("x-internal-secret") ?? "";
  if (!provided || !secretsMatch(provided, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}

// ── HTML helpers ──────────────────────────────────────────────────────────────

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) => HTML_ESCAPES[char] ?? char,
  );
}

function safeHttpUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return escapeHtml(raw);
    }
  } catch {
    // URL inválida — no se renderiza.
  }
  return "";
}

function sanitizeSubject(value: unknown): string {
  return String(value ?? "").replace(/[\r\n]+/g, " ").slice(0, 200);
}

const fmt = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0 }).format(n);

// El SDK de Resend v6 NO lanza en errores de API: resuelve { data, error }.
type EmailSendResult = PromiseSettledResult<CreateEmailResponse>;

function extractEmailError(result: EmailSendResult): string | null {
  if (result.status === "rejected") {
    return result.reason instanceof Error ? result.reason.message : String(result.reason);
  }
  const apiError = result.value?.error;
  if (!apiError) return null;
  return apiError.message || apiError.name;
}

interface OrderSummary {
  subtotal: number;
  shipping: number;
  discount: number;
  discountLabel: string;
  isVip: boolean;
}

/**
 * Resumen de cobro del correo. Si el descuento viene explícito (campañas y
 * cupones legacy validados en servidor), se usa tal cual; si no, se deriva del
 * total para no romper pedidos antiguos.
 */
function getOrderSummary(params: {
  items: CartItem[];
  total: number;
  vipCode?: string;
  discountAmount?: number;
  couponCode?: string;
}): OrderSummary {
  const subtotal = params.items.reduce(
    (sum, ci) => sum + ci.product.price * ci.quantity,
    0,
  );
  const normalizedCode = (params.vipCode ?? "").trim().toUpperCase();
  const isVip = normalizedCode === VIP_CODE;
  const shipping = isVip
    ? 0
    : subtotal >= FREE_SHIPPING_THRESHOLD
      ? 0
      : SHIPPING_FLAT;

  const explicitDiscount =
    typeof params.discountAmount === "number" &&
    Number.isFinite(params.discountAmount) &&
    params.discountAmount > 0
      ? params.discountAmount
      : 0;
  const derivedDiscount = isVip ? 0 : Math.max(0, subtotal + shipping - params.total);
  const discount = explicitDiscount > 0 ? explicitDiscount : derivedDiscount;

  return {
    subtotal,
    shipping,
    discount,
    discountLabel: params.couponCode
      ? `Descuento (${String(params.couponCode).trim().toUpperCase()})`
      : "Descuento",
    isVip,
  };
}

function baseWrapper(content: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Carmeli</title>
</head>
<body style="margin:0;padding:0;background:#FAF8F5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#1C1917;">
  <table width="100%" cellpadding="0" cellspacing="0" bgcolor="#FAF8F5">
    <tr><td align="center" style="padding:40px 20px;">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid #EDE8E2;">
        <!-- Header -->
        <tr>
          <td style="background:#1C1917;padding:28px 40px;text-align:center;">
            <span style="font-family:Georgia,serif;font-size:26px;letter-spacing:0.3em;color:#FAF8F5;text-transform:uppercase;">Carmeli</span>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:40px;">
            ${content}
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="background:#F2EDE7;padding:20px 40px;text-align:center;border-top:1px solid #EDE8E2;">
            <p style="margin:0;font-size:11px;color:#A89F95;letter-spacing:0.15em;">
              carmeli.mx · Jesús del Monte, EdoMex · 5521068191
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function itemsTable(items: CartItem[]): string {
  const rows = items
    .map(
      (ci) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #EDE8E2;font-size:14px;">${escapeHtml(ci.product.name)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #EDE8E2;font-size:13px;color:#6E655C;">Talla ${escapeHtml(ci.size)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #EDE8E2;font-size:13px;text-align:center;color:#6E655C;">×${escapeHtml(ci.quantity)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #EDE8E2;font-size:14px;text-align:right;">${fmt(ci.product.price * ci.quantity)}</td>
      </tr>`
    )
    .join("");

  return `
  <table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;">
    <thead>
      <tr style="border-bottom:2px solid #1C1917;">
        <th style="text-align:left;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;padding-bottom:10px;font-weight:400;color:#A89F95;">Producto</th>
        <th style="font-size:10px;letter-spacing:0.2em;text-transform:uppercase;padding-bottom:10px;font-weight:400;color:#A89F95;">Talla</th>
        <th style="font-size:10px;letter-spacing:0.2em;text-transform:uppercase;padding-bottom:10px;font-weight:400;color:#A89F95;">Cant.</th>
        <th style="text-align:right;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;padding-bottom:10px;font-weight:400;color:#A89F95;">Total</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

// ── Skydropx tracking page for Carmeli ────────────────────────────────────────
const TRACKING_URL = "https://tracking.skydropx.com/es-MX/page/carmeli";

// ── Customer Receipt HTML ──────────────────────────────────────────────────────
function buildCustomerEmail(params: {
  address: ShippingAddress;
  items: CartItem[];
  total: number;
  paymentId: string | number;
  vipCode?: string;
  discountAmount?: number;
  couponCode?: string;
  orderId?: string;
  trackingNumber?: string | null;
  carrier?: string | null;
}): string {
  const {
    address,
    items,
    total,
    paymentId,
    vipCode,
    discountAmount,
    couponCode,
    orderId,
    trackingNumber,
    carrier,
  } = params;
  const { subtotal, shipping, discount, discountLabel, isVip } = getOrderSummary({
    items,
    total,
    vipCode,
    discountAmount,
    couponCode,
  });

  const discountRow = !isVip && discount > 0
    ? `<tr>
        <td style="font-size:13px;color:#1C1917;padding:4px 0;">${escapeHtml(discountLabel)}</td>
        <td style="text-align:right;font-size:13px;color:#1C1917;">- ${fmt(discount)}</td>
      </tr>`
    : "";

  const trackingBlock = trackingNumber
    ? `<div style="background:#F0F7F0;padding:20px;margin-top:16px;border-left:3px solid #27ae60;">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Tu envío está en camino 🚚</p>
      <p style="margin:0 0 12px;font-size:13px;color:#1C1917;">
        ${escapeHtml(carrier ?? "Paquetería")} · Número de rastreo: <strong>${escapeHtml(trackingNumber)}</strong>
      </p>
      <a href="${TRACKING_URL}" target="_blank"
        style="display:inline-block;background:#1C1917;color:#FAF8F5;padding:10px 22px;font-size:12px;letter-spacing:0.15em;text-transform:uppercase;text-decoration:none;">
        Rastrear mi pedido →
      </a>
    </div>`
    : `<div style="background:#FAF8F5;padding:16px 20px;margin-top:16px;border-left:3px solid #C9A96E;">
      <p style="margin:0;font-size:13px;color:#6E655C;">📦 Tu pedido está siendo preparado con cariño. Te notificaremos cuando sea enviado.</p>
    </div>`;

  const firstName = String(address.fullName ?? "").trim().split(" ")[0] ?? "";

  const content = `
    <h2 style="font-family:Georgia,serif;font-size:24px;font-weight:400;margin:0 0 8px;letter-spacing:0.05em;">
      ¡Gracias por tu compra, ${escapeHtml(firstName)}! 🎀
    </h2>
    <p style="font-size:13px;color:#6E655C;margin:0 0 28px;line-height:1.6;">
      Recibimos tu pedido y lo estamos preparando con todo el cariño.
    </p>

    <div style="background:#FAF8F5;padding:16px 20px;border-left:3px solid #C9A96E;margin-bottom:28px;">
      <p style="margin:0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Número de pedido</p>
      <p style="margin:4px 0 0;font-size:16px;font-family:Georgia,serif;color:#1C1917;">${escapeHtml(orderId ?? `#${paymentId}`)}</p>
    </div>

    ${itemsTable(items)}

    <table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
      ${!isVip ? `
      <tr>
        <td style="font-size:13px;color:#6E655C;padding:4px 0;">Subtotal</td>
        <td style="text-align:right;font-size:13px;color:#6E655C;">${fmt(subtotal)}</td>
      </tr>
      ${discountRow}
      <tr>
        <td style="font-size:13px;color:#6E655C;padding:4px 0;">Envío</td>
        <td style="text-align:right;font-size:13px;color:#6E655C;">${shipping === 0 ? "Gratis" : fmt(shipping)}</td>
      </tr>` : `
      <tr>
        <td style="font-size:13px;color:#C9A96E;padding:4px 0;" colspan="2">Depósito Probador a Domicilio VIP</td>
      </tr>`}
      <tr>
        <td style="font-size:18px;font-family:Georgia,serif;padding-top:12px;border-top:1px solid #EDE8E2;">Total pagado</td>
        <td style="text-align:right;font-size:18px;font-family:Georgia,serif;padding-top:12px;border-top:1px solid #EDE8E2;">${fmt(total)}</td>
      </tr>
    </table>

    <div style="background:#FAF8F5;padding:20px;margin-top:28px;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Dirección de envío</p>
      <p style="margin:0;font-size:13px;line-height:1.7;">
        ${escapeHtml(address.street)}${address.numExterior ? ` #${escapeHtml(address.numExterior)}` : ""}${address.numInterior ? ` Int. ${escapeHtml(address.numInterior)}` : ""}<br/>
        ${address.colonia ? `Col. ${escapeHtml(address.colonia)}<br/>` : ""}${escapeHtml(address.city)}<br/>
        ${escapeHtml(address.state)} ${escapeHtml(address.zip)}<br/>
        📱 ${escapeHtml(address.phone)}
      </p>
    </div>

    ${trackingBlock}

    <p style="font-size:13px;color:#6E655C;margin:28px 0 0;line-height:1.6;">
      Si tienes alguna duda, responde a este correo o escríbenos al <a href="https://wa.me/525521068191" style="color:#C9A96E;">5521068191</a>.
    </p>`;

  return baseWrapper(content);
}

// ── Admin Alert HTML ─────────────────────────────────────────────────────────
function buildAdminEmail(params: {
  address: ShippingAddress;
  items: CartItem[];
  total: number;
  paymentId: string | number;
  vipCode?: string;
  discountAmount?: number;
  couponCode?: string;
  status: string;
  orderId?: string;
  trackingNumber?: string | null;
  labelUrl?: string | null;
  carrier?: string | null;
  skydropxError?: string | null;
  stockError?: string | null;
  stockDeducted?: boolean;
  saleLogged?: boolean;
}): string {
  const {
    address,
    items,
    total,
    paymentId,
    vipCode,
    discountAmount,
    couponCode,
    status,
    orderId,
    trackingNumber,
    labelUrl,
    carrier,
    skydropxError,
    stockError,
    stockDeducted,
    saleLogged,
  } = params;

  const { subtotal, shipping, discount, discountLabel, isVip } = getOrderSummary({
    items,
    total,
    vipCode,
    discountAmount,
    couponCode,
  });

  const discountRow = !isVip && discount > 0
    ? `<tr>
        <td style="font-size:13px;color:#1C1917;padding:4px 0;">${escapeHtml(discountLabel)}</td>
        <td style="text-align:right;font-size:13px;color:#1C1917;">- ${fmt(discount)}</td>
      </tr>`
    : "";

  const safeLabelUrl = safeHttpUrl(labelUrl);
  const shipBlock = trackingNumber
    ? `<div style="background:#F0F7F0;padding:16px 20px;margin-top:20px;border-left:3px solid #27ae60;">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Envío generado ✅</p>
      <p style="margin:0 0 8px;font-size:14px;font-weight:bold;color:#1C1917;">${escapeHtml(carrier ?? "")} — Tracking: ${escapeHtml(trackingNumber)}</p>
      <a href="${TRACKING_URL}" target="_blank"
        style="display:inline-block;background:#1C1917;color:#FAF8F5;padding:8px 18px;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;text-decoration:none;margin-right:10px;">
        Rastrear envío →
      </a>
      ${safeLabelUrl ? `<a href="${safeLabelUrl}" style="color:#C9A96E;font-size:12px;display:inline-block;margin-top:6px;">📋 Descargar guía de envío</a>` : ""}
    </div>`
    : `<p style="font-size:12px;color:#A89F95;margin:20px 0 0;">
      ⚠️ Guía Skydropx no generada automáticamente — verificar manualmente.
      ${skydropxError ? `<br/><span style="color:#e74c3c;font-size:11px;">Error: ${escapeHtml(skydropxError)}</span>` : ""}
    </p>`;

  const stockBlock = stockError
    ? `<p style="font-size:12px;color:#e74c3c;margin:12px 0 0;">
        ⚠️ Stock NO descontado: ${escapeHtml(stockError)}
      </p>`
    : stockDeducted === false
      ? `<p style="font-size:12px;color:#e74c3c;margin:12px 0 0;">
          ⚠️ Stock no confirmado — revisar Google Sheets.
        </p>`
      : `<p style="font-size:12px;color:#A89F95;margin:12px 0 0;">
          ✅ Stock descontado automáticamente en Google Sheets.
        </p>`;

  const saleLogBlock = saleLogged === false
    ? `<p style="font-size:12px;color:#e74c3c;margin:4px 0 0;">
        ⚠️ El registro en «Ventas» falló — revisar Apps Script.
      </p>`
    : "";

  const content = `
    <h2 style="font-family:Georgia,serif;font-size:22px;font-weight:400;margin:0 0 6px;">
      🛍️ Nuevo pedido recibido
    </h2>
    <p style="font-size:13px;color:#6E655C;margin:0 0 24px;">Pago: <strong style="color:#1C1917;">${escapeHtml((status ?? "").toUpperCase())}</strong> · Pedido: <strong style="color:#1C1917;">${escapeHtml(orderId ?? `#${paymentId}`)}</strong>${vipCode ? ` · Código: ${escapeHtml(vipCode)}` : ""}</p>

    <div style="background:#FAF8F5;padding:16px 20px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Cliente</p>
      <p style="margin:0;font-size:14px;line-height:1.7;">
        <strong>${escapeHtml(address.fullName)}</strong><br/>
        📧 <a href="mailto:${escapeHtml(address.email)}" style="color:#C9A96E;">${escapeHtml(address.email)}</a><br/>
        📱 <a href="tel:${escapeHtml(address.phone)}" style="color:#C9A96E;">${escapeHtml(address.phone)}</a>
      </p>
    </div>

    <div style="background:#FAF8F5;padding:16px 20px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Dirección</p>
      <p style="margin:0;font-size:14px;line-height:1.7;">
        ${escapeHtml(address.street)}${address.numExterior ? ` #${escapeHtml(address.numExterior)}` : ""}<br/>
        ${address.numInterior ? `Int. ${escapeHtml(address.numInterior)}<br/>` : ""}
        ${address.colonia ? `Col. ${escapeHtml(address.colonia)}<br/>` : ""}
        ${escapeHtml(address.city)}, ${escapeHtml(address.state)} ${escapeHtml(address.zip)}
      </p>
    </div>

    ${itemsTable(items)}

    ${!isVip ? `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
      <tr>
        <td style="font-size:13px;color:#6E655C;padding:4px 0;">Subtotal</td>
        <td style="text-align:right;font-size:13px;color:#6E655C;">${fmt(subtotal)}</td>
      </tr>
      ${discountRow}
      <tr>
        <td style="font-size:13px;color:#6E655C;padding:4px 0;">Envío</td>
        <td style="text-align:right;font-size:13px;color:#6E655C;">${shipping === 0 ? "Gratis" : fmt(shipping)}</td>
      </tr>
    </table>` : `
    <p style="font-size:13px;color:#C9A96E;margin:16px 0;">Depósito Probador a Domicilio VIP</p>`}

    <div style="background:#1C1917;color:#FAF8F5;padding:16px 20px;margin-top:20px;text-align:right;">
      <p style="margin:0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#A89F95;">Total pagado</p>
      <p style="margin:4px 0 0;font-size:24px;font-family:Georgia,serif;">${fmt(total)}</p>
    </div>

    ${shipBlock}
    ${stockBlock}
    ${saleLogBlock}
  `;

  return baseWrapper(content);
}

// ── Route Handler ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const unauthorized = checkInternalSecret(req);
  if (unauthorized) return unauthorized;

  try {
    const body = await req.json() as {
      paymentId:       string | number;
      status:          string;
      items:           CartItem[];
      address:         ShippingAddress;
      total:           number;
      subtotal?:       number;
      shipping?:       number;
      discountAmount?: number;
      couponCode?:     string;
      vipCode?:        string;
      orderId?:        string;
      trackingNumber?: string | null;
      labelUrl?:       string | null;
      carrier?:        string | null;
      skydropxError?:  string | null;
      stockError?:     string | null;
      stockDeducted?:  boolean;
      saleLogged?:     boolean;
    };

    const {
      paymentId,
      status,
      items,
      address,
      total,
      discountAmount,
      couponCode,
      vipCode = "",
      orderId,
      trackingNumber,
      labelUrl,
      carrier,
      skydropxError,
      stockError,
      stockDeducted,
      saleLogged,
    } = body;

    if (!address?.email || !items?.length || !Number.isFinite(total)) {
      return NextResponse.json({ error: "Missing data" }, { status: 400 });
    }

    // ── Send both emails concurrently ─────────────────────────────────────
    const [customerResult, adminResult] = await Promise.allSettled([
      getResend().emails.send({
        from: FROM_EMAIL,
        to: [address.email],
        subject: `🎀 Confirmación de compra Carmeli · #${sanitizeSubject(paymentId)}`,
        html: buildCustomerEmail({
          address,
          items,
          total,
          paymentId,
          vipCode,
          discountAmount,
          couponCode,
          orderId,
          trackingNumber,
          carrier,
        }),
      }),
      getResend().emails.send({
        from: FROM_EMAIL,
        to: ADMIN_EMAILS,
        subject: `🛍️ Nuevo pedido · ${sanitizeSubject(address.fullName)} · ${fmt(total)} · ${sanitizeSubject(orderId ?? `#${paymentId}`)}`,
        html: buildAdminEmail({
          address,
          items,
          total,
          paymentId,
          vipCode,
          discountAmount,
          couponCode,
          status,
          orderId,
          trackingNumber,
          labelUrl,
          carrier,
          skydropxError,
          stockError,
          stockDeducted,
          saleLogged,
        }),
      }),
    ]);

    const customerError = extractEmailError(customerResult);
    const adminError    = extractEmailError(adminResult);

    if (customerError) {
      console.error("[payment-success] Customer email failed:", customerError);
    }
    if (adminError) {
      console.error("[payment-success] Admin email failed:", adminError);
    }

    if (customerError || adminError) {
      return NextResponse.json(
        {
          error:    "Email send failed",
          customer: customerError ?? "ok",
          admin:    adminError ?? "ok",
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      customer: customerResult.status,
      admin: adminResult.status,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    console.error("[payment-success webhook]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
