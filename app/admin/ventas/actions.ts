"use server";

import { redirect } from "next/navigation";
import {
  registerPhysicalSale,
  type RegisterPhysicalSaleInput,
} from "@/lib/physicalSale";

const VALID_SIZES = new Set(["XS", "S", "M", "L", "LOV", "XL"]);

function redirectWithError(message: string): never {
  redirect(`/admin/ventas?error=${encodeURIComponent(message)}`);
}

/**
 * Server Action del formulario de venta física.
 *
 * El catálogo, las tallas y el stock se validan de nuevo en
 * `registerPhysicalSale`; aquí solo se valida la forma del formulario para
 * devolver mensajes claros sin llamar a la hoja.
 */
export async function registerPhysicalSaleAction(
  formData: FormData,
): Promise<void> {
  const productId = String(formData.get("productId") ?? "").trim();
  const size = String(formData.get("size") ?? "").trim().toUpperCase();
  const quantity = Number(formData.get("quantity"));
  const sellerNote = String(formData.get("note") ?? "").trim();

  if (!/^\d+$/.test(productId)) {
    redirectWithError("Ingresa un ID de producto válido (NUM, solo números).");
  }

  if (!VALID_SIZES.has(size)) {
    redirectWithError("Selecciona una talla válida.");
  }

  if (!Number.isInteger(quantity) || quantity <= 0) {
    redirectWithError("La cantidad debe ser un número entero mayor a cero.");
  }

  // `brand` forma parte del contrato compartido con Zoa. La versión actual de
  // la lib fija CARMELI internamente, pero se envía explícito para que el
  // payload siga siendo correcto si el contrato se amplía.
  const input: RegisterPhysicalSaleInput & { brand: "CARMELI" } = {
    items: [{ productId, size, quantity }],
    sellerNote: sellerNote.slice(0, 500),
    brand: "CARMELI",
  };

  let result;
  try {
    result = await registerPhysicalSale(input);
  } catch (error) {
    console.error("[admin/ventas] registerPhysicalSale failed:", error);
    redirectWithError(
      "No pudimos registrar la venta. Revisa la conexión con la hoja e intenta de nuevo.",
    );
  }

  if (!result.ok) {
    redirectWithError(result.error);
  }

  const params = new URLSearchParams({
    orderId: result.orderId,
    total: String(result.total),
    saleLogged: result.saleLogged ? "1" : "0",
  });

  if (result.warning) {
    params.set("warning", result.warning);
  }

  redirect(`/admin/ventas?${params.toString()}`);
}
