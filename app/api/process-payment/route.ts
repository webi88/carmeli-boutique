// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/process-payment
//  Receives the MercadoPago Brick payload, creates a payment via the MP Node
//  SDK, and on success triggers the transactional email webhook.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import MercadoPagoConfig, { Payment } from "mercadopago";
import type { CartItem } from "@/lib/types";
import type { ShippingAddress } from "@/store/checkoutStore";
import { deductStock } from "@/lib/googleSheets";

let _client: MercadoPagoConfig | null = null;
let _payment: Payment | null = null;

function getPayment(): Payment {
  if (!_payment) {
    const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
    if (!token) throw new Error("MERCADOPAGO_ACCESS_TOKEN is not set");
    _client = new MercadoPagoConfig({ accessToken: token, options: { timeout: 5000 } });
    _payment = new Payment(_client);
  }
  return _payment;
}

export async function POST(req: NextRequest) {
  // ── Environment check ─────────────────────────────────────────────────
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

    // ── Build MercadoPago payment payload ─────────────────────────────────
    const paymentPayload = {
      transaction_amount: total,
      token: formData.token,
      description: `Carmeli — ${items.map((i) => `${i.product.name} (${i.size})`).join(", ")}`,
      installments: formData.installments ?? 1,
      payment_method_id: formData.payment_method_id,
      issuer_id: formData.issuer_id ? Number(formData.issuer_id) : undefined,
      payer: {
        email: formData.payer?.email ?? address.email,
        identification: formData.payer?.identification,
      },
      metadata: {
        customer_name: address.fullName,
        customer_phone: address.phone,
        shipping_address: [
          address.street,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (address as any).colonia,
          address.city,
          address.state,
          address.zip,
        ].filter(Boolean).join(", "),
        vip_code: vipCode,
        items: items.map((ci) => ({
          id: ci.product.id,
          name: ci.product.name,
          size: ci.size,
          quantity: ci.quantity,
        })),
      },
    };

    // ── Validate card token (credit/debit card payments require it) ─────────
    const isCash = formData.payment_method_id === "oxxo" || formData.payment_method_id === "paycash";
    const isTransfer = formData.payment_method_id?.startsWith("pse") || formData.payment_method_id === "pix";
    if (!isCash && !isTransfer && !formData.token) {
      return NextResponse.json({ error: "Token de tarjeta inválido. Por favor vuelve a ingresar los datos de tu tarjeta." }, { status: 400 });
    }

    // ── Create payment ────────────────────────────────────────────────────
    let result;
    try {
      result = await getPayment().create({ body: paymentPayload });
    } catch (mpErr: unknown) {
      const mpMessage = mpErr instanceof Error ? mpErr.message : JSON.stringify(mpErr);
      console.error("[process-payment] MP SDK error:", mpMessage);
      return NextResponse.json({ error: `Error de MercadoPago: ${mpMessage}` }, { status: 502 });
    }

    if (result.status === "approved") {
      // Deduct stock from Google Sheets
      try {
        await deductStock(items);
      } catch (stockErr) {
        console.error("Stock deduction failed:", stockErr);
      }

      // Trigger transactional emails
      try {
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
        await fetch(`${baseUrl}/api/webhooks/payment-success`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentId: result.id,
            status: result.status,
            items, address, total, vipCode,
          }),
        });
      } catch (emailErr) {
        console.error("Email trigger failed:", emailErr);
      }
    }

    return NextResponse.json({
      status: result.status,
      paymentId: result.id,
      statusDetail: result.status_detail,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("[process-payment]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
