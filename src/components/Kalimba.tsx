"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  buildKeyMap,
  buildTines,
  orderTinesForArrangement,
  type Arrangement,
  type TineCount,
} from "@/lib/kalimba-theory";
import { playKalimbaTone, unlockAudio } from "@/lib/audio";

export type LabelType = "number" | "letter";

interface KalimbaProps {
  tineCount: TineCount;
  rootMidi?: number;
  arrangement?: Arrangement;
  labelType?: LabelType;
  activePosition?: number | null;
  /** Incrementa a cada novo destaque externo, mesmo repetindo a mesma cifra em seguida. */
  highlightSeq?: number;
  onPlayNote?: (position: number) => void;
}

const STAR_SHAPE =
  "M268 51 Q300 2 332 51 L397 154 Q406 169 425 173 L542 192 Q593 201 567 248 L495 352 Q485 367 488 387 L501 505 Q507 561 454 543 L319 493 Q300 486 281 493 L146 543 Q93 561 99 505 L112 387 Q115 367 105 352 L33 248 Q7 201 58 192 L175 173 Q194 169 203 154 Z";

const CONFETTI = Array.from({ length: 108 }, (_, i) => ({
  x: 55 + (i % 9) * 61 + Math.sin(i * 3) * 14,
  y: 58 + Math.floor(i / 9) * 43 + Math.cos(i * 2) * 12,
  size: i % 7 === 0 ? 11 : i % 3 === 0 ? 7 : 4,
  rotation: (i * 37) % 90,
  color: i % 5,
}));

const SOLFEGE_TO_LETTER: Record<string, string> = {
  DÓ: "C",
  RÉ: "D",
  MI: "E",
  FÁ: "F",
  SOL: "G",
  LÁ: "A",
  SI: "B",
};

function splitNoteName(noteName: string): { solfege: string; octave: string } {
  const octave = noteName.match(/\d+$/)?.[0] ?? "";
  const solfege = noteName.slice(0, noteName.length - octave.length);
  return { solfege, octave };
}

export function Kalimba({
  tineCount,
  rootMidi = 60,
  arrangement = "alternating",
  labelType = "number",
  activePosition,
  highlightSeq,
  onPlayNote,
}: KalimbaProps) {
  const id = useId().replace(/:/g, "");
  const tines = useMemo(() => buildTines(tineCount, rootMidi), [tineCount, rootMidi]);
  const orderedTines = useMemo(
    () => orderTinesForArrangement(tines, arrangement),
    [tines, arrangement],
  );
  const keyMap = useMemo(() => buildKeyMap(tineCount), [tineCount]);
  const maxDistance = Math.max(...tines.map((t) => t.distanceFromCenter), 1);
  const [hits, setHits] = useState<Record<number, number>>({});
  const [prevActivePosition, setPrevActivePosition] = useState(activePosition);
  const [prevHighlightSeq, setPrevHighlightSeq] = useState(highlightSeq);

  const bump = useCallback((position: number) => {
    setHits((h) => ({ ...h, [position]: (h[position] ?? 0) + 1 }));
  }, []);

  // Marca a palheta destacada pela cifra como "tocada" ajustando o estado
  // durante a renderizacao (em vez de um efeito), evitando o cascading
  // render de chamar setState dentro de um useEffect. Também reage a
  // highlightSeq (não só ao valor de activePosition) pra animar de novo
  // quando a mesma cifra se repete em seguida.
  if (activePosition !== prevActivePosition || highlightSeq !== prevHighlightSeq) {
    setPrevActivePosition(activePosition);
    setPrevHighlightSeq(highlightSeq);
    if (activePosition != null) {
      setHits((h) => ({ ...h, [activePosition]: (h[activePosition] ?? 0) + 1 }));
    }
  }

  const triggerPosition = useCallback(
    (position: number) => {
      const tine = tines.find((t) => t.position === position);
      if (!tine) return;
      unlockAudio();
      playKalimbaTone(tine.freq);
      onPlayNote?.(position);
      bump(position);
    },
    [tines, onPlayNote, bump],
  );

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      const key = e.key.toLowerCase();
      const position = keyMap.get(key);
      if (position) triggerPosition(position);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [keyMap, triggerPosition]);

  return (
    <div className="kalimba-star relative mx-auto w-full" aria-label="Kalimba em formato de estrela">
      <svg className="star-body" viewBox="0 0 600 580" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-clip`}>
            <path d={STAR_SHAPE} />
          </clipPath>
          <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="glass-light" />
            <stop offset="0.45" className="glass-clear" />
            <stop offset="0.75" className="glass-light" />
            <stop offset="1" className="glass-clear" />
          </linearGradient>
          <linearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0" className="glass-rim-shadow" />
            <stop offset="0.24" className="glass-rim-light" />
            <stop offset="0.5" className="glass-rim-shadow" />
            <stop offset="0.74" className="glass-rim-light" />
            <stop offset="1" className="glass-rim-shadow" />
          </linearGradient>
        </defs>

        <path
          className="star-outline"
          d={STAR_SHAPE}
          fill={`url(#${id}-glass)`}
          stroke={`url(#${id}-edge)`}
        />

        <g clipPath={`url(#${id}-clip)`}>
          {CONFETTI.map((star, i) => (
            <path
              key={i}
              className={`glass-confetti confetti-${star.color}`}
              d="M0 -1 L0.29 -0.31 L0.95 -0.31 L0.47 0.15 L0.59 0.81 L0 0.46 L-0.59 0.81 L-0.47 0.15 L-0.95 -0.31 L-0.29 -0.31 Z"
              transform={`translate(${star.x} ${star.y}) rotate(${star.rotation}) scale(${star.size})`}
            />
          ))}
          <path className="glass-reflection" d="M230 70 L70 480 L115 530 L318 42 Z" />
        </g>

        <path
          className="star-inner-rim"
          d={STAR_SHAPE}
          transform="translate(300 290) scale(0.968) translate(-300 -290)"
        />
        <path
          className="star-glint"
          d="M283 48 Q297 30 311 48 M46 216 Q31 225 48 252 M114 479 L111 511 Q111 531 132 527"
        />
      </svg>

      <div className="star-tines">
        <div className="tine-row">
          {orderedTines.map((tine) => {
            const heightPct = 100 - (tine.distanceFromCenter / maxDistance) * 58;
            const { solfege, octave } = splitNoteName(tine.noteName);
            const nonce = hits[tine.position] ?? 0;
            const isActive = tine.position === activePosition;
            return (
              <button
                key={tine.position}
                type="button"
                aria-label={`Tocar ${solfege}${octave}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  triggerPosition(tine.position);
                }}
                onClick={(e) => {
                  if (e.detail === 0) triggerPosition(tine.position);
                }}
                className="tine relative min-w-0 flex-1 cursor-pointer touch-none select-none p-0 outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                style={{ height: `${heightPct}%` }}
              >
                <span
                  key={nonce}
                  className={`tine-face absolute inset-0 ${nonce ? "tine-hit" : ""} ${isActive ? "tine-active" : ""}`}
                />
                <span className="tine-key pointer-events-none absolute inset-x-0 top-[26%] text-center font-semibold">
                  {labelType === "number"
                    ? tine.position
                    : `${SOLFEGE_TO_LETTER[solfege] ?? solfege}${octave}`}
                </span>
                <span className="tine-note pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
                  <span>{solfege}</span>
                  <span>{octave}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div aria-hidden className="kalimba-bridge" />
      </div>
    </div>
  );
}
