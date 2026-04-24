// ─────────────────────────────────────────────────────────────────────────────
//  GET /api/debug-skydropx?secret=carmeli_debug
//  Read-only diagnostic: lists the most recent Skydropx shipments and pickups.
//
//  Add &test_pickup=1 to also attempt POST /api/v1/pickups with the most
//  recent shipment ID — returns the full raw response so we can see errors.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";

const BASE = "https://api-pro.skydropx.com";

export const maxDuration = 60;

// Next business day in YYYY-MM-DD
function nextBusinessDay(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get("secret");
  if (secret !== "carmeli_debug") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const testPickup = req.nextUrl.searchParams.get("test_pickup") === "1";
  const log: Record<string, unknown> = {};

  try {
    // ── 1. OAuth token ──────────────────────────────────────────────────────
    const tokenRes = await fetch(`${BASE}/api/v1/oauth/token`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type:    "client_credentials",
        client_id:     process.env.SKYDROPX_API_KEY,
        client_secret: process.env.SKYDROPX_API_SECRET,
      }),
    });
    const tokenData = await tokenRes.json();
    log.step1_token = { status: tokenRes.status, ok: tokenRes.ok };
    if (!tokenRes.ok) return NextResponse.json({ error: "Token failed", log, tokenData });

    const token = (tokenData as { access_token: string }).access_token;
    const headers = {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${token}`,
    };

    // ── 2. Most recent shipments ────────────────────────────────────────────
    const shipListRes  = await fetch(`${BASE}/api/v1/shipments?per_page=3`, { headers });
    const shipListData = await shipListRes.json();
    log.step2_shipments_list = { status: shipListRes.status, raw: shipListData };

    // ── 3. Most recent pickups ──────────────────────────────────────────────
    const pickupListRes  = await fetch(`${BASE}/api/v1/pickups?per_page=3`, { headers });
    const pickupListData = await pickupListRes.json();
    log.step3_pickups_list = { status: pickupListRes.status, raw: pickupListData };

    // ── 4. (optional) Test pickup creation ─────────────────────────────────
    // Call with ?test_pickup=1 to attempt POST /api/v1/pickups and see the
    // exact error/success response from Skydropx for the latest shipment.
    if (testPickup) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const shipments: any[] = (shipListData as any)?.data ?? [];

      // Find the most recent non-cancelled shipment (list is oldest→newest)
      const candidate = [...shipments].reverse().find(
        (s: any) => s?.attributes?.workflow_status !== "cancelled"
      ) ?? shipments[shipments.length - 1] ?? null;

      const latestId: string | null = candidate?.id ?? null;
      const latestCarrier: string = candidate?.attributes?.carrier_name ?? "unknown";

      if (!latestId) {
        log.step4_test_pickup = { error: "No shipment found to test with" };
      } else {
        const scheduledDate = nextBusinessDay();
        const pickupBody = {
          pickup: {
            shipments:      [latestId],
            date:           scheduledDate,
            scheduled_date: scheduledDate,
            time_from:      process.env.SKYDROPX_PICKUP_TIME_FROM ?? "08:00",
            time_to:        process.env.SKYDROPX_PICKUP_TIME_TO   ?? "18:00",
            address_from: {
              name:         process.env.SKYDROPX_PICKUP_NAME    ?? "Carmeli Boutique",
              company:      "Carmeli Boutique",
              street1:      `${process.env.SKYDROPX_PICKUP_STREET ?? "Avenida Deportivo"} #${process.env.SKYDROPX_PICKUP_NUMBER ?? "1"}`,
              street2:      process.env.SKYDROPX_PICKUP_APARTMENT
                              ? `Int. ${process.env.SKYDROPX_PICKUP_APARTMENT}`
                              : undefined,
              phone:        process.env.SKYDROPX_PICKUP_PHONE   ?? "5521068191",
              email:        "hola@carmeli.mx",
              reference:    process.env.SKYDROPX_PICKUP_COLONIA ?? "Jesús del Monte",
              postal_code:  process.env.SKYDROPX_PICKUP_ZIP     ?? "52764",
              area_level1:  process.env.SKYDROPX_PICKUP_STATE   ?? "México",
              area_level2:  process.env.SKYDROPX_PICKUP_CITY    ?? "Huixquilucan",
              area_level3:  process.env.SKYDROPX_PICKUP_COLONIA ?? "Jesús del Monte",
              country_code: "MX",
            },
          },
        };

        const pickupRes = await fetch(`${BASE}/api/v1/pickups`, {
          method:  "POST",
          headers,
          body:    JSON.stringify(pickupBody),
        });
        const pickupRaw = await pickupRes.json();

        log.step4_test_pickup = {
          shipment_id_used: latestId,
          carrier_used:     latestCarrier,
          scheduled_date:   scheduledDate,
          request_body:     pickupBody,
          response_status:  pickupRes.status,
          response_ok:      pickupRes.ok,
          response_raw:     pickupRaw,   // ← full response, no truncation
        };
      }
    }

    return NextResponse.json({ ok: true, log }, { status: 200 });

  } catch (err) {
    return NextResponse.json({ error: String(err), log }, { status: 500 });
  }
}
