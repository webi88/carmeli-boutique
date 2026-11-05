// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Google Sheets Reader
//
//  La hoja maestra es PRIVADA: contiene Ventas y Cupones, así que no debe
//  compartirse como "Anyone with the link can view". Del lado público solo se
//  publica la pestaña "Oficial" con «Publicar en la web» y el código la lee
//  desde GOOGLE_SHEET_PUBLIC_CSV_URL.
//
//  Fallback local: si GOOGLE_SHEET_PUBLIC_CSV_URL no está definida, se usa el
//  export CSV por GOOGLE_SHEET_ID (requiere que la hoja sea pública). No uses
//  ese fallback en producción.
//
//  Para ESCRIBIR (stock/ventas) se usa un Google Apps Script desplegado sobre
//  el archivo privado (ver APPS_SCRIPT_URL). No leas la pestaña Ventas.
//
//  Pestaña: "Oficial" — Columns A–T:
//  A:NUM  B:SKU  C:NOMBRE  D:DESCRIPCIÓN  E:MARCA
//  F:XS  G:S  H:M  I:L  J:LOV  K:XL  L:COLOR
//  M:PRECIO  N:DESCUENTO%  O:CATEGORÍA  P:COLECCIÓN
//  Q:DE FRENTE  R:CLOSE UP  S:DE LADO  T:DE ESPALDAS
// ─────────────────────────────────────────────────────────────────────────────

import type { Brand, CartItem, Product } from "./types";

const SHEET_NAME = process.env.GOOGLE_SHEET_NAME ?? "Oficial";

/**
 * ID de la hoja compartida por Carmeli/Zoa.
 * Es obligatorio: un fallback hardcodeado puede apuntar a una hoja vieja y
 * descontar stock en el lugar equivocado. Falla con un mensaje accionable.
 */
export function getSpreadsheetId(): string {
  const id = process.env.GOOGLE_SHEET_ID?.trim();
  if (!id) {
    throw new Error(
      "GOOGLE_SHEET_ID no está configurada. Agrégala en Vercel → Settings → Environment Variables (o en .env.local para desarrollo).",
    );
  }
  return id;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function toInt(val: unknown): number {
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

function toFloat(val: unknown): number {
  if (val === null || val === undefined || val === "") return 0;
  return parseFloat(String(val).replace(/,/g, "").replace(/\$/g, "")) || 0;
}

/**
 * Minimal RFC 4180 CSV parser.
 * Handles quoted fields (which may contain commas) and escaped quotes ("").
 * Returns an array of rows, each row is an array of string cell values.
 */
function parseCSV(text: string): string[][] {
  const result: string[][] = [];
  const src = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 2; }
      else if (ch === '"') { inQuotes = false; i++; }
      else { field += ch; i++; }
    } else {
      if (ch === '"') { inQuotes = true; i++; }
      else if (ch === ',') { row.push(field); field = ""; i++; }
      else if (ch === "\n") { row.push(field); result.push(row); row = []; field = ""; i++; }
      else { field += ch; i++; }
    }
  }
  if (field || row.length > 0) { row.push(field); result.push(row); }

  return result;
}

/**
 * URL CSV del catálogo.
 *
 * Producción: GOOGLE_SHEET_PUBLIC_CSV_URL debe apuntar a la pestaña «Oficial»
 * publicada en la web (Archivo → Compartir → Publicar en la web). La hoja
 * maestra permanece privada.
 *
 * Desarrollo/legacy: sin esa variable se usa el export por GOOGLE_SHEET_ID.
 */
function getSheetCsvUrl(): string {
  const publicUrl = process.env.GOOGLE_SHEET_PUBLIC_CSV_URL?.trim();
  if (publicUrl) {
    try {
      const parsed = new URL(publicUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("protocolo no permitido");
      }
    } catch {
      throw new Error(
        "GOOGLE_SHEET_PUBLIC_CSV_URL no es una URL http(s) válida.",
      );
    }
    return publicUrl;
  }

  return `https://docs.google.com/spreadsheets/d/${getSpreadsheetId()}/export?format=csv&sheet=${encodeURIComponent(SHEET_NAME)}`;
}

