// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Zustand Cart Store
//  Manages: cart items, VIP code, drawer visibility, drawer view, shipping & total logic.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartItem, Product, Size } from "@/lib/types";
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FLAT } from "@/lib/shipping";

const VIP_CODE = "PROBADOR";
const VIP_DEPOSIT_AMOUNT = 300; // MXN

type DrawerView = "cart" | "checkout";
/** "eligible" excluye piezas con descuento propio (campañas). */
export type CouponScope = "all" | "eligible";

interface CartState {
  // ── Data ──────────────────────────────────────────────────────────────────
  items: CartItem[];
  vipCode: string;
  /**
   * Valor del cupón. La unidad depende de `couponType`:
   * - "porcentaje": porcentaje (0–100)
   * - "fijo": monto en MXN
   * - "interno": se ignora (siempre 0)
   */
  couponDiscount: number;
  couponType: string;       // "porcentaje" | "fijo" | "interno" | ""
  /** "eligible" excluye piezas con descuento propio (campañas). */
  couponScope: CouponScope;
  isOpen: boolean;
  drawerView: DrawerView;

  // ── Computed helpers ────────────────────────────────────────────────────────
  subtotal: () => number;
  shipping: () => number;
  total: () => number;
  discountAmount: () => number;
  isVip: () => boolean;
  itemCount: () => number;

  // ── Actions ────────────────────────────────────────────────────────────────
  addItem: (product: Product, size: Size) => void;
  removeItem: (productId: string, size: Size) => void;
  updateQuantity: (productId: string, size: Size, quantity: number) => void;
  setVipCode: (code: string) => void;
  /**
   * Guarda el cupón aplicado.
   *
   * La unidad de `value` depende de `type`:
   * - "porcentaje": porcentaje (0–100)
   * - "fijo": monto en MXN (se capa al subtotal elegible)
   * - "interno": no genera descuento (flujo VENDIDO / venta física)
   */
  setCouponDiscount: (value: number, type: string, scope?: CouponScope) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
  setDrawerView: (view: DrawerView) => void;
  /** Add item to cart, open drawer, and immediately jump to checkout view */
  openCartAtCheckout: (product: Product, size: Size) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      vipCode: "",
      couponDiscount: 0,
      couponType: "",
      couponScope: "all",
      isOpen: false,
      drawerView: "cart",

      // ── Computed ────────────────────────────────────────────────────────────
      subtotal: () =>
        get().items.reduce(
          (sum, item) => sum + item.product.price * item.quantity,
          0
        ),

      shipping: () => {
        const sub = get().subtotal();
        return sub >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FLAT;
      },

      discountAmount: () => {
        const state = get();
        const value = state.couponDiscount;
        if (!Number.isFinite(value) || value <= 0) return 0;
        // VENDIDO (interno) no lleva descuento: solo identifica la venta.
        if (state.couponType === "interno") return 0;

        // Las campañas aplican solo a piezas sin descuento propio; los
        // cupones legacy conservan la base completa ("all").
        const base =
          state.couponScope === "eligible"
            ? state.items.reduce(
                (sum, item) =>
                  (item.product.discount ?? 0) > 0
                    ? sum
                    : sum + item.product.price * item.quantity,
                0
              )
            : state.subtotal();

        if (base <= 0) return 0;

        // `fijo` = monto en MXN. Nunca puede superar la base elegible.
        if (state.couponType === "fijo") {
          return Math.min(base, Math.max(0, Math.round(value)));
        }

        // `porcentaje` = 15 significa 15 %.
        if (state.couponType === "porcentaje") {
          const pct = Math.min(100, Math.max(0, value));
          return Math.min(base, Math.round((base * pct) / 100));
        }

        // Tipo desconocido: no aplicar descuento (fail closed).
        return 0;
      },

      total: () => {
        if (get().isVip()) return VIP_DEPOSIT_AMOUNT;
        const sub  = get().subtotal();
        const disc = get().discountAmount();
        return (sub - disc) + get().shipping();
      },

      isVip: () =>
        get().vipCode.trim().toUpperCase() === VIP_CODE,

      itemCount: () =>
        get().items.reduce((sum, item) => sum + item.quantity, 0),

      // ── Actions ─────────────────────────────────────────────────────────────
      addItem: (product, size) => {
        set((state) => {
          const stockAvailable = product.stock?.[size] ?? 0;
          const existing = state.items.find(
            (i) => i.product.id === product.id && i.size === size
          );
          if (existing) {
            // Don't exceed stock
            if (existing.quantity >= stockAvailable) return state;
            return {
              items: state.items.map((i) =>
                i.product.id === product.id && i.size === size
                  ? { ...i, quantity: i.quantity + 1 }
                  : i
              ),
            };
          }
          if (stockAvailable <= 0) return state;  // out of stock
          return { items: [...state.items, { product, size, quantity: 1 }] };
        });
      },

      removeItem: (productId, size) => {
        set((state) => ({
          items: state.items.filter(
            (i) => !(i.product.id === productId && i.size === size)
          ),
        }));
      },

      updateQuantity: (productId, size, quantity) => {
        if (quantity <= 0) {
          get().removeItem(productId, size);
          return;
        }
        set((state) => {
          const item = state.items.find(
            (i) => i.product.id === productId && i.size === size
          );
          // Cap at stock
          const maxQty = item ? (item.product.stock?.[size as keyof typeof item.product.stock] ?? quantity) : quantity;
          const capped = Math.min(quantity, maxQty);
          return {
            items: state.items.map((i) =>
              i.product.id === productId && i.size === size
                ? { ...i, quantity: capped }
                : i
            ),
          };
        });
      },

      setVipCode: (code) => set({ vipCode: code }),
      setCouponDiscount: (value, type, scope = "all") =>
        set({
          // `value` se interpreta según `type` (ver JSDoc de la interfaz).
          couponDiscount: Number.isFinite(value) ? value : 0,
          couponType: type,
          couponScope: scope,
        }),

      clearCart: () =>
        set({
          items: [],
          vipCode: "",
          couponDiscount: 0,
          couponType: "",
          couponScope: "all",
        }),

      openCart: () => set({ isOpen: true, drawerView: "cart" }),
      closeCart: () => set({ isOpen: false }),
      setDrawerView: (view) => set({ drawerView: view }),

      /** Comprar Ahora: add item, open drawer, jump directly to checkout */
      openCartAtCheckout: (product, size) => {
        get().addItem(product, size);
        set({ isOpen: true, drawerView: "checkout" });
      },
    }),
    {
      name: "carmeli-cart",
      // Only persist items, vipCode and coupon — not UI state.
      // Carritos anteriores sin `couponScope` toman el default "all" al
      // fusionarse con el estado inicial de Zustand.
      partialize: (state) => ({
        items: state.items,
        vipCode: state.vipCode,
        couponDiscount: state.couponDiscount,
        couponType: state.couponType,
        couponScope: state.couponScope,
      }),
    }
  )
);
