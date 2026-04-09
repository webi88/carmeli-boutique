import type { Metadata } from "next";
import Link from "next/link";
import { BLOG_ARTICLES } from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog de Moda | Carmeli — Tendencias, Estilo y Guías",
  description: "Artículos sobre tendencias de moda femenina, cómo armar un guardarropa cápsula y guías de tallas. Todo lo que necesitas para vestir mejor.",
  openGraph: {
    title: "Blog de Moda | Carmeli",
    description: "Tendencias, estilo y guías para mujeres que saben lo que quieren.",
    url: "https://carmeli.mx/blog",
    type: "website",
  },
};

const CATEGORY_COLORS: Record<string, string> = {
  Tendencias: "#C9A96E",
  Estilo:     "#8B6E4E",
  Guías:      "#6B8B6E",
};

export default function BlogPage() {
  return (
    <main style={{ background: "#FAF8F5", minHeight: "100vh", paddingTop: "80px" }}>
      {/* Hero */}
      <section style={{ background: "#1C1917", padding: "60px 24px", textAlign: "center" }}>
        <p style={{ margin: "0 0 12px", fontSize: "11px", letterSpacing: "0.3em", textTransform: "uppercase", color: "#C9A96E" }}>
          Carmeli · Blog
        </p>
        <h1 style={{ margin: 0, fontFamily: "Georgia, serif", fontSize: "clamp(28px, 5vw, 48px)", fontWeight: 400, color: "#FAF8F5", letterSpacing: "0.05em" }}>
          Moda, Estilo &amp; Tendencias
        </h1>
        <p style={{ margin: "16px auto 0", maxWidth: "500px", fontSize: "14px", color: "#A89F95", lineHeight: 1.7 }}>
          Guías, inspiración y consejos de estilo para mujeres que saben lo que quieren.
        </p>
      </section>

      {/* Articles grid */}
      <section style={{ maxWidth: "1100px", margin: "0 auto", padding: "60px 24px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "32px" }}>
          {BLOG_ARTICLES.map((article) => (
            <Link
              key={article.slug}
              href={`/blog/${article.slug}`}
              style={{ textDecoration: "none", color: "inherit", display: "block" }}
            >
              <article style={{
                background: "#FFFFFF",
                border: "1px solid #EDE8E2",
                overflow: "hidden",
                transition: "box-shadow 0.3s",
              }}
                onMouseEnter={(e) => (e.currentTarget.style.boxShadow = "0 8px 32px rgba(0,0,0,0.10)")}
                onMouseLeave={(e) => (e.currentTarget.style.boxShadow = "none")}
              >
                {/* Image */}
                <div style={{ height: "220px", overflow: "hidden", background: "#EDE8E2" }}>
                  <img
                    src={article.coverImage}
                    alt={article.title}
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.5s" }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = "scale(1.04)")}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
                  />
                </div>

                {/* Content */}
                <div style={{ padding: "24px" }}>
                  <div style={{ display: "flex", gap: "12px", alignItems: "center", marginBottom: "12px" }}>
                    <span style={{
                      fontSize: "9px", letterSpacing: "0.2em", textTransform: "uppercase",
                      padding: "3px 10px", background: CATEGORY_COLORS[article.category] ?? "#C9A96E",
                      color: "#FAF8F5", fontFamily: "sans-serif",
                    }}>
                      {article.category}
                    </span>
                    <span style={{ fontSize: "11px", color: "#A89F95", fontFamily: "sans-serif" }}>
                      {new Date(article.date).toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric" })}
                    </span>
                  </div>

                  <h2 style={{
                    margin: "0 0 10px", fontFamily: "Georgia, serif", fontSize: "18px",
                    fontWeight: 400, color: "#1C1917", lineHeight: 1.4,
                  }}>
                    {article.title}
                  </h2>

                  <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#6E655C", lineHeight: 1.7, fontFamily: "sans-serif" }}>
                    {article.excerpt}
                  </p>

                  <span style={{
                    fontSize: "11px", letterSpacing: "0.15em", textTransform: "uppercase",
                    color: "#C9A96E", fontFamily: "sans-serif", borderBottom: "1px solid #C9A96E", paddingBottom: "2px",
                  }}>
                    Leer artículo · {article.readTime}
                  </span>
                </div>
              </article>
            </Link>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section style={{ background: "#1C1917", padding: "60px 24px", textAlign: "center" }}>
        <p style={{ margin: "0 0 8px", fontSize: "11px", letterSpacing: "0.3em", textTransform: "uppercase", color: "#C9A96E" }}>
          Colección 2026
        </p>
        <h2 style={{ margin: "0 0 16px", fontFamily: "Georgia, serif", fontSize: "28px", fontWeight: 400, color: "#FAF8F5" }}>
          Descubre nuestra tienda
        </h2>
        <p style={{ margin: "0 0 28px", fontSize: "14px", color: "#A89F95" }}>
          Más de 100 prendas listas para ti. Envíos a todo México.
        </p>
        <Link href="/tienda" style={{
          display: "inline-block", background: "#C9A96E", color: "#FAF8F5",
          padding: "14px 36px", fontSize: "12px", letterSpacing: "0.2em",
          textTransform: "uppercase", textDecoration: "none",
        }}>
          Ver colección →
        </Link>
      </section>
    </main>
  );
}
