import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import HeroSection from "@/components/HeroSection";
import { getGroupedProducts } from "@/lib/googleSheets";
import type { Product } from "@/lib/types";

export const metadata: Metadata = {
  title: "Carmeli — Moda Femenina",
  description: "Descubre la nueva colección de Carmeli. Moda femenina con carácter y elegancia. Envíos a todo México.",
};

export const revalidate = 60;

const MOCK_PRODUCTS: Product[] = [
  { id: "1", name: "Vestido Aura Arena", price: 1890, originalPrice: 2350, category: "Vestidos", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=800&q=80","https://images.unsplash.com/photo-1524604519069-c2adb257499d?w=800&q=80"], stock: { XS: 0, S: 2, M: 4, L: 1, LOV: 0, XL: 0 } },
  { id: "2", name: "Blusa Miroir Blanco", price: 950, category: "Blusas", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=800&q=80","https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80"], stock: { XS: 0, S: 3, M: 5, L: 2, LOV: 0, XL: 1 } },
  { id: "3", name: "Pantalón Línea Crème", price: 1250, category: "Pantalones", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1506629082955-511b1aa562c8?w=800&q=80","https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=800&q=80"], stock: { XS: 0, S: 0, M: 3, L: 4, LOV: 0, XL: 2 } },
  { id: "4", name: "Vestido Maison Noir", price: 2350, category: "Vestidos", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1566479179817-99c8e4de7c38?w=800&q=80","https://images.unsplash.com/photo-1594938298603-c8148c4dae35?w=800&q=80"], stock: { XS: 0, S: 1, M: 2, L: 1, LOV: 0, XL: 0 } },
  { id: "5", name: "Conjunto Sahara Beige", price: 2800, category: "Sacos", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1554568218-0f1715e72254?w=800&q=80","https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=800&q=80"], stock: { XS: 0, S: 2, M: 2, L: 0, LOV: 0, XL: 0 } },
  { id: "6", name: "Falda Pétale Vino", price: 890, category: "Faldas", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?w=800&q=80","https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=800&q=80"], stock: { XS: 0, S: 4, M: 4, L: 3, LOV: 0, XL: 1 } },
  { id: "7", name: "Blazer Atelier Stone", price: 3200, category: "Sacos", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1611601322175-ef8ec8c85f01?w=800&q=80","https://images.unsplash.com/photo-1509631179647-0177331693ae?w=800&q=80"], stock: { XS: 0, S: 1, M: 3, L: 2, LOV: 0, XL: 1 } },
  { id: "8", name: "Top Brocart Dorado", price: 780, category: "Blusas", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1485968579580-b6d095142e6e?w=800&q=80","https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=800&q=80"], stock: { XS: 0, S: 2, M: 3, L: 1, LOV: 0, XL: 0 } },
  { id: "9", name: "Sweater Cashmere Nude", price: 1680, originalPrice: 2100, category: "Sweaters", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1580657018950-c7f7d6a6d990?w=800&q=80","https://images.unsplash.com/photo-1509631179647-0177331693ae?w=800&q=80"], stock: { XS: 0, S: 2, M: 3, L: 1, LOV: 0, XL: 0 } },
  { id: "10", name: "Pantalón Wide Leg Camel", price: 1490, category: "Pantalones", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1530743151978-2a5c86ccd1b5?w=800&q=80","https://images.unsplash.com/photo-1519682703878-7f45f596b6b4?w=800&q=80"], stock: { XS: 0, S: 3, M: 2, L: 1, LOV: 0, XL: 0 } },
  { id: "11", name: "Saco Estructurado Marfil", price: 2950, category: "Sacos", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=800&q=80","https://images.unsplash.com/photo-1594938298603-c8148c4dae35?w=800&q=80"], stock: { XS: 0, S: 1, M: 2, L: 2, LOV: 0, XL: 1 } },
  { id: "12", name: "Blusa Seda Floral Rose", price: 1120, originalPrice: 1400, category: "Blusas", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1502716119720-b23a93e5fe1b?w=800&q=80","https://images.unsplash.com/photo-1516726817505-f5ed825624d8?w=800&q=80"], stock: { XS: 0, S: 2, M: 4, L: 3, LOV: 0, XL: 0 } },
];

async function getProductsWithFallback(): Promise<Product[]> {
  try {
    const products = await getGroupedProducts();
    return products.length > 0 ? products : MOCK_PRODUCTS;
  } catch {
    return MOCK_PRODUCTS;
  }
}

// Reusable Carousel Component
function ProductCarousel({ title, products, seeAllHref, categorySlug }: {
  title: string;
  products: Product[];
  seeAllHref?: string;
  categorySlug?: string;
}) {
  if (!products.length) return null;
  return (
    <section className="py-10 md:py-14 max-w-[1920px] mx-auto">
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
        {products.map((product, i) => (
          <div key={product.id} className="carousel-item snap-start shrink-0 w-[155px] sm:w-[200px] md:w-[260px] lg:w-[300px]">
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function HomePage() {
  const products = await getProductsWithFallback();

  // Carruseles por categoría
  const blusas     = products.filter(p => p.category === "Blusas");
  const sweaters   = products.filter(p => p.category === "Sweaters");
  const sacos      = products.filter(p => p.category === "Sacos");
  const pantalones = products.filter(p => p.category === "Pantalones");
  const finalDeTemporada = products.filter(p =>
    (p.collection || "").includes("Primavera") || (p.collection || "").includes("Verano")
  );

  return (
    <main className="bg-white">
      {/* SECTION 1: HERO */}
      <HeroSection />

      {/* SECTION 2: COLLECTION BADGES */}
      <section className="py-8 border-b border-[var(--color-stone-100)] bg-white max-w-[1920px] mx-auto">
        <div className="w-full overflow-x-auto snap-x snap-mandatory flex gap-3 px-6 md:justify-center [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {["Primavera 25", "Esenciales", "Outlet", "Noche", "Recomendados"].map((badge) => (
            <Link
              key={badge}
              href={`/tienda?coleccion=${encodeURIComponent(badge)}`}
              className="snap-center shrink-0 cursor-pointer px-6 py-2.5 border border-[var(--color-stone-200)] rounded-full text-[10px] font-sans tracking-[0.2em] uppercase text-[var(--color-stone-600)] hover:border-[var(--color-charcoal)] hover:bg-[var(--color-charcoal)] hover:text-white transition-all duration-300"
            >
              {badge}
            </Link>
          ))}
        </div>
      </section>

      {/* SECTION 3: LO NUEVO */}
      {products.length > 0 && (
        <ProductCarousel
          title="Lo nuevo"
          products={[...products].reverse().slice(0, 8)}
          seeAllHref="/tienda"
        />
      )}

      {/* BANNER DÍA DE LAS MADRES — 10 de mayo */}
      <section className="relative w-full aspect-[4/5] md:aspect-[21/9] bg-[var(--color-cream-dark)] overflow-hidden flex items-center justify-center my-6 max-w-[1920px] mx-auto">
        {/* Background image */}
        <div className="absolute inset-0">
          <Image
            src="/mama-banner.jpg"
            alt="Día de las Madres — Carmeli"
            fill
            className="object-cover object-center"
            sizes="100vw"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[var(--color-charcoal)]/70 via-[var(--color-charcoal)]/30 to-transparent" />
        </div>
        <div className="relative z-20 text-left px-8 md:px-16 lg:px-24 max-w-2xl">
          <p className="font-sans text-[9px] tracking-[0.5em] uppercase text-[var(--color-gold)] mb-4">
            10 de mayo · Día de las Madres
          </p>
          <h2 className="font-serif text-4xl md:text-5xl lg:text-6xl text-white leading-tight mb-4">
            ¡Mamá se verá<br /><em>espectacular!</em>
          </h2>
          <p className="font-sans text-sm text-white/80 mb-3 leading-relaxed">
            Usa el cupón <strong className="text-[var(--color-gold)] tracking-widest">MAMA15</strong> y llévate el <strong className="text-white">15% OFF</strong> en toda la tienda.
          </p>
          <div className="inline-flex items-center gap-3 px-5 py-2.5 bg-white/10 backdrop-blur-sm border border-white/30 rounded-lg mb-8">
            <span className="font-sans text-[11px] tracking-[0.15em] uppercase text-white/60">Código:</span>
            <span className="font-sans text-base font-bold tracking-[0.3em] text-[var(--color-gold)]">MAMA15</span>
          </div>
          <div>
            <Link
              href="/tienda"
              className="inline-block px-10 py-4 rounded-md bg-white text-black font-sans text-[10px] tracking-[0.25em] uppercase hover:bg-[var(--color-gold)] hover:text-white transition-colors duration-300"
            >
              Regalar ahora →
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 5: LO MÁS PEDIDO */}
      {products.length > 0 && (
        <ProductCarousel
          title="Lo más pedido"
          products={[...products].sort(() => 0.5 - Math.random()).slice(0, 8)}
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

      {/* SECTION 8: SACOS */}
      {sacos.length > 0 && (
        <ProductCarousel title="Sacos" products={sacos} seeAllHref="/tienda?categoria=Sacos" />
      )}

      {/* SECTION 9: PANTALONES */}
      {pantalones.length > 0 && (
        <ProductCarousel title="Pantalones" products={pantalones} seeAllHref="/tienda?categoria=Pantalones" />
      )}

      {/* SECTION 10: DE TEMPORADA */}
      {finalDeTemporada.length > 0 && (
        <ProductCarousel title="De Temporada" products={finalDeTemporada} seeAllHref="/tienda?coleccion=Primavera-25" />
      )}
    </main>
  );
}
