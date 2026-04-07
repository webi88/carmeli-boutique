import type { MetadataRoute } from "next";
import { getGroupedProducts } from "@/lib/googleSheets";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? "https://carmeli-boutiques.vercel.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static pages
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}/`,            lastModified: new Date(), changeFrequency: "daily",   priority: 1.0 },
    { url: `${BASE_URL}/tienda`,      lastModified: new Date(), changeFrequency: "daily",   priority: 0.9 },
    { url: `${BASE_URL}/privacidad`,  lastModified: new Date(), changeFrequency: "yearly",  priority: 0.3 },
    { url: `${BASE_URL}/terminos`,    lastModified: new Date(), changeFrequency: "yearly",  priority: 0.3 },
    { url: `${BASE_URL}/devoluciones`,lastModified: new Date(), changeFrequency: "monthly", priority: 0.4 },
  ];

  // Collection pages
  const collectionSlugs = [
    "primavera-verano", "otono-invierno", "esenciales", "outlet", "recomendados",
  ];
  const collectionPages: MetadataRoute.Sitemap = collectionSlugs.map((slug) => ({
    url: `${BASE_URL}/colecciones/${slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  // Dynamic product pages from Google Sheets
  let productPages: MetadataRoute.Sitemap = [];
  try {
    const products = await getGroupedProducts();
    productPages = products.map((p) => ({
      url: `${BASE_URL}/product/${p.id}`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    }));
  } catch {
    // If sheets is unavailable, return without product pages
  }

  return [...staticPages, ...collectionPages, ...productPages];
}