/**
 * Fetches all rows from the "Oficial" sheet via CSV export.
 * CSV has NO column-type inference — every value is returned as a plain string.
 * This is more robust than the gviz/tq endpoint, which silently converts
 * mixed-type values (e.g. "106A" in a mostly-numeric column) to null.
 */
async function fetchSheetRows(fresh = false): Promise<string[][]> {
  const url = getSheetCsvUrl();

  // `fresh` se usa en el checkout: el stock debe leerse sin caché para no
  // vender con datos de hasta 60 s de antigüedad.
  const res = fresh
    ? await fetch(url, { cache: "no-store" })
    : await fetch(url, {
        next: { revalidate: 60 }, // ISR: refetch every 60 s
      });

  if (!res.ok) {
    throw new Error(`Google Sheets CSV fetch failed: ${res.status} ${res.statusText}`);
  }

  const text = await res.text();
  const rows = parseCSV(text);

  // First row is the header — skip it
  return rows.slice(1);
}


function rowToProduct(row: string[]): Product {
  // Column mapping (0-indexed):
  // 0=NUM, 1=SKU, 2=NOMBRE, 3=DESC, 4=MARCA
  // 5=XS, 6=S, 7=M, 8=L, 9=LOV, 10=XL
  // 11=COLOR, 12=PRECIO, 13=DESCUENTO%
  // 14=CATEGORÍA, 15=COLECCIÓN
  // 16=FRENTE, 17=CLOSEUP, 18=LADO, 19=ESPALDAS

  const num = String(row[0] ?? "").trim();
  const rawSku = String(row[1] ?? "").trim();
  // NUM is always the unique ID — SKUs are duplicated across the Sheet
  // SKU is stored for display only (shown on product page)
  const sku = rawSku.startsWith("#") ? "" : rawSku;
  const id  = num; // Always use NUM — it is the only guaranteed-unique field

  const basePrice   = toFloat(row[12]);
  // Google Sheets gviz API returns percentage-formatted cells as decimals (e.g. 10% → 0.1)
  // Normalize: if the value is between 0 and 1 (exclusive), multiply by 100 to get the real %
  const rawDiscount  = toFloat(row[13]);
  const discountPct  = rawDiscount > 0 && rawDiscount < 1 ? rawDiscount * 100 : rawDiscount;
  const finalPrice   = discountPct > 0
    ? Math.round(basePrice * (1 - discountPct / 100))
    : basePrice;

  const rawCategory  = String(row[14] ?? "").trim();
  const rawCollection = String(row[15] ?? "").trim();
  // Products with a discount belong to Outlet (in addition to their own collection)
  // If the sheet already says Outlet, keep it; otherwise append
  const collection   = rawCollection;

  return {
    id,
    sku:           sku || undefined,   // display only — not used for routing
    name:          String(row[2] ?? "").trim(),
    description:   String(row[3] ?? "").trim() || undefined,
    brand:         String(row[4] ?? "").trim() || undefined,
    stock: {
      XS:  toInt(row[5]),
      S:   toInt(row[6]),
      M:   toInt(row[7]),
      L:   toInt(row[8]),
      LOV: toInt(row[9]),
      XL:  toInt(row[10]),
    },
    color:         String(row[11] ?? "").trim() || undefined,
    price:         finalPrice > 0 ? finalPrice : basePrice,
    originalPrice: discountPct > 0 ? basePrice : undefined,
    discount:      discountPct > 0 ? discountPct : undefined,
    category:      rawCategory,
    collection,
    images:        [row[16], row[17], row[18], row[19]]
                     .map((u) => (u ?? "").trim())
                     .filter((u) => u.startsWith("http")),
  };
}

// ── Read ─────────────────────────────────────────────────────────────────────

