// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Google Sheets API Utility
//  Auth: Google Service Account (JSON key stored in GOOGLE_SERVICE_ACCOUNT_KEY)
//
//  Sheet column layout (row 1 = headers):
//  A: ID | B: Name | C: Price | D: Category | E: Collection
//  F: Image_1 | G: Image_2 | H: Image_3 | I: Image_4
//  J: Stock_S | K: Stock_M | L: Stock_L | M: Stock_XL
// ─────────────────────────────────────────────────────────────────────────────

import { google } from "googleapis";
import type { CartItem, Product } from "./types";

const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID!;
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME ?? "Inventario";
const DATA_RANGE = `${SHEET_NAME}!A2:M`; // skip header row

// ── Auth ────────────────────────────────────────────────────────────────────

function getAuth() {
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!rawKey) throw new Error("Missing GOOGLE_SERVICE_ACCOUNT_KEY env var");

  const credentials = JSON.parse(rawKey) as {
    client_email: string;
    private_key: string;
  };

  return new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

// ── Read ─────────────────────────────────────────────────────────────────────

/**
 * Fetches all products from the Google Sheet.
 * Call this server-side only (API routes / Server Components).
 */
export async function getProducts(): Promise<Product[]> {
  const auth = getAuth();
  const sheets = google.sheets({ version: "v4", auth });

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: DATA_RANGE,
  });

  const rows = response.data.values ?? [];

  return rows
    .filter((row) => row[0]) // skip empty rows
    .map((row): Product => {
      const toNum = (val: string | undefined) =>
        val ? parseInt(val, 10) || 0 : 0;

      return {
        id: String(row[0] ?? "").trim(),
        name: String(row[1] ?? "").trim(),
        price: parseFloat(String(row[2] ?? "0")) || 0,
        category: String(row[3] ?? "").trim(),
        collection: String(row[4] ?? "").trim(),
        images: [row[5], row[6], row[7], row[8]].filter(Boolean) as string[],
        stock: {
          S: toNum(row[9]),
          M: toNum(row[10]),
          L: toNum(row[11]),
          XL: toNum(row[12]),
        },
      };
    })
    // Filter out products with zero stock across ALL sizes
    .filter((p) => p.stock.S + p.stock.M + p.stock.L + p.stock.XL > 0);
}

/**
 * Fetches a single product by ID.
 */
export async function getProductById(id: string): Promise<Product | null> {
  const all = await getProducts();
  return all.find((p) => p.id === id) ?? null;
}

// ── Write ─────────────────────────────────────────────────────────────────────

/**
 * Deducts stock for each CartItem from the Google Sheet.
 * Used in the MercadoPago webhook after a successful payment.
 *
 * Strategy: Read all rows, find each product row by ID (column A),
 * then batch-update only the relevant stock cells.
 */
export async function deductStock(items: CartItem[]): Promise<void> {
  const auth = getAuth();
  const sheets = google.sheets({ version: "v4", auth });

  // 1. Read all rows to find row indices
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: DATA_RANGE,
  });

  const rows = response.data.values ?? [];

  // Map: size → column letter offset from A (J=9, K=10, L=11, M=12) → 0-indexed
  const sizeColIndex: Record<string, number> = {
    S: 9,
    M: 10,
    L: 11,
    XL: 12,
  };

  // Build batch update requests
  const valueRanges: {
    range: string;
    values: (string | number)[][];
  }[] = [];

  for (const cartItem of items) {
    const rowIndex = rows.findIndex((r) => String(r[0]).trim() === cartItem.product.id);
    if (rowIndex === -1) continue; // product not found — skip

    const sheetRowNumber = rowIndex + 2; // +2 because data starts at row 2
    const colIndex = sizeColIndex[cartItem.size];
    const currentStock = parseInt(String(rows[rowIndex][colIndex] ?? "0"), 10) || 0;
    const newStock = Math.max(0, currentStock - cartItem.quantity);

    // Convert column index to letter (A=1, B=2 … J=10)
    const colLetter = String.fromCharCode(64 + colIndex + 1); // 0-indexed → 1-indexed
    const cellRange = `${SHEET_NAME}!${colLetter}${sheetRowNumber}`;

    valueRanges.push({ range: cellRange, values: [[newStock]] });
  }

  if (valueRanges.length === 0) return;

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      valueInputOption: "RAW",
      data: valueRanges,
    },
  });
}
