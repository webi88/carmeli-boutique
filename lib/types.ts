// ─────────────────────────────────────────────
//  Carmeli — Shared TypeScript Interfaces
// ─────────────────────────────────────────────

export type Size = "S" | "M" | "L" | "XL";

export interface Product {
  id: string;
  name: string;
  price: number;          // MXN
  originalPrice?: number; // Si hay descuento, precio original
  category: string;
  collection: string;
  images: string[];       // [Image_1, Image_2, Image_3, Image_4] (Cloudinary URLs)
  stock: Record<Size, number>;
  colors?: string[];      // Colores disponibles en hex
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
