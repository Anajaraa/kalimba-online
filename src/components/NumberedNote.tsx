import { numberedNotation } from "@/lib/kalimba-theory";

/**
 * Nota na notação numérica padrão de kalimba (a que vem gravada nas
 * palhetas): o número 1..7, pontos em cima pra cada oitava acima e pontos
 * embaixo pra cada oitava abaixo do dó central.
 */
export function NumberedNote({ degree, className = "" }: { degree: number; className?: string }) {
  const { digit, octaveShift } = numberedNotation(degree);
  const above = Math.max(0, octaveShift);
  const below = Math.max(0, -octaveShift);
  const label =
    octaveShift === 0
      ? `${digit}`
      : `${digit}, ${Math.abs(octaveShift)} oitava${Math.abs(octaveShift) > 1 ? "s" : ""} ${octaveShift > 0 ? "acima" : "abaixo"}`;

  return (
    <span className={`numbered-note ${className}`} aria-label={label} title={label}>
      <span className="numbered-dots" aria-hidden>
        {"•".repeat(above)}
      </span>
      <span className="numbered-digit" aria-hidden>
        {digit}
      </span>
      <span className="numbered-dots" aria-hidden>
        {"•".repeat(below)}
      </span>
    </span>
  );
}
