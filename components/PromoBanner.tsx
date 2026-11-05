import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Promo } from "@/lib/promotions";
import PromoCode from "@/components/ui/PromoCode";

interface PromoBannerProps {
  promo: Promo;
}

/**
 * Banner de campaña de temporada (Server Component).
 * Mismo lenguaje visual que el banner de la home: full-bleed, imagen de
 * fondo, overlay oscuro y texto a la izquierda sobre crema/carbón/dorado.
 */
export default function PromoBanner({ promo }: PromoBannerProps) {
  const imageStyle = {
    "--promo-pos-mobile": promo.image.positionMobile,
    "--promo-pos-desktop": promo.image.positionDesktop,
  } as CSSProperties;

  return (
    <section
      id="promocion"
      aria-labelledby="promo-title"
      className="relative w-full aspect-[4/5] md:aspect-[21/9] bg-[var(--color-cream-dark)] overflow-hidden flex items-center justify-center my-6"
    >
      {/* Imagen de fondo + overlay para garantizar contraste del texto */}
      <div className="absolute inset-0" style={imageStyle}>
        <Image
          src={promo.image.src}
          alt={promo.image.alt}
          fill
          sizes="100vw"
          className="object-cover carmeli-promo-image"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/20 to-transparent" />
      </div>

      <div className="relative z-20 text-left px-8 md:px-16 lg:px-24 max-w-2xl">
        <p className="font-sans text-[9px] tracking-[0.5em] uppercase text-[var(--color-gold)] mb-4">
          {promo.overline}
        </p>

        <h2
          id="promo-title"
          className="font-serif text-4xl md:text-5xl lg:text-6xl text-white leading-tight mb-4"
        >
          {promo.title}
        </h2>

        <p className="font-sans text-sm text-white/80 mb-3 leading-relaxed">
          {promo.description}
        </p>

        <div className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5 bg-white/10 backdrop-blur-sm border border-white/30 rounded-lg mb-8">
          <span className="font-sans text-[10px] sm:text-[11px] tracking-[0.15em] uppercase text-white/60">
            Código:
          </span>
          <span className="font-sans text-sm sm:text-base font-bold tracking-[0.22em] sm:tracking-[0.3em] text-[var(--color-gold)]">
            {promo.code}
          </span>
          <PromoCode code={promo.code} />
        </div>

        <div>
          <Link
            href={promo.cta.href}
            className="inline-block px-10 py-4 rounded-md bg-white text-black font-sans text-[10px] tracking-[0.25em] uppercase hover:bg-[var(--color-gold)] hover:text-white transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-gold)] focus-visible:ring-offset-2 focus-visible:ring-offset-black/40"
          >
            {promo.cta.label}
          </Link>
        </div>

        <p className="mt-6 font-sans text-[10px] tracking-[0.12em] text-white/50">
          {promo.terms}
        </p>
      </div>
    </section>
  );
}
