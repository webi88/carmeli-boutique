// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Basic Auth para /admin/*
//
//  Protege la administración interna (ventas físicas) con las variables
//  ADMIN_USER y ADMIN_PASSWORD. Si falta cualquiera de las dos, la ruta
//  responde 503 para no quedar abierta por accidente.
//
//  La comparación es timing-safe: se comparan los digests SHA-256 con una
//  comparación de tiempo constante, de modo que la longitud del secreto no
//  altera el tiempo de respuesta.
// ─────────────────────────────────────────────────────────────────────────────

import { NextResponse, type NextRequest } from "next/server";

const REALM = "Carmeli Admin";

/** Compara dos cadenas en tiempo constante usando SHA-256. */
async function secureCompare(value: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [valueHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(value)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);

  const a = new Uint8Array(valueHash);
  const b = new Uint8Array(expectedHash);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/** Decodifica `Authorization: Basic ...` sin asumir que el password no tiene `:`. */
function parseBasicAuth(header: string | null): {
  user: string;
  password: string;
} | null {
  if (!header) return null;

  const match = /^Basic\s+(.+)$/i.exec(header.trim());
  if (!match) return null;

  try {
    const binary = atob(match[1]);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;

    return {
      user: decoded.slice(0, separator),
      password: decoded.slice(separator + 1),
    };
  } catch {
    return null;
  }
}

function challenge(): NextResponse {
  return new NextResponse("Autenticación requerida.\n", {
    status: 401,
    headers: {
      "WWW-Authenticate": `Basic realm="${REALM}"`,
      "Cache-Control": "no-store",
    },
  });
}

function unavailable(): NextResponse {
  return new NextResponse(
    "Administración no configurada. Define ADMIN_USER y ADMIN_PASSWORD.\n",
    {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function middleware(request: NextRequest) {
  const adminUser = process.env.ADMIN_USER;
  const adminPassword = process.env.ADMIN_PASSWORD;

  // Fail closed: sin credenciales configuradas no se expone la administración.
  if (!adminUser || !adminPassword) {
    return unavailable();
  }

  const credentials = parseBasicAuth(request.headers.get("authorization"));
  if (!credentials) {
    return challenge();
  }

  // Se calculan ambas comparaciones aunque el usuario falle para no filtrar
  // por tiempo cuál de las dos credenciales es incorrecta.
  const [userMatches, passwordMatches] = await Promise.all([
    secureCompare(credentials.user, adminUser),
    secureCompare(credentials.password, adminPassword),
  ]);

  if (!userMatches || !passwordMatches) {
    return challenge();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