/**
 * Fetches all products from the "Oficial" sheet (public endpoint — no auth).
 * Products with zero stock in ALL sizes are included (shown as "Agotado").
 * Products without a name or category are excluded.
 */
export async function getProducts(
  options: { fresh?: boolean } = {},
): Promise<Product[]> {
  const rows = await fetchSheetRows(options.fresh === true);

  return rows
    .filter((row) => {
      if (!row[0] || !row[2]) return false; // need NUM + NOMBRE
      // If ALL 6 size cells are empty → no inventory defined → hide from site
      const sizeCells = [row[5], row[6], row[7], row[8], row[9], row[10]];
      const allEmpty = sizeCells.every((c) => c === "");
      return !allEmpty;
    })
    .map(rowToProduct)
    // Only exclude rows with a broken/missing ID or name.
    // Category is NOT required — some rows legitimately omit it.
    .filter((p) => p.name && p.id && !p.id.startsWith("#"));
}

// Mapa de nombre de color → hex para los swatches
const COLOR_HEX: Record<string, string> = {
  Negro: "#1C1917", Blanco: "#F5F0EB", Azul: "#2C4A8C", "Azul Fuerte": "#1A3270",
  Beige: "#D4B896", Gris: "#9A9490", Vino: "#7B2D3E", Rosa: "#E8A0B0",
  "Rosa palo": "#E8C4B8", Camel: "#C49A6C", Crema: "#EDE8E2", Verde: "#3A6B4A",
  "Verde olivo": "#6B6B3A", Terracota: "#C1704A", Nude: "#D4A990",
  Rojo: "#C0392B", Mostaza: "#D4A017", Hueso: "#F0EAD6", Arena: "#E8D5B0",
  Café: "#6F4E37", Morado: "#5B2C6F", Naranja: "#E67E22", Amarillo: "#F1C40F",
  Marfil: "#F0EAD6", Coral: "#E8856E", "Azul cielo": "#87CEEB",
};

/**
 * Groups products by name. Products with the same name but different colors
 * are merged: the first one becomes the "main" product and the rest are stored
 * as `variants` with their id, color, hex and primary image.
 */
export async function getGroupedProducts(): Promise<Product[]> {
  const all = await getProducts();
  const groups = new Map<string, Product[]>();

  for (const p of all) {
    const key = p.name.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }

  const result: Product[] = [];

  for (const siblings of groups.values()) {
    const main = { ...siblings[0] };

    if (siblings.length > 1) {
      // Build variant list from ALL siblings (including the main one)
      main.variants = siblings.map((s) => ({
        id: s.id,
        color: s.color ?? "Único",
        hex: COLOR_HEX[s.color ?? ""] ?? "#D9D1C7",
        image: s.images[0] ?? "",
      }));
    }

    // Collect ALL sibling SKUs so any variant can be found by SKU search
    main.skus = siblings.map((s) => s.sku ?? "").filter(Boolean);

    result.push(main);
  }

  return result;
}

/**
 * Fetches a single product by NUM id, enriched with ALL color siblings as variants.
 * Use this on the product detail page so clicking a color swatch navigates to that variant.
 */
export async function getGroupedProductById(id: string): Promise<Product | null> {
  const all = await getProducts();
  const target = all.find((p) => p.id === id);
  if (!target) return null;

  // Find all siblings that share the same name (= same group)
  const nameKey = target.name.trim().toLowerCase();
  const siblings = all.filter((p) => p.name.trim().toLowerCase() === nameKey);

  if (siblings.length <= 1) return target; // solo un color — sin variantes

  return {
    ...target,
    variants: siblings.map((s) => ({
      id: s.id,
      color: s.color ?? "Único",
      hex: COLOR_HEX[s.color ?? ""] ?? "#D9D1C7",
      image: s.images[0] ?? "",
    })),
    skus: siblings.map((s) => s.sku ?? "").filter(Boolean),
  };
}

/**
 * Fetches a single product by ID (legacy — no variants).
 */
