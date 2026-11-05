// ─────────────────────────────────────────────────────────────────────────────
//  GET /api/debug-sheet
//  Diagnóstico de catálogo: primeros 10 productos o búsqueda por ?sku=XXX.
//
//  En producción requiere DEBUG_SHEET_SECRET (header x-debug-secret o
//  ?secret=). Sin secreto configurado responde 404 para no exponer inventario.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getProducts } from "@/lib/googleSheets";

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function authorize(req: NextRequest): NextResponse | null {
  const isProduction = process.env.NODE_ENV === "production";
  const expected = process.env.DEBUG_SHEET_SECRET?.trim();
  const provided =
    req.headers.get("x-debug-secret") ??
    req.nextUrl.searchParams.get("secret") ??
    "";

  // En desarrollo se permite sin secreto (si no hay uno configurado) para
  // agilizar el trabajo local. En producción NUNCA queda abierto.
  if (!expected && !isProduction) return null;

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

  try {
    const skuQuery = (req.nextUrl.searchParams.get("sku") ?? "").toLowerCase();

    const products = await getProducts({ fresh: true });

    const matched = skuQuery
      ? products.filter(
          (p) =>
            (p.sku ?? "").toLowerCase().includes(skuQuery) ||
            p.id.toLowerCase().includes(skuQuery) ||
            p.name.toLowerCase().includes(skuQuery)
        )
      : products.slice(0, 10);

    return NextResponse.json({
      total: products.length,
      matched: matched.length,
      query: skuQuery || "(none — showing first 10)",
      products: matched.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        collection: p.collection,
        stock: p.stock,
      })),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
