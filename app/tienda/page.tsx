import type { Metadata } from "next";
import { Suspense } from "react";
import TiendaClient from "@/components/TiendaClient";
import { getGroupedProducts } from "@/lib/googleSheets";
import type { Product } from "@/lib/types";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Tienda | Carmeli",
  description:
    "Explora toda la colección de Carmeli. Blusas, vestidos, pantalones, sacos y más. Envíos a todo México.",
};

// ── Mock products (same as homepage) ─────────────────────────────────────────
const MOCK_PRODUCTS: Product[] = [
  { id: "1", name: "Vestido Aura Arena", price: 1890, category: "Vestidos", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=800&q=80","https://images.unsplash.com/photo-1524604519069-c2adb257499d?w=800&q=80"], stock: { XS: 0, S: 2, M: 4, L: 1, LOV: 0, XL: 0 } },
  { id: "2", name: "Blusa Miroir Blanco", price: 950, category: "Blusas", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=800&q=80","https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80"], stock: { XS: 0, S: 3, M: 5, L: 2, LOV: 0, XL: 1 } },
  { id: "3", name: "Pantalón Línea Crème", price: 1250, category: "Pantalones", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1506629082955-511b1aa562c8?w=800&q=80","https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=800&q=80"], stock: { XS: 0, S: 0, M: 3, L: 4, LOV: 0, XL: 2 } },
  { id: "4", name: "Vestido Maison Noir", price: 2350, category: "Vestidos", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1566479179817-99c8e4de7c38?w=800&q=80","https://images.unsplash.com/photo-1594938298603-c8148c4dae35?w=800&q=80"], stock: { XS: 0, S: 1, M: 2, L: 1, LOV: 0, XL: 0 } },
  { id: "5", name: "Conjunto Sahara Beige", price: 2800, category: "Sacos", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1554568218-0f1715e72254?w=800&q=80","https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=800&q=80"], stock: { XS: 0, S: 2, M: 2, L: 0, LOV: 0, XL: 0 } },
  { id: "6", name: "Falda Pétale Vino", price: 890, category: "Faldas", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?w=800&q=80","https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=800&q=80"], stock: { XS: 0, S: 4, M: 4, L: 3, LOV: 0, XL: 1 } },
  { id: "7", name: "Blazer Atelier Stone", price: 3200, category: "Sacos", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1611601322175-ef8ec8c85f01?w=800&q=80","https://images.unsplash.com/photo-1509631179647-0177331693ae?w=800&q=80"], stock: { XS: 0, S: 1, M: 3, L: 2, LOV: 0, XL: 1 } },
  { id: "8", name: "Top Brocart Dorado", price: 780, category: "Blusas", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1485968579580-b6d095142e6e?w=800&q=80","https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=800&q=80"], stock: { XS: 0, S: 2, M: 3, L: 1, LOV: 0, XL: 0 } },
  { id: "9", name: "Sweater Nuage Ivory", price: 1450, category: "Sweaters", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80","https://images.unsplash.com/photo-1554568218-0f1715e72254?w=800&q=80"], stock: { XS: 0, S: 3, M: 3, L: 2, LOV: 0, XL: 1 } },
  { id: "10", name: "Chaleco Avant Garde", price: 1680, category: "Chalecos", collection: "Primavera / Verano", images: ["https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=800&q=80","https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=800&q=80"], stock: { XS: 0, S: 2, M: 4, L: 3, LOV: 0, XL: 0 } },
  { id: "11", name: "Chamarra Cuero Onyx", price: 3800, category: "Chamarras", collection: "Otoño / Invierno", images: ["https://images.unsplash.com/photo-1597030361996-83a5fd00a3c8?w=800&q=80","https://images.unsplash.com/photo-1511511450026-c9c5f66dcda6?w=800&q=80"], stock: { XS: 0, S: 1, M: 2, L: 1, LOV: 0, XL: 1 } },
  { id: "12", name: "Mallón Glossy Black", price: 650, category: "Mallones", collection: "Esenciales", images: ["https://images.unsplash.com/photo-1506629082955-511b1aa562c8?w=800&q=80","https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=800&q=80"], stock: { XS: 0, S: 5, M: 5, L: 4, LOV: 0, XL: 3 } },
];

async function getProductsWithFallback(): Promise<Product[]> {
  try {
    const products = await getGroupedProducts();
    return products.length > 0 ? products : MOCK_PRODUCTS;
  } catch {
    return MOCK_PRODUCTS;
  }
}

export default async function TiendaPage() {
  const products = await getProductsWithFallback();

  return (
    <Suspense fallback={
      <div className="min-h-screen pt-24 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[var(--color-stone-200)] border-t-[var(--color-gold)] rounded-full animate-spin" />
      </div>
    }>
      <TiendaClient products={products} />
    </Suspense>
  );
}
