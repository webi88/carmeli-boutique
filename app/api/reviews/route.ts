// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/reviews        — verify order + submit review
//  GET  /api/reviews?productId=  — fetch approved reviews for a product
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";

const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL ?? "";
const SHEET_ID        = process.env.GOOGLE_SHEET_ID ?? "1KJaCG0tsZQQakf2h09cJiswZqjQQTdex8UwkygJliIQ";

// ── GET: fetch real reviews for a product ─────────────────────────────────────
export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get("productId") ?? "";

  try {
    // Read "Reseñas" sheet tab via public Sheets visualization API
    const url =
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=Rese%C3%B1as`;

    const res = await fetch(url, { next: { revalidate: 60 } });
    if (!res.ok) return NextResponse.json({ reviews: [] });

    const text = await res.text();
    const json = JSON.parse(text.replace(/^[^(]+\(/, "").replace(/\);?$/, ""));
    const rows: string[][] = (json.table?.rows ?? []).map(
      (row: { c: Array<{ v: unknown } | null> }) =>
        (row.c ?? []).map((cell) => (cell ? String(cell.v ?? "") : ""))
    );

    // Columns: A=orderId, B=productId, C=name, D=rating, E=text, F=date, G=approved
    const reviews = rows
      .filter((r) => r[1] === productId && r[6]?.toLowerCase() === "true")
      .map((r) => ({
        name:   r[2] || "Clienta verificada",
        rating: parseFloat(r[3]) || 5,
        text:   r[4] || "",
        date:   r[5] || "",
      }));

    return NextResponse.json({ reviews });
  } catch {
    return NextResponse.json({ reviews: [] });
  }
}

// ── POST: verify order number and save review ─────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as {
      orderId:   string;
      productId: string;
      name:      string;
      rating:    number;
      text:      string;
    };

    const { orderId, productId, name, rating, text } = body;

    if (!orderId || !productId || !name || !rating || !text) {
      return NextResponse.json({ error: "Todos los campos son requeridos." }, { status: 400 });
    }
    if (rating < 1 || rating > 5) {
      return NextResponse.json({ error: "Rating inválido." }, { status: 400 });
    }
    if (text.trim().length < 10) {
      return NextResponse.json({ error: "Tu reseña debe tener al menos 10 caracteres." }, { status: 400 });
    }

    // ── 1. Verify the order exists in the Ventas sheet ────────────────────────
    const valid = await verifyOrder(orderId.trim().toUpperCase());
    if (!valid) {
      return NextResponse.json(
        { error: "No encontramos ese número de orden. Revisa tu correo de confirmación." },
        { status: 422 }
      );
    }

    // ── 2. Save review via Apps Script ─────────────────────────────────────────
    if (!APPS_SCRIPT_URL) {
      console.warn("[reviews] APPS_SCRIPT_URL not set — review not saved");
      return NextResponse.json({ ok: true, pending: true });
    }

    const saveRes = await fetch(APPS_SCRIPT_URL, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "saveReview",
        review: {
          orderId:   orderId.trim().toUpperCase(),
          productId,
          name:      name.trim(),
          rating,
          text:      text.trim(),
          date:      new Date().toLocaleDateString("es-MX", { month: "long", year: "numeric" }),
          approved:  "true",   // auto-approve; change to "false" for moderation
        },
      }),
    });

    if (!saveRes.ok) {
      console.error("[reviews] Save failed:", await saveRes.text());
      // Still return OK — the review may have been saved despite the status
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error al guardar la reseña.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// ── Verify order exists in "Ventas" sheet ─────────────────────────────────────
async function verifyOrder(orderId: string): Promise<boolean> {
  try {
    const url =
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=Ventas`;

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return false;

    const text = await res.text();
    const json = JSON.parse(text.replace(/^[^(]+\(/, "").replace(/\);?$/, ""));
    const rows: string[][] = (json.table?.rows ?? []).map(
      (row: { c: Array<{ v: unknown } | null> }) =>
        (row.c ?? []).map((cell) => (cell ? String(cell.v ?? "") : ""))
    );

    // Column A of Ventas = orderId (e.g. "CARMELI-153256107793")
    return rows.some((r) => r[0]?.toUpperCase() === orderId);
  } catch {
    return false;
  }
}
