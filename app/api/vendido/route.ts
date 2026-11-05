// ─────────────────────────────────────────────────────────────────────────────
//  POST /api/vendido  —  ⚠️ DEPRECADO
//
//  Se conserva por compatibilidad con el flujo anterior de venta física.
//  La ruta oficial pasa a ser la página admin autenticada (Frontend Carmeli),
//  que reutiliza `registerPhysicalSale` de `lib/physicalSale.ts`.
//
//  Requiere `x-internal-secret` = INTERNAL_API_SECRET.
//
//  Body: { items: Array<{ productId | id | product.id, size, quantity }>, sellerNote? }
//  Returns: { ok: true, orderId, total, saleLogged } o { ok: false, code, error }
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import {
  registerPhysicalSale,
  type RegisterPhysicalSaleInput,
} from "@/lib/physicalSale";

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Añade la cabecera de deprecación a todas las respuestas de la ruta. */
function deprecatedJson(body: unknown, status = 200): NextResponse {
  const res = NextResponse.json(body, { status });
  res.headers.set("Deprecation", "true");
  return res;
}

export async function POST(req: NextRequest) {
  // ── Auth interna ─────────────────────────────────────────────────────────
  const expectedSecret = process.env.INTERNAL_API_SECRET?.trim();
  if (!expectedSecret) {
    return deprecatedJson(
      { error: "INTERNAL_API_SECRET no está configurada." },
      503,
    );
  }

  const providedSecret = req.headers.get("x-internal-secret") ?? "";
  if (!providedSecret || !secretsMatch(providedSecret, expectedSecret)) {
    return deprecatedJson({ error: "Unauthorized" }, 401);
  }

  if (!process.env.APPS_SCRIPT_URL?.trim()) {
    return deprecatedJson(
      {
        error:
          "⚠️ APPS_SCRIPT_URL no está configurada en Vercel. Ve a Settings → Environment Variables y agrégala.",
      },
      503,
    );
  }

  let body: RegisterPhysicalSaleInput;
  try {
    body = (await req.json()) as RegisterPhysicalSaleInput;
  } catch {
    return deprecatedJson({ error: "JSON inválido." }, 400);
  }

  try {
    const result = await registerPhysicalSale(body);

    if (!result.ok) {
      return deprecatedJson(
        { ok: false, code: result.code, error: result.error },
        result.status,
      );
    }

    return deprecatedJson({
      ok: true,
      orderId: result.orderId,
      total: result.total,
      stockDeducted: true,
      saleLogged: result.saleLogged,
      ...(result.warning ? { warning: result.warning } : {}),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error interno";
    console.error("[vendido]", message);
    return deprecatedJson({ error: message }, 500);
  }
}
