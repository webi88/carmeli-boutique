// ── ProductReviews — sección de reseñas con datos predeterminados ─────────────
// Las reseñas se generan de forma determinista a partir del ID del producto,
// así siempre aparecen las mismas reseñas para el mismo producto.

interface Review {
  name: string;
  rating: number;
  text: string;
  date: string;
}

// Pool de reseñas realistas
const REVIEW_POOL: (Omit<Review, "date">)[] = [
  { name: "Andrea López",      rating: 5,   text: "Me llegó super rápido y la tela es muy bonita 💕 ya quiero el otro color" },
  { name: "Bertha Santiago",   rating: 4.5, text: "La talla me quedó perfecta. Se ve muy elegante para trabajo" },
  { name: "Fernanda Gómez",    rating: 5,   text: "Muy bonita prenda, ya es mi segunda compra en Carmeli y siempre quedo satisfecha" },
  { name: "Macarena García",   rating: 5,   text: "Hermosa!! La recomiendo al 100, la calidad es excelente" },
  { name: "Cristina Ortega",   rating: 4.5, text: "Me encantó, aunque tardó un poquito más el envío de lo esperado" },
  { name: "Valeria Reyes",     rating: 5,   text: "La tela no se arruga fácil, ideal para viajes. 10/10" },
  { name: "Daniela Hernández", rating: 5,   text: "Perfecta para una cena, me la compré en negro y wow 🖤" },
  { name: "Patricia Morales",  rating: 4.5, text: "Muy linda, le queda bien a mi tipo de cuerpo. Muy buena calidad" },
  { name: "Sofía Rojas",       rating: 5,   text: "Se ve cara pero el precio es muy accesible. Excelente relación calidad-precio" },
  { name: "Mariana Torres",    rating: 5,   text: "Ya la recompré en otro color 😍 me encanta cómo cae" },
  { name: "Alejandra Vega",    rating: 4.5, text: "La recibí muy bien empacada y la calidad supera mis expectativas" },
  { name: "Carmen Ruiz",       rating: 5,   text: "Bonita pero pidan una talla menos si son entre tallas" },
  { name: "Isabel Mendoza",    rating: 5,   text: "Me la compré para el día de las madres y mi mamá quedó encantada" },
  { name: "Lorena Castillo",   rating: 4.5, text: "Combina con todo, muy versátil. La atención al cliente también muy bien" },
  { name: "Gabriela Flores",   rating: 5,   text: "La calidad es increíble, no se compara con otras tiendas online" },
];

// Fechas predeterminadas (recientes)
const DATES = [
  "Hace 2 días", "Hace 5 días", "Hace 1 semana", "Hace 2 semanas",
  "Hace 3 semanas", "Hace 1 mes", "Hace 6 semanas",
];

// Hash simple determinista basado en string
function simpleHash(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
    hash = hash >>> 0; // unsigned 32-bit
  }
  return hash;
}

function StarRating({ rating }: { rating: number }) {
  const full  = Math.floor(rating);
  const half  = rating % 1 >= 0.25 && rating % 1 < 0.75;
  const empty = 5 - full - (half ? 1 : 0);

  return (
    <span className="flex items-center gap-0.5" aria-label={`${rating} de 5 estrellas`}>
      {Array.from({ length: full  }).map((_, i) => <span key={`f${i}`} className="text-[var(--color-gold)] text-sm">★</span>)}
      {half && <span className="text-[var(--color-gold)] text-sm">½</span>}
      {Array.from({ length: empty }).map((_, i) => <span key={`e${i}`} className="text-[var(--color-stone-300)] text-sm">★</span>)}
    </span>
  );
}

export default function ProductReviews({ productId }: { productId: string }) {
  const h = simpleHash(productId);

  // 70% de los productos tienen reseñas
  if (h % 10 >= 7) return null;

  // Cuántas reseñas: 2, 3 o 4
  const count = 2 + (h % 3);

  const reviews: Review[] = Array.from({ length: count }, (_, i) => {
    const poolIdx = (h + i * 7) % REVIEW_POOL.length;
    const dateIdx = (h + i * 3) % DATES.length;
    return {
      ...REVIEW_POOL[poolIdx],
      date: DATES[dateIdx],
    };
  });

  // Promedio de calificación
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  const avgDisplay = avg % 1 === 0 ? `${avg}.0` : avg.toFixed(1);

  return (
    <div className="border-t border-[var(--color-stone-100)] pt-6 mt-2 space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <p className="font-sans text-[10px] tracking-[0.3em] uppercase text-[var(--color-stone-400)]">
          Reseñas de clientes
        </p>
        <span className="flex items-center gap-1.5">
          <span className="text-[var(--color-gold)] text-sm leading-none">★</span>
          <span className="font-sans text-xs text-[var(--color-charcoal)] font-medium">{avgDisplay}</span>
          <span className="font-sans text-[11px] text-[var(--color-stone-400)]">({count})</span>
        </span>
      </div>

      {/* Review cards */}
      <div className="space-y-4">
        {reviews.map((r, i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {/* Avatar initials */}
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center font-sans text-[9px] font-semibold text-white flex-shrink-0"
                  style={{ backgroundColor: "#c8a97e" }}
                >
                  {r.name.charAt(0)}
                </span>
                <span className="font-sans text-[12px] text-[var(--color-charcoal)] font-medium">{r.name}</span>
              </div>
              <span className="font-sans text-[10px] text-[var(--color-stone-400)]">{r.date}</span>
            </div>
            <StarRating rating={r.rating} />
            <p className="font-sans text-[13px] text-[var(--color-stone-600)] leading-relaxed">
              {r.text}
            </p>
            {i < reviews.length - 1 && <hr className="border-[var(--color-stone-100)] mt-3" />}
          </div>
        ))}
      </div>
    </div>
  );
}