export async function getProductById(id: string): Promise<Product | null> {
  const all = await getProducts();
  return all.find((p) => p.id === id) ?? null;
}


// ── Write context (marca + pedido) ──────────────────────────────────────────

/**
 * Carmeli y Zoa comparten Apps Script y hoja. Cada escritura debe declarar
 * la marca y el orderId para que el backend pueda:
 *  - etiquetar la fila de «Ventas» con la marca correcta;
 *  - deduplicar reintentos del webhook/pago por orderId.
 */
export interface SheetWriteContext {
  orderId: string;
  brand: Brand;
}

function getAppsScriptUrl(): string {
  const url = process.env.APPS_SCRIPT_URL?.trim();
  if (!url) {
    throw new Error(
      "APPS_SCRIPT_URL no está configurada. Agrégala en Vercel → Settings → Environment Variables.",
    );
  }
  return url;
}

function parseJsonSafe(text: string): unknown {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function assertScriptOk(
  data: unknown,
  operation: "deductStock" | "logSale",
  body: string,
): void {
  if (!data || typeof data !== "object") return;
  const record = data as Record<string, unknown>;
  if (record.ok === false || record.success === false) {
    const detail =
      typeof record.error === "string" ? record.error : body.slice(0, 500);
    throw new Error(`[Carmeli] Apps Script ${operation} rejected: ${detail}`);
  }
}

// ── Write (Stock Deduction) ──────────────────────────────────────────────────

/**
 * Deducts stock via a Google Apps Script web app.
 * Lanza si APPS_SCRIPT_URL falta, si la respuesta HTTP no es 2xx o si el
 * script responde explícitamente `ok:false` / `success:false`.
 *
 * Payload al Apps Script:
 *   POST {
 *     orderId, brand,
 *     items: [{ id, size, quantity }]
 *   }
 */
export async function deductStock(
  items: CartItem[],
  context: SheetWriteContext,
): Promise<void> {
  const appsScriptUrl = getAppsScriptUrl();

  const payload = items.map((item) => ({
    id: item.product.id,
    size: item.size,
    quantity: item.quantity,
  }));

  const res = await fetch(appsScriptUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: context.orderId,
      brand: context.brand,
      items: payload,
    }),
  });

  const text = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(
      `[Carmeli] Stock deduction failed (${res.status}): ${text.slice(0, 500)}`,
    );
  }
  assertScriptOk(parseJsonSafe(text), "deductStock", text);
}

// ── Write (Sale Log) ─────────────────────────────────────────────────────────

export interface SaleRecord {
  orderId: string;
  date: string;           // ISO string
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  address: string;
  items: { name: string; sku: string; size: string; qty: number; price: number }[];
  total: number;
  subtotal?: number;
  discount?: number;
  shipping?: number;
  paymentMethod: string;
  status: string;
  vipCode?: string;
  couponCode?: string;
  /** Consentimiento LFPDPPP serializado (JSON) o "not_provided". */
  consent?: string;
  stockDeducted?: boolean;
  brand?: Brand;
}

/**
 * Logs a sale to the "Ventas" sheet tab via Google Apps Script.
 * Lanza si la escritura falla: un pedido cobrado no puede quedar sin registro
 * silenciosamente. El payload incluye orderId y brand para deduplicación.
 */
export async function logSale(
  sale: SaleRecord,
  context: SheetWriteContext,
): Promise<void> {
  const appsScriptUrl = getAppsScriptUrl();

  const record: SaleRecord = {
    ...sale,
    orderId: context.orderId,
    brand: context.brand,
  };

  const res = await fetch(appsScriptUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "logSale",
      orderId: context.orderId,
      brand: context.brand,
      sale: record,
    }),
  });

  const text = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(
      `[Carmeli] Sale log failed (${res.status}): ${text.slice(0, 500)}`,
    );
  }
  assertScriptOk(parseJsonSafe(text), "logSale", text);
}
