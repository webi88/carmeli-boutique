// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/webhooks/mercadopago
//  Webhook de MercadoPago (Checkout Pro / IPN).
//
//  1. Valida la firma x-signature + x-request-id con MERCADOPAGO_WEBHOOK_SECRET
//     (en producción falla cerrado si el secreto no está configurado).
//  2. Deduplica por paymentId (memoria + KV opcional de Upstash/Vercel KV) para
//     no repetir stock, envío ni correo.
//  3. Si el pago está aprobado: descuenta stock, registra la venta, crea el
//     envío Skydropx (no fatal) y dispara los correos.
//  4. Devuelve 5xx ante fallos críticos para que MercadoPago reintente.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Payment } from "mercadopago";
import { mpClient } from "@/lib/mercadopago";
import { deductStock, getProducts, logSale } from "@/lib/googleSheets";
import { createSkydropxShipment } from "@/lib/skydropx";
import type {
  CartItem,
  Product,
  Size,
  WebhookPayload,
} from "@/lib/types";

// Vercel Pro: el envío Skydropx se crea de forma síncrona en este webhook.
export const maxDuration = 60;

const VALID_SIZES = new Set<Size>(["XS", "S", "M", "L", "LOV", "XL"]);

// ── Firma ─────────────────────────────────────────────────────────────────────

function parseSignatureHeader(header: string): { ts: string; v1: string } | null {
  const parts = new Map<string, string>();
  for (const chunk of header.split(",")) {
    const separator = chunk.indexOf("=");
    if (separator === -1) continue;
    const key = chunk.slice(0, separator).trim();
    const value = chunk.slice(separator + 1).trim();
    if (key) parts.set(key, value);
  }
  const ts = parts.get("ts");
  const v1 = parts.get("v1");
  return ts && v1 ? { ts, v1 } : null;
}

function verifySignature(
  req: NextRequest,
  dataId: string,
): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
  const isProduction = process.env.NODE_ENV === "production";

  if (!secret) {
    if (isProduction) {
      return {
        ok: false,
        status: 500,
        error: "MERCADOPAGO_WEBHOOK_SECRET no configurada.",
      };
    }
    console.warn(
      "[webhook/mp] MERCADOPAGO_WEBHOOK_SECRET no configurada — se omite la firma en desarrollo.",
    );
    return { ok: true };
  }

  const signatureHeader = req.headers.get("x-signature");
  const requestId = req.headers.get("x-request-id");
  if (!signatureHeader || !requestId) {
    return { ok: false, status: 401, error: "Firma incompleta." };
  }

  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) {
    return { ok: false, status: 401, error: "Firma inválida." };
  }

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${parsed.ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const provided = parsed.v1.toLowerCase();

  if (expected.length !== provided.length) {
    return { ok: false, status: 401, error: "Firma inválida." };
  }

  const isValid = timingSafeEqual(
    Buffer.from(expected, "utf8"),
    Buffer.from(provided, "utf8"),
  );

  return isValid
    ? { ok: true }
    : { ok: false, status: 401, error: "Firma inválida." };
}

// ── Idempotencia por paymentId ────────────────────────────────────────────────

type LocalState = "processing" | "done";
const localPayments = new Map<string, { state: LocalState; at: number }>();

const DONE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PROCESSING_TTL_MS = 10 * 60 * 1000;
const KV_PROCESSING_TTL_SECONDS = 600;
const KV_DONE_TTL_SECONDS = 7 * 24 * 60 * 60;

function pruneLocalState(): void {
  const now = Date.now();
  for (const [id, entry] of localPayments) {
    const ttl = entry.state === "done" ? DONE_TTL_MS : PROCESSING_TTL_MS;
    if (now - entry.at > ttl) localPayments.delete(id);
  }
}

interface KvConfig {
  url: string;
  token: string;
}

