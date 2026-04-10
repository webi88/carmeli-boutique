// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/process-payment
//  1. Validates token + env
//  2. Creates MercadoPago payment
//  3. On approval:
//     a. Deducts stock from Google Sheets
//     b. Logs sale to "Ventas" sheet
//     c. Creates Skydropx shipment for pickup + delivery
//     d. Triggers transactional email webhook
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import MercadoPagoConfig, { Payment } from "mercadopago";
import type { CartItem } from "@/lib/types";
import type { ShippingAddress } from "@/store/checkoutStore";
import { deductStock, logSale } from "@/lib/googleSheets";
import { createSkydropxShipment } from "@/lib/skydropx";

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
      vipCode: string;
    };

    const { formData, items, address, total, vipCode } = body;

    if (!formData || !address?.email) {
      return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });
    }

    // Build payment payload
    const paymentPayload = {
      transaction_amount: total,
      token:              formData.token,
      description:        `Carmeli — ${items.map((i) => `${i.product.name} (${i.size})`).join(", ")}`,
      installments:       formData.installments ?? 1,
      payment_method_id:  formData.payment_method_id,
      issuer_id:          formData.issuer_id ? Number(formData.issuer_id) : undefined,
      payer: {
        email:          formData.payer?.email ?? address.email,
        identification: formData.payer?.identification,
      },
      metadata: {
        customer_name:    address.fullName,
        customer_phone:   address.phone,
        shipping_address: [
          address.street,
          address.numExterior ? `#${address.numExterior}` : "",
          address.numInterior ? `Int. ${address.numInterior}` : "",
          address.city, address.state, address.zip,
        ].filter(Boolean).join(", "),
        vip_code:         vipCode,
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

    if (result.status === "approved") {
      // 1. Deduct stock
      try { await deductStock(items); }
      catch (e) { console.error("Stock deduction failed:", e); }

      // 2. Log sale to Sheets
      try {
        await logSale({
          orderId,
          date:          new Date().toISOString(),
          customerName:  address.fullName,
          customerEmail: address.email,
          customerPhone: address.phone,
          address: [
          address.street,
          address.numExterior ? `#${address.numExterior}` : "",
          address.numInterior ? `Int. ${address.numInterior}` : "",
          address.city, address.state, address.zip,
        ].filter(Boolean).join(", "),
          items:         items.map((ci) => ({
            name:  ci.product.name,
            sku:   ci.product.id,
            size:  ci.size,
            qty:   ci.quantity,
            price: ci.product.price,
          })),
          total,
          paymentMethod: formData.payment_method_id ?? "tarjeta",
          status:        result.status ?? "approved",
          vipCode,
        });
      } catch (e) { console.error("Sale log failed:", e); }

      // 3. Create Skydropx shipment via pro API (OAuth2)
      let trackingNumber: string | undefined;
      let labelUrl: string | undefined;
      let carrier: string | undefined;
      if (process.env.SKYDROPX_API_KEY) {
        try {
          const shipment = await createSkydropxShipment(
            {
              ...address,
              numExterior: address.numExterior ?? "",
              numInterior: address.numInterior ?? "",
            },
            `CARMELI-${orderId}`,
          );
          trackingNumber = shipment?.trackingNumber ?? undefined;
          labelUrl       = shipment?.labelUrl       ?? undefined;
          carrier        = shipment?.carrier        ?? undefined;
          console.log("[process-payment] Skydropx shipment:", trackingNumber, carrier);
        } catch (e) { console.error("[process-payment] Skydropx failed:", e); }
      }

      // 4. Transactional email
      try {
        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://carmeli.mx";
        await fetch(`${baseUrl}/api/webhooks/payment-success`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentId: result.id,
            status:    result.status,
            items, address, total, vipCode,
            orderId,
            trackingNumber, labelUrl, carrier,
          }),
        });
      } catch (e) { console.error("Email trigger failed:", e); }

      return NextResponse.json({
        status:         result.status,
        paymentId:      result.id,
        statusDetail:   result.status_detail,
        orderId,
        trackingNumber,
        labelUrl,
      });
    }

    return NextResponse.json({
      status:       result.status,
      paymentId:    result.id,
      statusDetail: result.status_detail,
      orderId,
    });

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[process-payment]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
