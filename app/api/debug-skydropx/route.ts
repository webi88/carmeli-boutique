// ─────────────────────────────────────────────────────────────────────────────
//  GET /api/debug-skydropx?secret=carmeli_debug
//  Read-only diagnostic: lists the most recent Skydropx shipment and pickups
//  so we can inspect the raw response format and fix extraction logic.
//  REMOVE or restrict this route after debugging is complete.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";

const BASE = "https://api-pro.skydropx.com";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  // Simple secret guard — change or remove after debugging
  const secret = req.nextUrl.searchParams.get("secret");
  if (secret !== "carmeli_debug") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const log: Record<string, unknown> = {};

  try {
    // ── 1. OAuth token ─────────────────────────────────────────────────────────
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

    if (!tokenRes.ok) {
      return NextResponse.json({ error: "Token failed", log, tokenData });
    }

    const token = (tokenData as { access_token: string }).access_token;
    const headers = {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${token}`,
    };

    // ── 2. Most recent shipment — shows EXACT field names in response ──────────
    const shipListRes = await fetch(`${BASE}/api/v1/shipments?per_page=2`, { headers });
    const shipListData = await shipListRes.json();
    log.step2_shipments_list = {
      status: shipListRes.status,
      raw:    shipListData,        // ← full response, no truncation
    };

    // ── 3. Most recent pickups ─────────────────────────────────────────────────
    const pickupListRes = await fetch(`${BASE}/api/v1/pickups?per_page=3`, { headers });
    const pickupListData = await pickupListRes.json();
    log.step3_pickups_list = {
      status: pickupListRes.status,
      raw:    pickupListData,
    };

    // ── 4. Account info (optional, confirms credentials & carrier connections) ─
    const accountRes = await fetch(`${BASE}/api/v1/account`, { headers });
    if (accountRes.ok) {
      const accountData = await accountRes.json();
      log.step4_account = accountData;
    }

    return NextResponse.json({ ok: true, log }, { status: 200 });

  } catch (err) {
    return NextResponse.json({ error: String(err), log }, { status: 500 });
  }
}
