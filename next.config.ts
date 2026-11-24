import type { NextConfig } from "next";

// ── MercadoPago Public Key ───────────────────────────────────────────────────
// Se acepta cualquiera de los dos nombres, pero solo si el valor tiene el
// prefijo de una Public Key real (`APP_USR-` producción / `TEST-` pruebas).
// Los Application IDs (UUID) y valores vacíos se descartan para que el Brick
// muestre el error explícito en lugar de fallar en silencio.
const MP_PUBLIC_KEY_CANDIDATES = [
  process.env.NEXT_PUBLIC_MP_PUBLIC_KEY,
  process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY,
];

const mercadopagoPublicKey =
  MP_PUBLIC_KEY_CANDIDATES.find(
    (key) => key?.startsWith("APP_USR-") || key?.startsWith("TEST-"),
  ) ?? "";

if (!mercadopagoPublicKey) {
  console.error(
    "[next.config] MercadoPago Public Key inválida o ausente. " +
      "Define NEXT_PUBLIC_MP_PUBLIC_KEY (o NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY) " +
      "con una Public Key real que empiece por APP_USR- o TEST-. " +
      "El Brick de /checkout mostrará un error hasta corregirla y redeployar.",
  );
}

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
      {
        // Fallback for Unsplash demo images
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
  },
  // Expose only public env vars to the browser. Ambos nombres reciben la misma
  // llave válida resuelta para que cualquier consumidor funcione.
  env: {
    NEXT_PUBLIC_MP_PUBLIC_KEY: mercadopagoPublicKey,
    NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY: mercadopagoPublicKey,
  },
};

export default nextConfig;
