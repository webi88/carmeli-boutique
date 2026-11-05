import type { Metadata } from "next";
import { registerPhysicalSaleAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ventas físicas",
  robots: { index: false, follow: false },
};

const SIZES = ["XS", "S", "M", "L", "LOV", "XL"] as const;

const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 0,
});

function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const inputClass =
  "w-full rounded-md border border-[var(--color-stone-200)] bg-white px-3 py-2.5 font-sans text-sm text-[var(--color-charcoal)] placeholder:text-[var(--color-stone-400)] transition-colors focus:border-[var(--color-gold)] focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)]/30";

const labelClass =
  "mb-1.5 block font-sans text-[10px] uppercase tracking-[0.15em] text-[var(--color-stone-600)]";

interface AdminVentasPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminVentasPage({
  searchParams,
}: AdminVentasPageProps) {
  const params = await searchParams;

  const error = firstParam(params.error);
  const orderId = firstParam(params.orderId)?.trim();
  const totalRaw = firstParam(params.total);
  const total = Number(totalRaw);
  const saleLogged = firstParam(params.saleLogged) !== "0";
  const warning = firstParam(params.warning);

  const hasSuccess =
    !error &&
    Boolean(orderId) &&
    totalRaw !== undefined &&
    totalRaw.trim() !== "" &&
    Number.isFinite(total);

  return (
    <div className="min-h-screen bg-[var(--color-cream)] px-5 pb-16 pt-28">
      <div className="mx-auto w-full max-w-xl">
        <p className="font-sans text-[10px] uppercase tracking-[0.3em] text-[var(--color-stone-400)]">
          Carmeli · Administración
        </p>
        <h1 className="mt-2 font-serif text-3xl text-[var(--color-charcoal)]">
          Ventas físicas
        </h1>
        <p className="mt-3 font-sans text-sm leading-relaxed text-[var(--color-stone-600)]">
          Registra una pieza vendida en tienda. Se descuenta del inventario
          compartido y se crea la venta en la hoja, sin cobro en línea ni envío.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 font-sans text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {hasSuccess && orderId && (
          <div
            role="status"
            aria-live="polite"
            className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3"
          >
            <p className="font-sans text-sm font-medium text-emerald-800">
              Venta registrada
            </p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-sans text-sm text-emerald-900">
              <dt className="text-emerald-700">Pedido</dt>
              <dd className="break-all font-mono text-xs leading-5">{orderId}</dd>
              <dt className="text-emerald-700">Total</dt>
              <dd>{mxn.format(total)}</dd>
            </dl>
            {saleLogged ? (
              <p className="mt-3 font-sans text-xs text-emerald-700">
                Inventario descontado y venta registrada correctamente.
              </p>
            ) : (
              <p
                role="alert"
                className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 font-sans text-xs leading-relaxed text-amber-800"
              >
                {warning ??
                  "El inventario se descontó, pero el registro en «Ventas» falló. No reintentes esta venta; concilia manualmente."}
              </p>
            )}
          </div>
        )}

        <form
          action={registerPhysicalSaleAction}
          className="mt-8 space-y-5 rounded-lg border border-[var(--color-stone-200)] bg-[var(--color-cream-dark)]/40 p-5 sm:p-6"
        >
          <div>
            <label htmlFor="productId" className={labelClass}>
              ID de producto (NUM)
            </label>
            <input
              id="productId"
              name="productId"
              type="text"
              inputMode="numeric"
              pattern="[0-9]+"
              required
              autoComplete="off"
              placeholder="Ej. 42"
              className={inputClass}
            />
            <p className="mt-1.5 font-sans text-[11px] text-[var(--color-stone-400)]">
              Columna A de la hoja. Solo números.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="size" className={labelClass}>
                Talla
              </label>
              <select
                id="size"
                name="size"
                required
                defaultValue=""
                className={inputClass}
              >
                <option value="" disabled>
                  Selecciona
                </option>
                {SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="quantity" className={labelClass}>
                Cantidad
              </label>
              <input
                id="quantity"
                name="quantity"
                type="number"
                min={1}
                step={1}
                required
                defaultValue={1}
                inputMode="numeric"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="note" className={labelClass}>
              Nota <span className="normal-case tracking-normal">(opcional)</span>
            </label>
            <textarea
              id="note"
              name="note"
              rows={3}
              maxLength={500}
              placeholder="Vendedora, cliente o referencia de la venta"
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-md bg-[var(--color-charcoal)] px-4 py-3 font-sans text-xs uppercase tracking-[0.2em] text-[var(--color-cream)] transition-colors hover:bg-[var(--color-gold)] hover:text-[var(--color-charcoal)] focus:outline-none focus:ring-2 focus:ring-[var(--color-gold)] focus:ring-offset-2 focus:ring-offset-[var(--color-cream)]"
          >
            Registrar venta
          </button>

          <p className="text-center font-sans text-[11px] leading-relaxed text-[var(--color-stone-400)]">
            Esta acción modifica el inventario real. Verifica la talla y la
            cantidad antes de confirmar.
          </p>
        </form>
      </div>
    </div>
  );
}
