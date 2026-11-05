// ─────────────────────────────────────────────────────────────────────────────
//  GET /api/debug-skydropx
//  Diagnóstico SOLO LECTURA de Skydropx: token, últimos envíos y recolecciones.
//
//  Ya NO crea pickups (ni en GET ni en parámetros): un GET nunca debe tener
//  efectos secundarios. Para programar una recolección se usa el flujo real de
//  process-payment / createSkydropxShipment.
//
//  Auth: header `x-debug-secret` (o ?secret=) igual a DEBUG_SKYDROPX_SECRET.
//  En producción, si el secreto no está configurado o no coincide → 404.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

const BASE = "https://api-pro.skydropx.com";

export const maxDuration = 60;

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function authorize(req: NextRequest): NextResponse | null {
  const expected = process.env.DEBUG_SKYDROPX_SECRET?.trim();
  const provided =
    req.headers.get("x-debug-secret") ??
    req.nextUrl.searchParams.get("secret") ??
    "";
  const isProduction = process.env.NODE_ENV === "production";

  if (!expected || !provided || !secretsMatch(provided, expected)) {
    return isProduction
      ? new NextResponse(null, { status: 404 })
      : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}

export async function GET(req: NextRequest) {
  const unauthorized = authorize(req);
  if (unauthorized) return unauthorized;

  if (!process.env.SKYDROPX_API_KEY || !process.env.SKYDROPX_API_SECRET) {
    return NextResponse.json(
      { error: "Skydropx credentials not configured" },
      { status: 503 },
    );
  }

  const log: Record<string, unknown> = { readOnly: true };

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
    log.step1_token = { status: tokenRes.status, ok: tokenRes.ok };
    if (!tokenRes.ok) {
      return NextResponse.json({ error: "Token failed", log }, { status: 502 });
    }

    const tokenData = await tokenRes.json() as { access_token: string };
    const headers = {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${tokenData.access_token}`,
    };

    // ── 2. Most recent shipments (read-only) ────────────────────────────────
    const shipListRes  = await fetch(`${BASE}/api/v1/shipments?per_page=15`, { headers });
    const shipListData: unknown = await shipListRes.json();
    log.step2_shipments = { status: shipListRes.status, ok: shipListRes.ok, raw: shipListData };

    // ── 3. Most recent pickups (read-only) ──────────────────────────────────
    const pickupListRes  = await fetch(`${BASE}/api/v1/pickups?per_page=3`, { headers });
    const pickupListData: unknown = await pickupListRes.json();
    log.step3_pickups = { status: pickupListRes.status, ok: pickupListRes.ok, raw: pickupListData };

    // ── 4. Coverage probe for the latest shipment (GET, read-only) ──────────
    const shipments =
      shipListData && typeof shipListData === "object" && "data" in shipListData
        ? (shipListData as { data?: unknown }).data
        : undefined;

    if (Array.isArray(shipments) && shipments.length > 0) {
      const latest = shipments[shipments.length - 1] as { id?: string };
      if (latest?.id) {
        const coverageRes = await fetch(
          `${BASE}/api/v1/pickups/coverage?shipment_id=${encodeURIComponent(latest.id)}`,
          { headers },
        );
        log.step4_coverage = {
          shipment_id: latest.id,
          status: coverageRes.status,
          ok: coverageRes.ok,
          body: await coverageRes.json().catch(() => null),
        };
      }
    }

    return NextResponse.json({ ok: true, log }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: String(err), log }, { status: 500 });
  }
}
