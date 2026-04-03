"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/types";

interface ProductCardProps {
  product: Product;
}

export default function ProductCard({ product }: ProductCardProps) {
  const primaryImage = product.images[0] ?? "/placeholder.jpg";
  const hoverImage = product.images[1] ?? product.images[0] ?? "/placeholder.jpg";
  const hasHoverImage = product.images.length > 1;
  const [hovered, setHovered] = useState(false);

  const formattedPrice = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
  }).format(product.price);

  const discount =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : null;

  const formattedOriginal =
    product.originalPrice && discount
      ? new Intl.NumberFormat("es-MX", {
          style: "currency",
          currency: "MXN",
          minimumFractionDigits: 0,
        }).format(product.originalPrice)
      : null;

  return (
    <Link
      href={`/product/${product.id}`}
      className="group block cursor-pointer"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onTouchStart={() => setHovered(true)}
      onTouchEnd={() => setTimeout(() => setHovered(false), 600)}
    >
      {/* Image Container */}
      <div className="relative aspect-[3/4] overflow-hidden bg-[var(--color-stone-100)] rounded-lg">
        {/* Primary Image */}
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{ opacity: hovered && hasHoverImage ? 0 : 1 }}
        >
          <Image
            src={primaryImage}
            alt={product.name}
            fill
            sizes="(max-width: 768px) 50vw, 25vw"
            className="object-cover"
          />
        </div>

        {/* Hover Image */}
        {hasHoverImage && (
          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{ opacity: hovered ? 1 : 0 }}
          >
            <Image
              src={hoverImage}
              alt={`${product.name} — vista 2`}
              fill
              sizes="(max-width: 768px) 50vw, 25vw"
              className="object-cover"
            />
          </div>
        )}

        {/* Collection Tag */}
        {product.collection && !discount && (
          <span className="absolute top-3 left-3 z-10 px-2.5 py-1 bg-white/90 backdrop-blur-md text-[9px] tracking-[0.2em] uppercase text-[var(--color-charcoal)] font-sans rounded-md shadow-sm">
            {product.collection}
          </span>
        )}

        {/* Discount Badge — guinda background, red text */}
        {discount && (
          <span className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-md shadow-md font-sans text-[10px] font-semibold tracking-wider"
            style={{ backgroundColor: "#6B1B2E", color: "#FF5C5C" }}>
            {discount}% OFF
          </span>
        )}

        {/* CTA Overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-20">
          <span className="px-6 py-3 bg-black/60 backdrop-blur-md text-white text-[10px] font-sans tracking-[0.25em] uppercase rounded-md shadow-lg border border-white/20 transform translate-y-2 group-hover:translate-y-0 transition-all duration-300">
            VER PRODUCTO
          </span>
        </div>
      </div>

      {/* Info */}
      <div className="mt-3 space-y-0.5 px-1">
        <p className="text-[10px] tracking-[0.2em] uppercase text-[var(--color-stone-400)] font-sans">
          {product.category}
        </p>
        <h3 className="font-serif text-base text-[var(--color-charcoal)] leading-snug group-hover:text-[var(--color-gold)] transition-colors duration-300">
          {product.name}
        </h3>
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-sans text-[15px] text-[var(--color-stone-600)] tracking-wide">
            {formattedPrice}
          </p>
          {formattedOriginal && (
            <p className="font-sans text-[13px] text-[var(--color-stone-400)] line-through tracking-wide">
              {formattedOriginal}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
