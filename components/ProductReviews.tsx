// ── ProductReviews — reseñas deterministas por producto ───────────────────────
// Nombres, textos y ratings en pools SEPARADOS para máxima variedad.
// Cada producto siempre muestra las mismas reseñas (hash determinista del ID).

interface Review {
  name: string;
  rating: number;
  text: string;
  date: string;
}

// Pool de nombres de clientes (estilo latino, ningún apellido ligado a un texto)
const NAMES = [
  "Andrea López", "Bertha Santiago", "Fernanda Gómez", "Macarena García",
  "Cristina Ortega", "Valeria Reyes", "Daniela Hernández", "Patricia Morales",
  "Sofía Rojas", "Mariana Torres", "Alejandra Vega", "Carmen Ruiz",
  "Isabel Mendoza", "Lorena Castillo", "Gabriela Flores", "Lucía Ramírez",
  "Mónica Jiménez", "Karla Sánchez", "Diana Herrera", "Rosa Núñez",
];

// Pool de textos genéricos — sin mención de tipo de prenda específica
const TEXTS = [
  "Me llegó rapido y la tela es muy bonita 💕",
  "La talla me quedó perfecta, se ve muy elegante",
  "Muy bonita, ya es mi segunda compra aquí y siempre quedo satisfecha",
  "Hermosa!! La recomiendo al 100, la calidad es excelente",
  "Me encantó aunque tardó un poquito más el envío de lo esperado",
  "La tela no se arruga fácil, ideal para viajes ✔️",
  "Perfecta para una cena especial, quedé encantada 🖤",
  "Muy linda, le queda bien a mi tipo de cuerpo. Muy buena calidad",
  "Se ve cara pero el precio es muy accesible. Ampliamente recomendada",
  "Ya la recompré en otro color 😍 me encanta cómo cae",
  "La recibí muy bien empacada y la calidad supera mis expectativas",
  "Pidan una talla menos si son entre tallas, por lo demás perfecta",
  "Me la compré para regalar y quedó encantada con ella",
  "Combina con todo, muy versátil. La atención al cliente también muy bien",
  "La calidad es increíble, no se compara con otras tiendas online",
  "La tela se siente premium, muy suave al tacto",
  "Justo lo que buscaba, estoy muy contenta con mi compra",
  "El color en persona es aún más bonito que en las fotos",
  "Me la puse al día siguiente que llegó, no me la quería quitar jaja",
  "Excelente relación calidad-precio, volvería a comprar sin dudarlo",
  "Muy buen acabado, los detalles se ven de calidad",
  "Llevaba tiempo buscando algo así, me encantó cuando lo vi",
  "La recomendé a mis amigas y ya la compraron también 😂",
  "El envío llegó bien protegido y en perfecto estado",
  "Ya quiero la siguiente colección 😍",
  "Muyyy bonita, 5 estrellas sin pensarlo",
  "Ideal para el trabajo y también para salir. Muy versátil",
  "No decepciona, todo tal y como se ve en las fotos",
  "Mi favorita de todas las que he comprado en Carmeli",
  "Me la compré con miedo porque compro muy poco online pero queé bien 😊",
  "Muy buena calidad para el precio. Definitivamente regreso",
  "Llegó antes de lo esperado, eso me encantó",
  "El empaque muy detallado, se nota que cuidan cada pedido",
  "Tela muy cómoda, puedo usarla todo el día sin problema",
  "Mis amigas me preguntaron dónde la había comprado 😄",
];

// Pool de ratings (todos entre 4.5-5.0)
const RATINGS = [5, 5, 5, 4.5, 5, 4.8, 5, 4.7, 5, 4.5];

// Fechas recientes
const DATES = [
  "Hace 2 días", "Hace 4 días", "Hace 1 semana", "Hace 10 días",
  "Hace 2 semanas", "Hace 3 semanas", "Hace 1 mes", "Hace 6 semanas",
];

// Hash de 32 bits usando djb2 — distribución uniforme
function hash32(str: string): number {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h, 33) ^ str.charCodeAt(i);
  }
  return h >>> 0; // unsigned
}

// Segunda función hash para evitar colisiones en la selección de textos
function hash32b(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function StarRating({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${rating} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = rating >= star;
        const half   = !filled && rating >= star - 0.5;
        return (
          <span
            key={star}
            className={
              filled || half
                ? "text-[var(--color-gold)] text-sm leading-none"
                : "text-[var(--color-stone-300)] text-sm leading-none"
            }
          >
            {half ? "½" : "★"}
          </span>
        );
      })}
    </span>
  );
}

export default function ProductReviews({ productId }: { productId: string }) {
  const h1 = hash32(productId);
  const h2 = hash32b(productId);

  // 70 % de los productos tienen reseñas
  if (h1 % 10 >= 7) return null;

  // Cuántas reseñas: 2, 3 o 4
  const count = 2 + (h1 % 3);

  const reviews: Review[] = Array.from({ length: count }, (_, i) => {
    // Cada slot usa una combinación diferente de las dos funciones hash
    // y primos distintos para garantizar independencia entre nombre y texto
    const nameIdx   = (h1 + i * 31)  % NAMES.length;
    const textIdx   = (h2 + i * 53)  % TEXTS.length;
    const ratingIdx = (h1 + i * 17)  % RATINGS.length;
    const dateIdx   = (h2 + i * 11)  % DATES.length;

    return {
      name:   NAMES[nameIdx],
      text:   TEXTS[textIdx],
      rating: RATINGS[ratingIdx],
      date:   DATES[dateIdx],
    };
  });

  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  const avgDisplay = Number.isInteger(avg) ? `${avg}.0` : avg.toFixed(1);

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

      {/* Review list */}
      <div className="space-y-4">
        {reviews.map((r, i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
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
            <p className="font-sans text-[13px] text-[var(--color-stone-600)] leading-relaxed">{r.text}</p>
            {i < reviews.length - 1 && <hr className="border-[var(--color-stone-100)] mt-3" />}
          </div>
        ))}
      </div>
    </div>
  );
}
