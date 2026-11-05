// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Venta física (SOLO SERVIDOR)
//
//  Registra una venta de tienda física contra el catálogo autoritativo:
//  1. Lee el catálogo fresco (sin caché) y valida IDs, tallas, cantidades y stock.
//  2. Descuenta inventario con `deductStock(orderId, brand: "CARMELI")`.
//  3. Registra la venta en «Ventas» con `logSale` y el mismo `orderId`.
//
//  NO importar desde Client Components ni desde el carrito público. La usa la
//  página admin autenticada (Frontend Carmeli) y, por compatibilidad, la ruta
//  deprecada `POST /api/vendido`.
//
//  Si `logSale` falla después de descontar stock, se devuelve `ok: true` con
//  `saleLogged: false` y un `warning`: reintentar la venta completa volvería a
//  descontar inventario. La conciliación es manual.
// ─────────────────────────────────────────────────────────────────────────────

import type { CartItem, Product, Size } from "./types";
import { deductStock, getProducts, logSale } from "./googleSheets";

const VALID_SIZES: ReadonlySet<Size> = new Set<Size>([
  "XS",
  "S",
  "M",
  "L",
  "LOV",
  "XL",
]);

/** Códigos estables para que la UI admin pueda mapear el error. */
export type PhysicalSaleErrorCode =
  | "empty_items"
  | "invalid_item"
  | "invalid_size"
  | "invalid_quantity"
  | "catalog_unavailable"
  | "product_unavailable"
  | "insufficient_stock"
  | "stock_update_failed";

/**
 * Item de entrada. Acepta `{ productId }`, `{ id }` o `{ product: { id } }`
 * para seguir funcionando con el payload histórico de `/api/vendido`
 * (`CartItem[]`). El precio del cliente se ignora: sale del catálogo.
 */
export interface PhysicalSaleItemInput {
  productId?: string;
  id?: string;
  product?: { id?: string } | null;
  size?: string;
  quantity?: number;
}

export interface RegisterPhysicalSaleInput {
  items?: PhysicalSaleItemInput[];
  /** Nota libre de la vendedora; se guarda en el log de ventas. */
  sellerNote?: string;
}

export interface PhysicalSaleSuccess {
  ok: true;
  orderId: string;
  total: number;
  /** `false` si el stock sí se descontó pero el log de ventas falló. */
  saleLogged: boolean;
  warning?: string;
}

export interface PhysicalSaleFailure {
  ok: false;
  code: PhysicalSaleErrorCode;
  error: string;
  /** Sugerencia de status HTTP para la ruta que consuma el resultado. */
  status: number;
}

export type RegisterPhysicalSaleResult =
  | PhysicalSaleSuccess
  | PhysicalSaleFailure;

function fail(
  code: PhysicalSaleErrorCode,
  error: string,
  status: number,
): PhysicalSaleFailure {
  return { ok: false, code, error, status };
}

function getItemProductId(item: PhysicalSaleItemInput): string {
  const candidates = [item.productId, item.id, item.product?.id];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return "";
}

function normalizeSize(value: unknown): Size | null {
  if (typeof value !== "string") return null;
  const size = value.trim().toUpperCase();
  return VALID_SIZES.has(size as Size) ? (size as Size) : null;
}

function catalogById(products: Product[]): Map<string, Product> {
  return new Map(products.map((product) => [product.id, product]));
}

/**
 * Registra la venta física y devuelve un resultado tipado. No lanza por
 * errores de validación/catálogo/stock; solo puede lanzar por fallos
 * inesperados de programación.
 */
