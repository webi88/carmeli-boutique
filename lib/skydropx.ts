// ─────────────────────────────────────────────────────────────────────────────
//  lib/skydropx.ts
//  Skydropx API integration — OAuth2 token + automatic shipment creation.
//  Pickup address lives ONLY in environment variables (never in the UI).
// ─────────────────────────────────────────────────────────────────────────────

const BASE = "https://api-pro.skydropx.com";

// ── Token cache (valid 2h) ────────────────────────────────────────────────────
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

async function getBearerToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }

  const clientId     = (process.env.SKYDROPX_API_KEY    ?? "").trim();
  const clientSecret = (process.env.SKYDROPX_API_SECRET ?? "").trim();

  if (!clientId || !clientSecret) {
    throw new Error("Skydropx credentials not set in environment variables");
  }

  console.log(`[Skydropx] Using client_id: ${clientId.slice(0, 8)}... (len=${clientId.length})`);

  const res = await fetch(`${BASE}/api/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type:    "client_credentials",
      client_id:     clientId,
      client_secret: clientSecret,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error(`[Skydropx] Token request failed — status: ${res.status}, body: ${err}`);
    throw new Error(`Skydropx token error (${res.status}): ${err}`);
  }

  const data = await res.json() as { access_token: string; expires_in: number };
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + data.expires_in * 1000;
  return cachedToken;
}

// ── Origin address ─────────────────────────────────────────────────────────────────
function getOriginAddress() {
  const street    = process.env.SKYDROPX_PICKUP_STREET    ?? "Avenida Deportivo";
  const number    = process.env.SKYDROPX_PICKUP_NUMBER    ?? "1";
  const apartment = process.env.SKYDROPX_PICKUP_APARTMENT ?? "Casa 11";
  const colonia   = process.env.SKYDROPX_PICKUP_COLONIA   ?? "Jes\u00fas del Monte";
  // address2 combina interior + colonia (ej: "Casa 11, Jes\u00fas del Monte")
  const address2  = [apartment, colonia].filter(Boolean).join(", ");
  return {
    name:    process.env.SKYDROPX_PICKUP_NAME  ?? "Carmeli Boutique",
    company: "Carmeli Boutique",
    address1: `${street} #${number}`,
    address2,
    city:     process.env.SKYDROPX_PICKUP_CITY  ?? "Huixquilucan",
    province: process.env.SKYDROPX_PICKUP_STATE ?? "Estado de M\u00e9xico",
    zip:      process.env.SKYDROPX_PICKUP_ZIP   ?? "52764",
    country:  "MX",
    phone:    process.env.SKYDROPX_PICKUP_PHONE ?? "5500000000",
    email:    "hola@carmeli.mx",
  };
}

export interface CustomerAddress {
  fullName:    string;
  street:      string;
  numExterior: string;
  numInterior: string;
  colonia:     string;
  city:        string;
  state:       string;
  zip:         string;
  phone:       string;
  email:       string;
}

// ── Standard parcel for clothing (40×40×30 cm, ~1.5 kg for 3-4 prendas) ───────────────
const PARCEL = {
  weight:        1.5,   // kg  — promedio 3-4 prendas
  height:        30,    // cm
  width:         40,    // cm
  length:        40,    // cm
  mass_unit:     "KG",
  distance_unit: "CM",
};

interface SkydropxShipmentResult {
  trackingNumber: string | null;
  labelUrl:       string | null;
  carrier:        string | null;
  service:        string | null;
  cost:           number | null;
  rawShipment:    unknown;
}

/**
 * Creates a Skydropx shipment automatically:
 * 1. Gets OAuth token
 * 2. Creates a quotation (origin → destination)
 * 3. Polls for the cheapest available rate
 * 4. Creates the shipment
 * Returns tracking info.
 */
