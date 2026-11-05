// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Desglose de precios del pedido (fuente única)
//
//  Server-safe y puro: sin React, sin I/O y sin dependencias de cliente.
//  Lo consume el backend (process-payment); el carrito replica la misma regla
//  para que el total mostrado y el cobrado coincidan.
//
//  Reglas:
//  - `subtotal` = suma de precio final × cantidad.
//  - `eligibleSubtotal` = solo piezas sin descuento propio (product.discount).
//  - `campaignDiscount` = % de la campaña activa sobre la base elegible.
//  - `legacyDiscount` = descuento en MXN ya validado en servidor (Apps Script).
//    Nunca se toma del cliente. No se acumula con campañas.
//  - `shipping` = regla de lib/shipping.ts sobre el subtotal ANTES del cupón.
//  - VIP (PROBADOR) cobra el depósito fijo y no cobra envío.
// ─────────────────────────────────────────────────────────────────────────────

import type { CartItem } from "./types";
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FLAT } from "./shipping";
import {
  getCarmeliNow,
  getPromoByCode,
  isPromoActive,
  type Promo,
} from "./promotions";

export const VIP_CODE = "PROBADOR";
export const VIP_DEPOSIT_AMOUNT = 300; // MXN

export interface OrderBreakdown {
  subtotal: number;
  eligibleSubtotal: number;
  campaignDiscount: number;
  legacyDiscount: number;
  /** Descuento total aplicado (campaña + legacy, sin acumular). */
  discount: number;
  shipping: number;
  total: number;
  isVip: boolean;
  /** Campaña aplicada (solo si el código existe y está dentro de su ventana). */
  promo?: Promo;
}

export interface OrderBreakdownOptions {
  /** Código de campaña; se ignora si no está activo o no existe. */
  promoCode?: string;
  /** Código VIP; `PROBADOR` activa el depósito fijo de $300. */
  vipCode?: string;
  /** Descuento legacy ya validado en servidor, en MXN. */
  legacyDiscount?: number;
  /** Fecha de evaluación (America/Mexico_City); por defecto, el reloj real. */
  now?: Date;
}

/** ¿La pieza ya tiene un descuento propio en el catálogo (columna N)? */
function hasOwnDiscount(item: CartItem): boolean {
  return (item.product.discount ?? 0) > 0;
}

function roundMoney(value: number): number {
  return Math.round(value);
}

/**
 * Recalcula el pedido completo a partir del catálogo vigente.
 * El `total` que envía el cliente NUNCA se usa aquí.
 */
export function getOrderBreakdown(
  items: CartItem[],
  opts: OrderBreakdownOptions = {},
): OrderBreakdown {
  const subtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0,
  );

  const eligibleSubtotal = items.reduce(
    (sum, item) =>
      hasOwnDiscount(item) ? sum : sum + item.product.price * item.quantity,
    0,
  );

  const now = opts.now ?? getCarmeliNow();
  const requestedPromo = opts.promoCode
    ? getPromoByCode(opts.promoCode)
    : undefined;
  const promo =
    requestedPromo && isPromoActive(requestedPromo, now)
      ? requestedPromo
      : undefined;

  // Todas las campañas actuales excluyen piezas rebajadas; el campo se respeta
  // por si una campaña futura decide aplicar sobre todo el carrito.
  const campaignBase =
    promo && promo.excludeDiscounted === false ? subtotal : eligibleSubtotal;
  const campaignDiscount = promo
    ? roundMoney((campaignBase * promo.discount) / 100)
    : 0;

  const isVip =
    (opts.vipCode ?? "").trim().toUpperCase() === VIP_CODE;

  // Un pedido VIP cobra el depósito fijo: no acumula campañas ni cupones.
  const legacyDiscount =
    isVip || promo
      ? 0
      : Math.min(
          subtotal,
          Math.max(0, roundMoney(Number(opts.legacyDiscount) || 0)),
        );

  const discount = Math.min(subtotal, campaignDiscount + legacyDiscount);
  const shipping = isVip
    ? 0
    : subtotal >= FREE_SHIPPING_THRESHOLD
      ? 0
      : SHIPPING_FLAT;
  const total = isVip
    ? VIP_DEPOSIT_AMOUNT
    : subtotal - discount + shipping;

  return {
    subtotal,
    eligibleSubtotal,
    campaignDiscount,
    legacyDiscount,
    discount,
    shipping,
    total,
    isVip,
    promo,
  };
}

/**
 * Tolerancia de 1 MXN entre el total mostrado y el recalculado.
 * Se usa en process-payment para responder 409 cuando el cliente manipuló
 * el total o el catálogo cambió.
 */
export function clientTotalMatches(
  clientTotal: number,
  authoritativeTotal: number,
  tolerance = 1,
): boolean {
  return (
    Number.isFinite(clientTotal) &&
    Number.isFinite(authoritativeTotal) &&
    Math.abs(clientTotal - authoritativeTotal) <= tolerance
  );
}
