import type { Metadata } from "next";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import HeroSection from "@/components/HeroSection";
import PromoBanner from "@/components/PromoBanner";
import { getGroupedProducts } from "@/lib/googleSheets";
import { getActivePromo } from "@/lib/promotions";
import type { Product } from "@/lib/types";

export const metadata: Metadata = {
  title: "Carmeli — Moda Femenina",
  description: "Descubre la nueva colección de Carmeli. Moda femenina con carácter y elegancia. Envíos a todo México.",
};

export const revalidate = 60;

async function getProductsWithFallback(): Promise<Product[]> {
  try {
    return await getGroupedProducts();
  } catch {
    return [];
  }
}

// Reusable Carousel Component
function ProductCarousel({ title, products, seeAllHref }: {
  title: string;
  products: Product[];
  seeAllHref?: string;
}) {
  if (!products.length) return null;
  return (
    <section className="py-10 md:py-14 max-w-7xl mx-auto">
      <div className="px-5 lg:px-10 mb-8 flex items-center justify-between">
        <h2 className="font-serif text-3xl md:text-5xl text-[var(--color-charcoal)] tracking-tight">{title}</h2>
        {seeAllHref && (
          <Link
            href={seeAllHref}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 border border-[var(--color-charcoal)] font-sans text-[10px] tracking-[0.2em] uppercase text-[var(--color-charcoal)] hover:bg-[var(--color-charcoal)] hover:text-[var(--color-cream)] transition-all duration-300 rounded-md"
          >
            Ver todo →
          </Link>
        )}
      </div>

      {/* Horizontal Carousel */}
      <div className="carousel-wrap">
        {/* Spacer matches section header padding: px-5 lg:px-10 */}
        <div aria-hidden className="shrink-0 w-5 lg:w-10" />
        {products.map((product) => (
          <div key={product.id} className="carousel-item snap-start shrink-0 w-[155px] sm:w-[195px] md:w-[240px] lg:w-[220px]">
            <ProductCard product={product} />
          </div>
        ))}
        <div aria-hidden className="shrink-0 w-5 lg:w-10" />
      </div>
    </section>
  );
}

export default async function HomePage() {
  const products = await getProductsWithFallback();
  const promo = getActivePromo();

  // Carruseles por categoría
  const blusas     = products.filter(p => p.category === "Blusas");
  const sweaters   = products.filter(p => p.category === "Sweaters");
  const pantalones = products.filter(p => p.category === "Pantalones");
  const finalDeTemporada = products.filter(p =>
    (p.collection || "").includes("Primavera") || (p.collection || "").includes("Verano")
  );

  return (
    <div className="bg-white">
      {/* SECTION 1: HERO */}
      <HeroSection />

      {/* SECTION 2: COLLECTION BADGES */}
      <section className="py-8 border-b border-[var(--color-stone-100)] bg-white max-w-7xl mx-auto">
        <div className="w-full overflow-x-auto snap-x snap-mandatory flex gap-3 px-6 md:justify-center [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {[
            { label: "Primavera / Verano", slug: "Primavera / Verano" },
            { label: "Esenciales",         slug: "Esenciales" },
            { label: "Outlet",             slug: "Outlet" },
            { label: "Recomendados",       slug: "Recomendados" },
          ].map(({ label, slug }) => (
            <Link
              key={slug}
              href={`/tienda?coleccion=${encodeURIComponent(slug)}`}
              className="snap-center shrink-0 cursor-pointer px-6 py-2.5 border border-[var(--color-stone-200)] rounded-full text-[10px] font-sans tracking-[0.2em] uppercase text-[var(--color-stone-600)] hover:border-[var(--color-charcoal)] hover:bg-[var(--color-charcoal)] hover:text-white transition-all duration-300"
            >
              {label}
            </Link>
          ))}
        </div>
      </section>

      {/* PROMO DE TEMPORADA — solo se renderiza dentro de su ventana */}
      {promo && <PromoBanner promo={promo} />}

      {/* SECTION 3: LO NUEVO */}
      {products.length > 0 && (
        <ProductCarousel
          title="Lo nuevo"
          products={[...products].reverse().slice(0, 8)}
          seeAllHref="/tienda?orden=novedades"
        />
      )}

      {/* SECTION 5: LO MÁS PEDIDO */}
      {products.length > 0 && (
        <ProductCarousel
          title="Lo más pedido"
          products={products.slice(0, 8)}
          seeAllHref="/tienda"
        />
      )}

      {/* SECTION 6: BLUSAS */}
      {blusas.length > 0 && (
        <ProductCarousel title="Blusas" products={blusas} seeAllHref="/tienda?categoria=Blusas" />
      )}

      {/* SECTION 7: SWEATERS */}
      {sweaters.length > 0 && (
        <ProductCarousel title="Sweaters" products={sweaters} seeAllHref="/tienda?categoria=Sweaters" />
      )}


      {/* SECTION 9: PANTALONES */}
      {pantalones.length > 0 && (
        <ProductCarousel title="Pantalones" products={pantalones} seeAllHref="/tienda?categoria=Pantalones" />
      )}

      {/* SECTION 10: DE TEMPORADA */}
      {finalDeTemporada.length > 0 && (
        <ProductCarousel title="De Temporada" products={finalDeTemporada} seeAllHref="/tienda?coleccion=Primavera-25" />
      )}
    </div>
  );
}
