// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Constantes de envío (fuente única de verdad)
//
//  Las importan tanto código cliente (carrito/checkout) como servidor (API).
//
//  Carmeli NO usa el código de envío gratis «ENTREAMIGAS» de Zoa: ese código
//  pertenece al flujo de Zoa y no está validado ni promocionado en Carmeli.
//  Por eso este módulo solo expone las constantes base. Si el negocio decide
//  adoptar un código equivalente, se agrega aquí y se valida en servidor.
// ─────────────────────────────────────────────────────────────────────────────

export const SHIPPING_FLAT = 150; // MXN
export const FREE_SHIPPING_THRESHOLD = 3000; // MXN (sobre el subtotal antes de cupones)