function getKvConfig(): KvConfig | null {
  const url = (
    process.env.KV_REST_API_URL ??
    process.env.UPSTASH_REDIS_REST_URL ??
    ""
  ).trim().replace(/\/$/, "");
  const token = (
    process.env.KV_REST_API_TOKEN ??
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    ""
  ).trim();
  return url && token ? { url, token } : null;
}

async function kvCommand(
  config: KvConfig,
  path: string,
): Promise<{ result?: unknown } | null> {
  try {
    const res = await fetch(`${config.url}/${path}`, {
      headers: { Authorization: `Bearer ${config.token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.json() as { result?: unknown };
  } catch (error) {
    console.warn("[webhook/mp] KV unavailable:", error);
    return null;
  }
}

function paymentKey(paymentId: string): string {
  return `carmeli:mp:webhook:${paymentId}`;
}

/**
 * `new`     → este proceso puede ejecutar los efectos secundarios.
 * `done`    → ya procesado: responder 200 sin repetir nada.
 * `busy`    → otro proceso lo está ejecutando: pedir reintento.
 */
async function claimPayment(paymentId: string): Promise<"new" | "done" | "busy"> {
  pruneLocalState();

  const local = localPayments.get(paymentId);
  if (local?.state === "done") return "done";
  if (local?.state === "processing") return "busy";

  const kv = getKvConfig();
  if (kv) {
    const key = encodeURIComponent(paymentKey(paymentId));
    const current = await kvCommand(kv, `get/${key}`);
    const value = current?.result;

    if (value === "done") {
      localPayments.set(paymentId, { state: "done", at: Date.now() });
      return "done";
    }
    if (value === "processing") {
      localPayments.set(paymentId, { state: "processing", at: Date.now() });
      return "busy";
    }

    const claimed = await kvCommand(
      kv,
      `set/${key}/processing?NX=1&EX=${KV_PROCESSING_TTL_SECONDS}`,
    );
    if (claimed?.result === "OK") {
      localPayments.set(paymentId, { state: "processing", at: Date.now() });
      return "new";
    }

    // No se pudo tomar el lock: puede ser un duplicado concurrente o un fallo
    // de KV. Releer antes de decidir.
    const after = await kvCommand(kv, `get/${key}`);
    if (after?.result === "done") return "done";
    if (after?.result === "processing") return "busy";
  }

  localPayments.set(paymentId, { state: "processing", at: Date.now() });
  return "new";
}

async function completePayment(paymentId: string): Promise<void> {
  localPayments.set(paymentId, { state: "done", at: Date.now() });
  const kv = getKvConfig();
  if (!kv) return;
  await kvCommand(
    kv,
    `set/${encodeURIComponent(paymentKey(paymentId))}/done?EX=${KV_DONE_TTL_SECONDS}`,
  );
}

async function releasePayment(paymentId: string): Promise<void> {
  const local = localPayments.get(paymentId);
  if (local?.state === "processing") localPayments.delete(paymentId);
  const kv = getKvConfig();
  if (!kv) return;
  await kvCommand(kv, `del/${encodeURIComponent(paymentKey(paymentId))}`);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function internalWebhookHeaders(): Record<string, string> {
  const secret = process.env.INTERNAL_WEBHOOK_SECRET?.trim();
  return secret
    ? { "Content-Type": "application/json", "x-internal-secret": secret }
    : { "Content-Type": "application/json" };
}

function placeholderProduct(id: string): Product {
  return {
    id,
    name: id,
    price: 0,
    category: "",
    collection: "",
    images: [],
    stock: { XS: 0, S: 0, M: 0, L: 0, LOV: 0, XL: 0 },
  };
}

function formatAddress(address: Partial<{
  street: string;
  numExterior: string;
  numInterior: string;
  colonia: string;
  city: string;
  state: string;
  zip: string;
}>): string {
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

// ── Route ─────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let paymentId = "";
  let claimed = false;

  try {
    const body: WebhookPayload = await req.json();

    console.log("[webhook/mp] Received:", body.type, body.action, body.data?.id);

    if (body.type !== "payment") {
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const rawPaymentId =
      body.data?.id ??
      req.nextUrl.searchParams.get("data.id") ??
      req.nextUrl.searchParams.get("id");

    if (!rawPaymentId) {
      return NextResponse.json({ error: "Missing payment ID" }, { status: 400 });
    }
    paymentId = String(rawPaymentId);

    // ── Firma ──────────────────────────────────────────────────────────────
    const signature = verifySignature(req, paymentId);
    if (!signature.ok) {
      console.error("[webhook/mp] Signature rejected:", signature.error);
      return NextResponse.json(
        { error: signature.error },
        { status: signature.status },
      );
    }

    // ── Idempotencia ───────────────────────────────────────────────────────
    const claim = await claimPayment(paymentId);
    if (claim === "done") {
      console.log("[webhook/mp] Duplicate payment — skipping effects:", paymentId);
      return NextResponse.json(
        { received: true, duplicate: true },
        { status: 200 },
      );
    }
    if (claim === "busy") {
      return NextResponse.json(
        { received: true, processing: true },
        { status: 409 },
      );
    }
    claimed = true;

    // ── Fetch Payment Details from MP API ──────────────────────────────────
    const paymentClient = new Payment(mpClient);
    const payment = await paymentClient.get({ id: paymentId });

    console.log("[webhook/mp] Payment status:", payment.status, "amount:", payment.transaction_amount);

    if (payment.status !== "approved") {
      await releasePayment(paymentId);
      claimed = false;
      return NextResponse.json({ received: true, status: payment.status }, { status: 200 });
    }

    // ── Extract cart metadata ──────────────────────────────────────────────
    const metadata = payment.metadata as {
      items?: { productId: string; size: string; quantity: number }[];
      address?: {
        fullName: string; email: string; phone: string; street: string;
        numExterior?: string; numInterior?: string;
        colonia?: string; city: string; state: string;
        zip: string;
      };
      isVip?: boolean;
      vipCode?: string;
      total?: number;
      subtotal?: number;
      discountAmount?: number;
      shipping?: number;
      couponCode?: string;
      consent?: unknown;
    } | null;

    if (!metadata?.items?.length) {
      console.warn("[webhook/mp] No cart items in metadata — skipping");
      await releasePayment(paymentId);
      claimed = false;
      return NextResponse.json({ received: true }, { status: 200 });
    }

    // ── Enrich items with the catalog (names/prices for the sale log) ──────
    const catalog = await getProducts({ fresh: true }).catch((error) => {
      console.error("[webhook/mp] Catalog read failed:", error);
      return [] as Product[];
    });
    const byId = new Map(catalog.map((product) => [product.id, product]));

    const cartItems: CartItem[] = [];
    for (const item of metadata.items) {
      if (!item?.productId) continue;
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) continue;
      const size = item.size as Size;
      if (!VALID_SIZES.has(size)) continue;
      cartItems.push({
        product: byId.get(item.productId) ?? placeholderProduct(item.productId),
        size,
        quantity,
      });
    }

    if (cartItems.length === 0) {
      await releasePayment(paymentId);
      claimed = false;
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const orderId = `CARMELI-${paymentId}`;

    // ── Deduct Stock (Apps Script dedupe by orderId + brand) ────────────────
    await deductStock(cartItems, { orderId, brand: "CARMELI" });
    console.log("[webhook/mp] Stock deducted for", cartItems.length, "items");

    // ── Log sale ────────────────────────────────────────────────────────────
    await logSale(
      {
        orderId,
        date:          new Date().toISOString(),
        customerName:  metadata.address?.fullName ?? "Cliente MercadoPago",
        customerEmail: metadata.address?.email ?? payment.payer?.email ?? "-",
        customerPhone: metadata.address?.phone ?? "-",
        address:       formatAddress(metadata.address ?? {}) || "Pedido MercadoPago",
        items:         cartItems.map((ci) => ({
          name:  ci.product.name,
          sku:   ci.product.id,
          size:  ci.size,
          qty:   ci.quantity,
          price: ci.product.price,
        })),
        total:         metadata.total ?? payment.transaction_amount ?? 0,
        subtotal:      metadata.subtotal,
        discount:      metadata.discountAmount ?? 0,
        shipping:      metadata.shipping,
        paymentMethod: payment.payment_method_id ?? "mercadopago",
        status:        payment.status ?? "approved",
        vipCode:       metadata.vipCode ?? "",
        couponCode:    metadata.couponCode,
        consent:       serializeConsent(metadata.consent),
        stockDeducted: true,
        brand:         "CARMELI",
      },
      { orderId, brand: "CARMELI" },
    );
    console.log("[webhook/mp] Sale logged:", orderId);

    // ── Create Skydropx Shipment (non-fatal) ─────────────────────────────────
    let trackingNumber: string | null = null;
    let labelUrl:       string | null = null;
    let carrier:        string | null = null;
    let skydropxError:  string | null = null;

    if (metadata.address?.street && process.env.SKYDROPX_API_KEY) {
      try {
        const shipment = await createSkydropxShipment(
          {
            ...metadata.address,
            numExterior: metadata.address.numExterior ?? "",
            numInterior: metadata.address.numInterior ?? "",
            colonia:     metadata.address.colonia ?? "",
          },
          orderId,
        );
        trackingNumber = shipment.trackingNumber;
        labelUrl       = shipment.labelUrl;
        carrier        = shipment.carrier;
        if (shipment.pickupError) {
          skydropxError = `Pickup failed: ${shipment.pickupError}`;
        }
        console.log("[webhook/mp] Skydropx shipment created:", trackingNumber, carrier);
      } catch (skydropxErr) {
        skydropxError = skydropxErr instanceof Error ? skydropxErr.message : String(skydropxErr);
        console.error("[webhook/mp] Skydropx error (non-fatal):", skydropxError);
      }
    } else if (!process.env.SKYDROPX_API_KEY) {
      console.warn("[webhook/mp] SKYDROPX_API_KEY not set — skipping shipment");
    }

    // ── Trigger email notifications (non-fatal) ─────────────────────────────
    if (metadata.address?.email) {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://carmeli.mx";
        const res = await fetch(`${baseUrl}/api/webhooks/payment-success`, {
          method:  "POST",
          headers: internalWebhookHeaders(),
          body: JSON.stringify({
            paymentId,
            status:        payment.status,
            items:         cartItems,
            address:       metadata.address,
            total:         metadata.total ?? payment.transaction_amount,
            subtotal:      metadata.subtotal,
            shipping:      metadata.shipping,
            discountAmount: metadata.discountAmount,
            couponCode:    metadata.couponCode,
            vipCode:       metadata.vipCode ?? "",
            orderId,
            trackingNumber,
            labelUrl,
            carrier,
            skydropxError,
            stockDeducted: true,
            saleLogged:    true,
          }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          console.error("[webhook/mp] Email webhook failed:", res.status, text);
        }
      } catch (emailErr) {
        console.error("[webhook/mp] Email error:", emailErr);
      }
    }

    await completePayment(paymentId);
    claimed = false;

    return NextResponse.json({
      received: true,
      stockDeducted: true,
      orderId,
      trackingNumber,
      carrier,
    }, { status: 200 });

  } catch (err) {
    console.error("[webhook/mp] Unhandled error:", err);
    if (claimed && paymentId) {
      await releasePayment(paymentId).catch((releaseErr) => {
        console.error("[webhook/mp] Failed to release idempotency lock:", releaseErr);
      });
    }
    // 5xx para que MercadoPago reintente.
    return NextResponse.json(
      { received: false, error: "Internal error" },
      { status: 500 },
    );
  }
}
