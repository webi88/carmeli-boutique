import Link from "next/link";
import { Clock } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pago pendiente | Carmeli" };

export default function CheckoutPendingPage() {
  return (
    <div className="min-h-screen flex items-center justify-center px-6 pt-16">
      <div className="text-center max-w-md space-y-6">
        <div className="flex justify-center">
          <Clock size={56} strokeWidth={1.2} className="text-[var(--color-gold)]" />
        </div>
        <h1 className="font-serif text-4xl text-[var(--color-charcoal)]">
          Pago en proceso
        </h1>
        <p className="font-sans text-sm text-[var(--color-stone-600)] leading-relaxed">
          Tu pago está pendiente de confirmación. Si elegiste OXXO o
          transferencia bancaria, recibirás un correo con las instrucciones para
          completarlo.
        </p>
        <p className="font-sans text-xs text-[var(--color-stone-400)] leading-relaxed">
          Una vez confirmado el pago, prepararemos tu pedido y te enviaremos la
          guía de envío.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/tienda"
            className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-[var(--color-charcoal)] text-[var(--color-cream)] font-sans text-xs tracking-[0.25em] uppercase hover:bg-[var(--color-gold)] transition-colors duration-300"
          >
            Seguir comprando
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-8 py-3.5 border border-[var(--color-stone-200)] text-[var(--color-charcoal)] font-sans text-xs tracking-[0.25em] uppercase hover:border-[var(--color-charcoal)] transition-colors duration-300"
          >
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
