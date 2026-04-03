import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getProducts, getProductById } from "@/lib/googleSheets";
import ProductGalleryClient from "@/components/ProductGalleryClient";
import type { Product } from "@/lib/types";

export const revalidate = 60;

// ── Mock fallback ──────────────────────────────────────────────────────────────
const MOCK_PRODUCTS: Product[] = [
  {
    id: "1",
    name: "Vestido Aura Arena",
    price: 1890,
    category: "Vestidos",
    collection: "Primavera 25",
    images: [
      "https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=800&q=80",
      "https://images.unsplash.com/photo-1524604519069-c2adb257499d?w=800&q=80",
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80",
      "https://images.unsplash.com/photo-1485968579580-b6d095142e6e?w=800&q=80",
    ],
    stock: { XS: 0, S: 2, M: 4, L: 1, LOV: 0, XL: 0 },
  },
  {
    id: "2",
    name: "Blusa Miroir Blanco",
    price: 950,
    category: "Blusas",
    collection: "Primavera 25",
    images: [
      "https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=800&q=80",
      "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80",
      "https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=800&q=80",
      "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=800&q=80",
    ],
    stock: { XS: 0, S: 3, M: 5, L: 2, LOV: 0, XL: 1 },
  },
  {
    id: "3",
    name: "Pantalón Línea Crème",
    price: 1250,
    category: "Pantalones",
    collection: "Esenciales",
    images: [
      "https://images.unsplash.com/photo-1506629082955-511b1aa562c8?w=800&q=80",
      "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=800&q=80",
      "https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=800&q=80",
      "https://images.unsplash.com/photo-1554568218-0f1715e72254?w=800&q=80",
    ],
    stock: { XS: 0, S: 0, M: 3, L: 4, LOV: 0, XL: 2 },
  },
  {
    id: "4", name: "Vestido Maison Noir", price: 2350, category: "Vestidos", collection: "Noche",
    images: ["https://images.unsplash.com/photo-1566479179817-99c8e4de7c38?w=800&q=80","https://images.unsplash.com/photo-1594938298603-c8148c4dae35?w=800&q=80","https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80","https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80"],
    stock: { XS: 0, S: 1, M: 2, L: 1, LOV: 0, XL: 0 },
  },
  {
    id: "5", name: "Conjunto Sahara Beige", price: 2800, category: "Conjuntos", collection: "Primavera 25",
    images: ["https://images.unsplash.com/photo-1554568218-0f1715e72254?w=800&q=80","https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=800&q=80","https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=800&q=80","https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=800&q=80"],
    stock: { XS: 0, S: 2, M: 2, L: 0, LOV: 0, XL: 0 },
  },
  {
    id: "6", name: "Falda Pétale Vino", price: 890, category: "Faldas", collection: "Esenciales",
    images: ["https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?w=800&q=80","https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=800&q=80","https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&q=80","https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=800&q=80"],
    stock: { XS: 0, S: 4, M: 4, L: 3, LOV: 0, XL: 1 },
  },
  {
    id: "7", name: "Blazer Atelier Stone", price: 3200, category: "Blazers", collection: "Noche",
    images: ["https://images.unsplash.com/photo-1611601322175-ef8ec8c85f01?w=800&q=80","https://images.unsplash.com/photo-1509631179647-0177331693ae?w=800&q=80","https://images.unsplash.com/photo-1539109136881-3be0616acf4b?w=800&q=80","https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=800&q=80"],
    stock: { XS: 0, S: 1, M: 3, L: 2, LOV: 0, XL: 1 },
  },
  {
    id: "8", name: "Sweater Arco Terracota", price: 780, category: "Sweaters", collection: "Esenciales",
    images: ["https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=800&q=80","https://images.unsplash.com/photo-1485968579580-b6d095142e6e?w=800&q=80","https://images.unsplash.com/photo-1524604519069-c2adb257499d?w=800&q=80","https://images.unsplash.com/photo-1506629082955-511b1aa562c8?w=800&q=80"],
    stock: { XS: 0, S: 2, M: 3, L: 1, LOV: 0, XL: 0 },
  },
];

async function getProductWithFallback(id: string): Promise<Product | null> {
  try {
    const p = await getProductById(id);
    if (p) return p;
  } catch {
    // Sheets not configured
  }
  return MOCK_PRODUCTS.find((p) => p.id === id) ?? null;
}

async function getProductsForCrossSell(): Promise<Product[]> {
  try {
    const products = await getProducts();
    if (products.length > 0) return products;
  } catch {
    // fall through to mock
  }
  return MOCK_PRODUCTS;
}

async function getAllProductIds(): Promise<string[]> {
  try {
    const products = await getProducts();
    if (products.length > 0) return products.map((p) => p.id);
  } catch {
    // fall through
  }
  return MOCK_PRODUCTS.map((p) => p.id);
}

// ── Metadata ───────────────────────────────────────────────────────────────────
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = await getProductWithFallback(id);
  if (!product) return { title: "Producto no encontrado | Carmeli" };

  const formattedPrice = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
  }).format(product.price);

  return {
    title: `${product.name} — ${product.category} | Carmeli`,
    description: `${product.name} · ${product.category} de la colección ${product.collection}. ${formattedPrice} MXN. Envíos a todo México.`,
    openGraph: {
      title: `${product.name} | Carmeli`,
      description: `${product.category} · ${product.collection} · ${formattedPrice}`,
      images: product.images[0] ? [{ url: product.images[0], width: 800, height: 1000, alt: product.name }] : [],
      type: "website",
    },
    alternates: { canonical: `https://carmeli.mx/product/${id}` },
  };
}

// ── Static Params ──────────────────────────────────────────────────────────────
export async function generateStaticParams() {
  const ids = await getAllProductIds();
  return ids.map((id) => ({ id }));
}

// ── Page ────────────────────────────────────────────────────────────────────────
export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [product, allProducts] = await Promise.all([
    getProductWithFallback(id),
    getProductsForCrossSell(),
  ]);

  if (!product) notFound();

  const waMessage = encodeURIComponent(`Hola, me interesa el producto: *${product.name}*. ¿Puedes ayudarme?`);
  const waHref = `https://wa.me/525521068191?text=${waMessage}`;

  return (
    // data-product-name is read by WhatsAppButton for smart context
    <div className="min-h-screen" data-product-name={product.name}>
      {/* Back link */}
      <div className="fixed top-14 md:top-16 left-0 z-40 px-4 py-2">
        <Link
          href="/tienda"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-cream)]/80 backdrop-blur-sm px-3 py-1 font-sans text-[10px] tracking-[0.2em] uppercase text-[var(--color-stone-600)] hover:text-[var(--color-charcoal)] transition-colors duration-200 shadow-sm"
        >
          <ArrowLeft size={10} strokeWidth={1.5} />
          Catálogo
        </Link>
      </div>
      <ProductGalleryClient product={product} allProducts={allProducts} />
    </div>
  );
}
