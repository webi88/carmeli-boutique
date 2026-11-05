// ─────────────────────────────────────────────
//  Carmeli — Shared TypeScript Interfaces
// ─────────────────────────────────────────────

// Tallas disponibles — incluye LOV (Love Size) de las marcas del sheet
export type Size = "XS" | "S" | "M" | "L" | "LOV" | "XL";

/**
 * Marca dueña del pedido. Carmeli y Zoa comparten hoja/Apps Script,
 * así que cada escritura debe identificar a qué marca pertenece.
 */
export type Brand = "CARMELI" | "ZOA";

/** Consentimiento capturado en checkout (Aviso de Privacidad + Términos). */
export interface ConsentRecord {
  privacy: boolean;
  terms: boolean;
  acceptedAt: string;
}

export interface ProductVariant {
  id: string;
  color: string;
  hex: string;
  image: string;       // Primer imagen de esa variante
}

export interface Product {
  id: string;           // Siempre el NUM (número de fila en el sheet) — único garantizado
  sku?: string;         // SKU del sheet — solo para display, no para rutas
  name: string;
  description?: string; // Columna D del sheet
  brand?: string;       // Columna E: MARCA (Cielo, DOUBLE ZERO, HYFVE, etc.)
  price: number;        // Precio final al público (con descuento aplicado si hay)
  originalPrice?: number; // Precio tachado (cuando hay descuento > 0)
  discount?: number;    // % de descuento (columna N)
  category: string;     // Columna O: CATEGORÍA
  collection: string;   // Columna P: COLECCIÓN
  color?: string;       // Columna L: COLOR (nombre del color)
  images: string[];     // [Q, R, S, T] — URLs de Cloudinary
  stock: Record<Size, number>;
  variants?: ProductVariant[]; // Otros colores del mismo producto
  skus?: string[];      // Todos los SKUs de las variantes (para búsqueda)
}

export interface CartItem {
  product: Product;
  size: Size;
  quantity: number;
}

export interface CheckoutBody {
  items: CartItem[];
  vipCode?: string;
  buyerEmail?: string;
}

export interface MercadoPagoPreferenceResponse {
  preferenceId: string;
  initPoint: string;       // Live checkout URL
  sandboxInitPoint: string;
}

export interface WebhookPayload {
  action: string;          // e.g. "payment.created"
  api_version: string;
  data: { id: string };
  date_created: string;
  id: number;
  live_mode: boolean;
  type: string;            // e.g. "payment"
  user_id: string;
}