export async function createSkydropxShipment(
  destination: CustomerAddress,
  orderRef?: string,
): Promise<SkydropxShipmentResult> {
  const token  = await getBearerToken();
  const origin = getOriginAddress();

  const headers = {
    "Content-Type":  "application/json",
    "Authorization": `Bearer ${token}`,
  };

  // ── 1. Create quotation ───────────────────────────────────────────────────
  const quotationBody = {
    address_from: {
      name:         origin.name,
      company:      origin.company,
      address1:     origin.address1,
      address2:     origin.address2,
      city:         origin.city,
      province:     origin.province,
      zip:          origin.zip,
      country:      origin.country,
      phone:        origin.phone,
      email:        origin.email,
    },
    address_to: {
      name:    destination.fullName,
      address1: [
        destination.street,
        destination.numExterior ? `#${destination.numExterior}` : "",
        destination.numInterior ? `Int. ${destination.numInterior}` : "",
      ].filter(Boolean).join(" "),
      address2: destination.colonia,
      city:     destination.city,
      province: destination.state,
      zip:      destination.zip,
      country:  "MX",
      phone:    destination.phone,
      email:    destination.email,
    },
    parcel: PARCEL,
  };

  console.log("[Skydropx] Quotation body:", JSON.stringify(quotationBody, null, 2));

  const quotRes = await fetch(`${BASE}/api/v1/quotations`, {
    method:  "POST",
    headers,
    body:    JSON.stringify(quotationBody),
  });

  if (!quotRes.ok) {
    const err = await quotRes.text();
    console.error(`[Skydropx] Quotation failed — status: ${quotRes.status}, body: ${err}`);
    throw new Error(`Skydropx quotation error (${quotRes.status}): ${err}`);
  }

  const quotData = await quotRes.json() as { data: { id: string; attributes: { is_completed: boolean } } };
  const quotationId = quotData.data.id;

  // ── 2. Poll for rates until is_completed = true (max 10s) ────────────────
  let rates: { id: string; attributes: { total_price: string; carrier_name: string; service_name: string } }[] = [];
  for (let attempt = 0; attempt < 5; attempt++) {
    await new Promise((r) => setTimeout(r, 2000)); // wait 2s

    const rateRes = await fetch(`${BASE}/api/v1/quotations/${quotationId}`, { headers });
    const rateData = await rateRes.json() as {
      data: { attributes: { is_completed: boolean } };
      included: typeof rates;
    };

    if (rateData.data?.attributes?.is_completed) {
      rates = rateData.included ?? [];
      break;
    }
  }

  if (!rates.length) {
    throw new Error("Skydropx: no rates returned after polling");
  }

  // ── 3. Select the cheapest rate ───────────────────────────────────────────
  const cheapest = rates.sort(
    (a, b) => parseFloat(a.attributes.total_price) - parseFloat(b.attributes.total_price)
  )[0];

  // ── 4. Create shipment ────────────────────────────────────────────────────
  const shipBody = {
    quotation_id: quotationId,
    rate_id:      cheapest.id,
    ...(orderRef ? { reference: orderRef } : {}),
  };

  const shipRes = await fetch(`${BASE}/api/v1/shipments`, {
    method:  "POST",
    headers,
    body:    JSON.stringify(shipBody),
  });

  if (!shipRes.ok) {
    const err = await shipRes.text();
    throw new Error(`Skydropx shipment creation error: ${err}`);
  }

  const shipData = await shipRes.json() as {
    data: {
      attributes: {
        tracking_number?: string;
        label_url?:      string;
        carrier_name?:   string;
        service_name?:   string;
        total_price?:    number;
      };
    };
  };

  const attrs = shipData.data?.attributes ?? {};

  return {
    trackingNumber: attrs.tracking_number ?? null,
    labelUrl:       attrs.label_url       ?? null,
    carrier:        attrs.carrier_name    ?? cheapest.attributes.carrier_name,
    service:        attrs.service_name    ?? cheapest.attributes.service_name,
    cost:           attrs.total_price     ?? parseFloat(cheapest.attributes.total_price),
    rawShipment:    shipData,
  };
}
