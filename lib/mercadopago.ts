// ─────────────────────────────────────────────────
//  Carmeli — MercadoPago SDK Initialization
// ─────────────────────────────────────────────────

import { MercadoPagoConfig } from "mercadopago";

const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;

if (!accessToken) {
  // Warn at module load — don't crash at build time
  console.warn("⚠️  MERCADOPAGO_ACCESS_TOKEN is not set. Payment routes will fail.");
}

/**
 * Singleton MercadoPago config instance.
 * Import this wherever you need MP clients (Preference, Payment, etc.).
 */
export const mpClient = new MercadoPagoConfig({
  accessToken: accessToken ?? "",
  options: {
    timeout: 5000,
  },
});
