// ─────────────────────────────────────────────────────────────────────────────
//  Carmeli — Promociones de temporada (fuente única de verdad)
//
//  Módulo PURO y SOLO SERVIDOR. No debe importarse desde Client Components:
//  usa `process.env` para el preview de desarrollo y debe quedar fuera del
//  bundle del navegador. Los componentes cliente reciben los datos por props.
//
//  Fechas: ventanas anuales en America/Mexico_City, con inicio y fin
//  inclusivos. `start`/`end` usan "MM-DD". Se admite start > end para
//  campañas que cruzan el año (Navidad: 12-20 → 01-01).
//
//  Preview local (solo NODE_ENV=development):
//    PROMO_PREVIEW=madres          → muestra esa campaña aunque esté fuera de fecha
//    PROMO_NOW=2026-12-25T18:00:00-06:00 → simula el reloj
//  En producción ambas variables se ignoran.
// ─────────────────────────────────────────────────────────────────────────────

export type PromoSlug = "amor" | "madres" | "buenfin" | "navidad";

export interface Promo {
  slug: PromoSlug;
  enabled: boolean;
  /** Fecha de inicio "MM-DD", inclusiva, en America/Mexico_City. */
  start: string;
  /** Fecha de fin "MM-DD", inclusiva, en America/Mexico_City. */
  end: string;
  code: string;
  /** Porcentaje de descuento (15 = 15% OFF). */
  discount: number;
  /** El backend no debe aplicar el descuento a piezas ya rebajadas. */
  excludeDiscounted: boolean;
  overline: string;
  title: string;
  description: string;
  terms: string;
  cta: {
    label: string;
    href: string;
  };
  image: {
    src: string;
    /** Cadena vacía si la imagen es decorativa (el texto ya comunica). */
    alt: string;
    /** Valor CSS para object-position en móvil, p. ej. "60% 50%". */
    positionMobile: string;
    /** Valor CSS para object-position en desktop, p. ej. "60% 50%". */
    positionDesktop: string;
  };
}

const TIME_ZONE = "America/Mexico_City";

const TERMS =
  "Válido en toda la tienda · No acumulable con otros descuentos ni aplicable a piezas ya rebajadas.";

// Punto focal provisional para los placeholders 4:3. Cuando la clienta
// entregue arte final 21:9 (desktop) / 4:5 (móvil), ajusta estos valores.
const IMAGE_POSITION = "60% 50%";

// `public/promos/*.webp` contiene placeholders 1920×1080 (16:9, ~123 KB)
// generados a partir de `public/bannercarmeli.png`. Sustituir cada archivo por
// la foto definitiva de la campaña cuando llegue; las rutas ya son las finales.
export const PROMOTIONS: readonly Promo[] = [
  {
    slug: "amor",
    enabled: true,
    start: "02-10",
    end: "02-20",
    code: "AMOR15",
    discount: 15,
    excludeDiscounted: true,
    overline: "10–20 de febrero · Día del Amor y la Amistad",
    title: "El amor se ve bien",
    description:
      "Celebra con 15% OFF en toda la tienda usando el código AMOR15.",
    terms: TERMS,
    cta: { label: "Ver la colección →", href: "/tienda" },
    image: {
      src: "/promos/amor.webp",
      alt: "",
      positionMobile: IMAGE_POSITION,
      positionDesktop: IMAGE_POSITION,
    },
  },
  {
    slug: "madres",
    enabled: true,
    start: "05-05",
    end: "05-15",
    code: "MAMA15",
    discount: 15,
    excludeDiscounted: true,
    overline: "5–15 de mayo · Día de las Madres",
    title: "¡Mamá se verá espectacular!",
    description:
      "Usa el código MAMA15 y llévate el 15% OFF en toda la tienda.",
    terms: TERMS,
    cta: { label: "Regalar ahora →", href: "/tienda" },
    image: {
      src: "/promos/madres.webp",
      alt: "",
      positionMobile: IMAGE_POSITION,
      positionDesktop: IMAGE_POSITION,
    },
  },
  {
    slug: "buenfin",
    enabled: true,
    start: "11-13",
    end: "11-17",
    code: "BUENFIN15",
    discount: 15,
    excludeDiscounted: true,
    overline: "13–17 de noviembre · Buen Fin",
    title: "Buen Fin en Carmeli",
    description:
      "15% OFF en toda la tienda con el código BUENFIN15.",
    terms: TERMS,
    cta: { label: "Ver la colección →", href: "/tienda" },
    image: {
      src: "/promos/buenfin.webp",
      alt: "",
      positionMobile: IMAGE_POSITION,
      positionDesktop: IMAGE_POSITION,
    },
  },
  {
    slug: "navidad",
    enabled: true,
    start: "12-20",
    // Cruza el año: también activa el 1 de enero.
    end: "01-01",
    code: "NAVIDAD15",
    discount: 15,
    excludeDiscounted: true,
    overline: "20 de diciembre–1 de enero · Navidad y Año Nuevo",
    title: "Cierra el año con estilo",
    description:
      "Encuentra el último regalo con 15% OFF usando el código NAVIDAD15.",
    terms: TERMS,
    cta: { label: "Regalar ahora →", href: "/tienda" },
    image: {
      src: "/promos/navidad.webp",
      alt: "",
      positionMobile: IMAGE_POSITION,
      positionDesktop: IMAGE_POSITION,
    },
  },
];

