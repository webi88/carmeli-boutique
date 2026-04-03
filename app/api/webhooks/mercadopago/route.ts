// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/webhooks/mercadopago
//  Listens for MercadoPago payment events (IPN / Webhook).
//
//  Flow:
//  1. Receive webhook notification from MP
//  2. Verify it's a payment.approved event
//  3. Fetch payment details from MP API
//  4. Deduct stock in Google Sheets
//  5. (TODO) Generate Skydropx shipping label
//  6. (TODO) Send WhatsApp / Email notification to buyer
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { Payment } from "mercadopago";
import { mpClient } from "@/lib/mercadopago";
import { deductStock } from "@/lib/googleSheets";
import type { CartItem, Product, Size, WebhookPayload } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body: WebhookPayload = await req.json();

    console.log("[webhook] Received:", body.type, body.action, body.data?.id);

    // ── Only handle payment events ─────────────────────────────────────────
    if (body.type !== "payment") {
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const paymentId = body.data?.id;
    if (!paymentId) {
      return NextResponse.json({ error: "Missing payment ID" }, { status: 400 });
    }

    // ── Fetch Payment Details from MP API ──────────────────────────────────
    const paymentClient = new Payment(mpClient);
    const payment = await paymentClient.get({ id: paymentId });

    console.log("[webhook] Payment status:", payment.status, "amount:", payment.transaction_amount);

    if (payment.status !== "approved") {
      // Not approved — nothing to do
      return NextResponse.json({ received: true, status: payment.status }, { status: 200 });
    }

    // ── Extract cart metadata ──────────────────────────────────────────────
    // We stored the cart in `metadata` when creating the preference
    const metadata = payment.metadata as {
      items?: { productId: string; size: string; quantity: number }[];
      isVip?: boolean;
      vipCode?: string;
    } | null;

    if (!metadata?.items || metadata.items.length === 0) {
      console.warn("[webhook] No cart items in payment metadata — cannot deduct stock");
      return NextResponse.json({ received: true }, { status: 200 });
    }

    // ── Deduct Stock from Google Sheets ────────────────────────────────────
    // Build minimal CartItem[] needed by deductStock()
    const cartItems: CartItem[] = metadata.items.map((item) => ({
      product: { id: item.productId } as Product, // only ID is needed for deduction
      size: item.size as Size,
      quantity: item.quantity,
    }));

    await deductStock(cartItems);
    console.log("[webhook] Stock deducted for", cartItems.length, "items");

    // ── TODO: Generate Skydropx Shipping Label ─────────────────────────────
    /*
      const skydropxApiKey = process.env.SKYDROPX_API_KEY;
      const skydropxUrl = "https://api.skydropx.com/v1/shipments";

      const shipmentBody = {
        consignee_name:    payment.payer?.first_name + " " + payment.payer?.last_name,
        consignee_email:   payment.payer?.email,
        consignee_phone:   payment.payer?.phone?.number ?? "",
        consignee_street1: payment.additional_info?.shipments?.receiver_address?.street_name ?? "",
        consignee_street2: payment.additional_info?.shipments?.receiver_address?.apartment ?? "",
        consignee_zip:     payment.additional_info?.shipments?.receiver_address?.zip_code ?? "",
        consignee_city:    payment.additional_info?.shipments?.receiver_address?.city_name ?? "",
        consignee_state:   payment.additional_info?.shipments?.receiver_address?.state_name ?? "",
        parcel: {
          weight:         1.0,   // kg — calculate from cart
          height:         20,    // cm
          width:          30,    // cm
          length:         10,    // cm
        },
        carrier_id: 1,           // replace with your Skydropx carrier ID
        service_id: 1,           // replace with your Skydropx service ID
      };

      const skydropxRes = await fetch(skydropxUrl, {
        method: "POST",
        headers: {
          Authorization: `Token token=${skydropxApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(shipmentBody),
      });

      const skydropxData = await skydropxRes.json();
      const labelUrl = skydropxData?.data?.attributes?.label_url;
      console.log("[webhook] Skydropx label created:", labelUrl);
    */

    // ── TODO: Send WhatsApp / Email notification ────────────────────────────
    /*
      // Option A — Twilio WhatsApp
      const twilio = require("twilio")(
        process.env.TWILIO_ACCOUNT_SID,
        process.env.TWILIO_AUTH_TOKEN
      );
      await twilio.messages.create({
        from: "whatsapp:+14155238886",   // Twilio sandbox / your number
        to:   `whatsapp:${payment.payer?.phone?.number}`,
        body: `¡Hola ${payment.payer?.first_name}! 🌸 Tu pedido de Carmeli fue confirmado. Pronto recibirás tu guía de envío.`,
      });

      // Option B — Resend / Nodemailer email
      // await sendOrderConfirmationEmail(payment.payer?.email, cartItems);
    */

    return NextResponse.json({ received: true, stockDeducted: true }, { status: 200 });
  } catch (err) {
    console.error("[webhook] Unhandled error:", err);
    // Return 200 to prevent MP from retrying endlessly
    return NextResponse.json({ received: true, error: "Internal error" }, { status: 200 });
  }
}
