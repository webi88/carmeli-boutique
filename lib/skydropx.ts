// ─────────────────────────────────────────────────────────────────────────────
//  lib/skydropx.ts
//  Skydropx Pro API — OAuth2 + quotation + shipment creation.
//  Based on official docs: https://app.skydropx.com/mx/es-MX/api-docs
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

// ── Origin address for quotations ─────────────────────────────────────────────
function getOriginQuotationAddress() {
  return {
    country_code: "MX",
    postal_code:  process.env.SKYDROPX_PICKUP_ZIP      ?? "52764",
    area_level1:  process.env.SKYDROPX_PICKUP_STATE    ?? "Estado de México",
    area_level2:  process.env.SKYDROPX_PICKUP_CITY     ?? "Huixquilucan",
    area_level3:  process.env.SKYDROPX_PICKUP_COLONIA  ?? "Jesús del Monte",
  };
}

// ── Origin address for shipments (needs full contact info) ────────────────────
function getOriginShipmentAddress() {
  const street  = process.env.SKYDROPX_PICKUP_STREET    ?? "Avenida Deportivo";
  const number  = process.env.SKYDROPX_PICKUP_NUMBER    ?? "1";
  const apt     = process.env.SKYDROPX_PICKUP_APARTMENT ?? "Casa 11";
  const colonia = process.env.SKYDROPX_PICKUP_COLONIA   ?? "Jesús del Monte";
  return {
    name:    process.env.SKYDROPX_PICKUP_NAME ?? "Carmeli Boutique",
    company: "Carmeli Boutique",
    street1: `${street} #${number}`,
    street2: apt ? `Int. ${apt}` : "",
    phone:   process.env.SKYDROPX_PICKUP_PHONE ?? "5521068191",
    email:   "hola@carmeli.mx",
    reference: [apt, colonia].filter(Boolean).join(", "),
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

// ── Standard parcel for clothing (40×40×30 cm, ~1.5 kg for 3-4 prendas) ──────
const PARCEL = {
  weight:        1.5,
  height:        30,
  width:         40,
  length:        40,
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
 * Creates a Skydropx shipment:
 * 1. Gets OAuth token
 * 2. Creates a quotation using postal_code / area_level fields (Pro API format)
 * 3. Polls for rates until is_completed = true
 * 4. Creates the shipment with the cheapest rate
 */
export async function createSkydropxShipment(
  destination: CustomerAddress,
  orderRef?: string,
): Promise<SkydropxShipmentResult> {
  const token = await getBearerToken();

  const headers = {
    "Content-Type":  "application/json",
    "Authorization": `Bearer ${token}`,
  };

  // ── 1. Create quotation (Pro API format) ──────────────────────────────────
  //    Requires: quotation wrapper, postal_code, area_level1/2/3, parcels[]
  const originQ = getOriginQuotationAddress();

  const quotationBody = {
    quotation: {
      address_from: originQ,
      address_to: {
        country_code: "MX",
        postal_code:  destination.zip,
        area_level1:  destination.state,
        area_level2:  destination.city,
        area_level3:  destination.colonia || "Centro",
      },
      parcels: [PARCEL],
    },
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

  const quotData = await quotRes.json() as {
    id: string;
    is_completed: boolean;
    rates: Array<{
      id: string;
      status: string;
      total: string;
      amount: string;
      provider_name: string;
      provider_service_name: string;
      days: number;
    }>;
  };

  console.log(`[Skydropx] Quotation created: id=${quotData.id}, is_completed=${quotData.is_completed}`);

  // ── 2. Poll for rates until is_completed = true (max ~10s) ────────────────
  let quotResult = quotData;
  if (!quotResult.is_completed) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      const pollRes = await fetch(`${BASE}/api/v1/quotations/${quotResult.id}`, { headers });
      quotResult = await pollRes.json() as typeof quotData;
      console.log(`[Skydropx] Poll attempt ${attempt + 1}: is_completed=${quotResult.is_completed}, rates=${quotResult.rates?.length ?? 0}`);
      if (quotResult.is_completed) break;
    }
  }

  // Filter only successful rates
  const availableRates = (quotResult.rates ?? []).filter(
    (r) => r.status === "approved" || r.status === "price_found_internal" || r.status === "price_found_external"
  );

  console.log(`[Skydropx] Available rates: ${availableRates.length} of ${quotResult.rates?.length ?? 0}`);

  if (!availableRates.length) {
    console.error("[Skydropx] All rates:", JSON.stringify(quotResult.rates, null, 2));
    throw new Error("Skydropx: no approved rates returned");
  }

  // ── 3. Select the cheapest rate ───────────────────────────────────────────
  const cheapest = availableRates.sort(
    (a, b) => parseFloat(a.total) - parseFloat(b.total)
  )[0];

  console.log(`[Skydropx] Cheapest rate: ${cheapest.provider_name} / ${cheapest.provider_service_name} — $${cheapest.total} (${cheapest.days} days)`);

  // ── 4. Create shipment ────────────────────────────────────────────────────
  const originS = getOriginShipmentAddress();
  const destStreet = [
    destination.street,
    destination.numExterior ? `#${destination.numExterior}` : "",
  ].filter(Boolean).join(" ");

  const shipBody = {
    rate_id: cheapest.id,
    address_from: originS,
    address_to: {
      name:      destination.fullName,
      street1:   destStreet,
      street2:   destination.numInterior ? `Int. ${destination.numInterior}` : "",
      phone:     destination.phone,
      email:     destination.email,
      reference: [
        destination.numInterior ? `Int. ${destination.numInterior}` : "",
        destination.colonia,
      ].filter(Boolean).join(", ") || destination.city || "N/A",
    },
    label_format: "pdf",
    consignment_note: "53101600",  // SAT ClaveProdServ: Ropa/Prendas de vestir
    consignment_note_packaging_code: "4G",  // Caja de cartón corrugado
    package_type:     "4G",        // UN code: caja de cartón corrugado
    ...(orderRef ? { reference: orderRef } : {}),
  };

  // Wrap in "shipment" object as required by the Pro API
  const wrappedShipBody = { shipment: shipBody };

  console.log("[Skydropx] Shipment body:", JSON.stringify(wrappedShipBody, null, 2));

  const shipRes = await fetch(`${BASE}/api/v1/shipments`, {
    method:  "POST",
    headers,
    body:    JSON.stringify(wrappedShipBody),
  });

  if (!shipRes.ok) {
    const err = await shipRes.text();
    console.error(`[Skydropx] Shipment creation failed — status: ${shipRes.status}, body: ${err}`);
    throw new Error(`Skydropx shipment error (${shipRes.status}): ${err}`);
  }

  const shipData = await shipRes.json() as Record<string, unknown>;
  console.log("[Skydropx] Shipment created successfully:", JSON.stringify(shipData).slice(0, 500));

  // Extract tracking info — response shape may vary
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = shipData as any;
  const trackingNumber = d?.data?.attributes?.tracking_number
                      ?? d?.tracking_number
                      ?? d?.data?.tracking_number
                      ?? null;
  const labelUrl       = d?.data?.attributes?.label_url
                      ?? d?.label_url
                      ?? d?.data?.label_url
                      ?? null;

  return {
    trackingNumber,
    labelUrl,
    carrier:     cheapest.provider_name,
    service:     cheapest.provider_service_name,
    cost:        parseFloat(cheapest.total),
    rawShipment: shipData,
  };
}