function isDevelopment(): boolean {
  return process.env.NODE_ENV === "development";
}

const MEXICO_MONTH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  month: "2-digit",
  day: "2-digit",
});

/** Devuelve "MM-DD" en America/Mexico_City para la fecha dada. */
function monthDayInMexico(date: Date): string {
  const parts = MEXICO_MONTH_DAY.formatToParts(date);
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return month && day ? `${month}-${day}` : "";
}

/**
 * Reloj de la tienda.
 * - `now` explícito (tests/backend) tiene prioridad.
 * - En development, `PROMO_NOW` (ISO) permite simular otra fecha.
 * - En production, `PROMO_NOW` se ignora.
 */
export function getCarmeliNow(now?: Date): Date {
  if (now && !Number.isNaN(now.getTime())) return now;

  if (isDevelopment()) {
    const override = process.env.PROMO_NOW?.trim();
    if (override) {
      const parsed = new Date(override);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }

  return new Date();
}

/**
 * Indica si la campaña está vigente HOY en America/Mexico_City.
 * Inicio y fin son inclusivos. Soporta ventanas que cruzan el año.
 * Una campaña deshabilitada nunca está activa.
 */
export function isPromoActive(promo: Promo, now?: Date): boolean {
  if (!promo.enabled) return false;

  const monthDay = monthDayInMexico(getCarmeliNow(now));
  if (!monthDay) return false;

  if (promo.start <= promo.end) {
    return monthDay >= promo.start && monthDay <= promo.end;
  }

  // start > end: la ventana cruza el año (p. ej. 12-20 → 01-01).
  return monthDay >= promo.start || monthDay <= promo.end;
}

/**
 * Campaña visible en la home.
 * En development, `PROMO_PREVIEW` (slug) fuerza una campaña aunque esté fuera
 * de fecha. En production se ignora y manda únicamente la ventana de fechas.
 */
export function getActivePromo(now?: Date): Promo | null {
  if (isDevelopment()) {
    const previewSlug = process.env.PROMO_PREVIEW?.trim().toLowerCase();
    if (previewSlug) {
      const preview = getPromoBySlug(previewSlug);
      if (preview) return preview;
    }
  }

  const current = getCarmeliNow(now);
  return PROMOTIONS.find((promo) => isPromoActive(promo, current)) ?? null;
}

/** Busca por código sin distinguir mayúsculas ni espacios. */
export function getPromoByCode(code: string): Promo | null {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  return PROMOTIONS.find((promo) => promo.code === normalized) ?? null;
}

/** Busca por slug sin distinguir mayúsculas ni espacios. */
export function getPromoBySlug(slug: string): Promo | null {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;
  return PROMOTIONS.find((promo) => promo.slug === normalized) ?? null;
}