export async function registerPhysicalSale(
  input: RegisterPhysicalSaleInput,
): Promise<RegisterPhysicalSaleResult> {
  const rawItems = Array.isArray(input?.items) ? input.items : [];
  if (rawItems.length === 0) {
    return fail("empty_items", "No hay productos en la venta.", 400);
  }

  // ── Catálogo autoritativo y stock ─────────────────────────────────────────
  let catalog: Product[];
  try {
    catalog = await getProducts({ fresh: true });
  } catch (error) {
    console.error("[physicalSale] Catalog validation failed:", error);
    return fail(
      "catalog_unavailable",
      "No pudimos validar el catálogo. Intenta de nuevo.",
      503,
    );
  }

  const productsById = catalogById(catalog);
  const requestedBySize = new Map<string, number>();
  const validatedBySize = new Map<string, CartItem>();

  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== "object") {
      return fail(
        "invalid_item",
        "Cada producto debe incluir su ID de catálogo.",
        400,
      );
    }

    const productId = getItemProductId(rawItem);
    if (!productId) {
      return fail(
        "invalid_item",
        "Cada producto debe incluir su ID de catálogo.",
        400,
      );
    }

    const product = productsById.get(productId);
    if (!product) {
      return fail(
        "product_unavailable",
        "Uno de los productos ya no está disponible en el catálogo.",
        409,
      );
    }

    const size = normalizeSize(rawItem.size);
    if (!size) {
      return fail("invalid_size", "Talla inválida.", 400);
    }

    const quantity = Number(rawItem.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return fail("invalid_quantity", "Cantidad inválida.", 400);
    }

    const key = `${product.id}:${size}`;
    const requested = (requestedBySize.get(key) ?? 0) + quantity;
    requestedBySize.set(key, requested);

    const available = product.stock?.[size] ?? 0;
    if (requested > available) {
      return fail(
        "insufficient_stock",
        `No hay suficiente stock de ${product.name} (talla ${size}).`,
        409,
      );
    }

    const existing = validatedBySize.get(key);
    if (existing) {
      existing.quantity += quantity;
    } else {
      validatedBySize.set(key, { product, size, quantity });
    }
  }

  const validatedItems = [...validatedBySize.values()];
  const orderId = `CARMELI-TIENDA-${Date.now()}`;
  const total = validatedItems.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0,
  );

  // ── Inventario ────────────────────────────────────────────────────────────
  // Si falla, no se registra la venta y la UI puede reintentar sin riesgo.
  try {
    await deductStock(validatedItems, { orderId, brand: "CARMELI" });
  } catch (error) {
    console.error("[physicalSale] Stock deduction failed:", error);
    return fail(
      "stock_update_failed",
      "No pudimos descontar el inventario. Revisa la conexión con la hoja e intenta de nuevo.",
      500,
    );
  }

  // ── Log de venta ──────────────────────────────────────────────────────────
  // El stock ya se descontó: un fallo aquí no debe invitar a reintentar la
  // venta completa (doble descuento). Se reporta como advertencia.
  const sellerNote =
    typeof input.sellerNote === "string"
      ? input.sellerNote.trim().slice(0, 500)
      : "";

  let saleLogged = true;
  let warning: string | undefined;

  try {
    await logSale(
      {
        orderId,
        date:          new Date().toISOString(),
        customerName:  "Venta Física",
        customerEmail: "-",
        customerPhone: "-",
        address:       sellerNote || "Venta en tienda física",
        items:         validatedItems.map((item) => ({
          name:  item.product.name,
          sku:   item.product.id,
          size:  item.size,
          qty:   item.quantity,
          price: item.product.price,
        })),
        total,
        subtotal:      total,
        discount:      0,
        shipping:      0,
        paymentMethod: "VENDIDO",
        status:        "sold_physical",
        vipCode:       "VENDIDO",
        consent:       "not_applicable",
        stockDeducted: true,
        brand:         "CARMELI",
      },
      { orderId, brand: "CARMELI" },
    );
  } catch (error) {
    saleLogged = false;
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[physicalSale] Sale log failed:", detail);
    warning =
      "El stock se descontó, pero el registro en «Ventas» falló. No reintentes esta venta: concilia manualmente.";
  }

  return {
    ok: true,
    orderId,
    total,
    saleLogged,
    ...(warning ? { warning } : {}),
  };
}
