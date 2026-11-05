"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

type CopyState = "idle" | "copied" | "error";

interface PromoCodeProps {
  code: string;
}

/**
 * Botón para copiar el código de la campaña.
 * - Usa Clipboard API cuando está disponible y el contexto es seguro.
 * - Si el permiso se deniega (o no hay Clipboard API), cae a un textarea
 *   temporal + execCommand("copy").
 * - Anuncia el resultado con aria-live.
 */
export default function PromoCode({ code }: PromoCodeProps) {
  const [state, setState] = useState<CopyState>("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  const fallbackCopy = (text: string): boolean => {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "0";
      textarea.style.left = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);

      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopy = async () => {
    let copied = false;

    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) copied = fallbackCopy(code);

    setState(copied ? "copied" : "error");

    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setState("idle"), 2200);
  };

  const statusMessage =
    state === "copied"
      ? `Código ${code} copiado al portapapeles.`
      : state === "error"
        ? `No se pudo copiar automáticamente. Selecciona y copia el código ${code} manualmente.`
        : "";

  return (
    <>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copiar código ${code}`}
        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-white/30 bg-white/5 text-white/85 transition-colors duration-300 hover:border-white/60 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-gold-light)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-charcoal)] sm:w-auto sm:px-3"
      >
        {state === "copied" ? (
          <Check size={15} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Copy size={15} strokeWidth={1.75} aria-hidden="true" />
        )}
        <span className="hidden font-sans text-[10px] uppercase tracking-[0.18em] sm:inline">
          {state === "copied" ? "Copiado" : "Copiar"}
        </span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </span>
    </>
  );
}
