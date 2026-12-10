"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  buildKeyMap,
  buildTines,
  letterNameForMidi,
  numberedNotationText,
  orderTinesForArrangement,
  type Arrangement,
  type TineCount,
} from "@/lib/kalimba-theory";
import { playKalimbaTone, unlockAudio } from "@/lib/audio";
import { NumberedNote } from "./NumberedNote";

/**
 * "numbered" = etiqueta padrão das kalimbas (1..7 com pontos de oitava, com a
 * letra pequena em cima, como nos adesivos de fábrica); "letter" = C4, D4...;
 * "solfege" = DÓ, RÉ, MI...
 */
export type LabelType = "numbered" | "letter" | "solfege";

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

// Contorno do corpo: uma tábua de kalimba com ombros arredondados e base
// curva — a silhueta clássica do instrumento de placa.
const BODY_SHAPE =
  "M118 22 H482 Q562 22 562 112 V356 Q562 442 476 442 H124 Q38 442 38 356 V112 Q38 22 118 22 Z";

// Linhas de veio "catedral" desenhadas à mão, correndo no sentido da tábua.
const GRAIN_LINES = [
  "M300 24 C286 150 314 300 300 440",
  "M232 26 C214 160 246 300 236 438",
  "M368 26 C386 160 354 300 364 438",
  "M168 34 C156 170 180 300 172 432",
  "M432 34 C444 170 420 300 428 432",
  "M110 60 C104 180 120 300 114 410",
  "M490 60 C496 180 480 300 486 410",
];

function numberedText(degree: number): string {
  return numberedNotationText(degree);
}

function splitNoteName(noteName: string): { solfege: string; octave: string } {
  const octave = noteName.match(/\d+$/)?.[0] ?? "";
  const solfege = noteName.slice(0, noteName.length - octave.length);
  return { solfege, octave };
}

export function Kalimba({
  tineCount,
  rootMidi = 60,
  arrangement = "alternating",
  labelType = "numbered",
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
  // Conta cada pluck/destaque para reiniciar o anel de ressonância da boca.
  const [ring, setRing] = useState(0);
  const [prevActivePosition, setPrevActivePosition] = useState(activePosition);
  const [prevHighlightSeq, setPrevHighlightSeq] = useState(highlightSeq);

  const bump = useCallback((position: number) => {
    setHits((h) => ({ ...h, [position]: (h[position] ?? 0) + 1 }));
    setRing((r) => r + 1);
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
      setRing((r) => r + 1);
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
    <div className="kalimba kalimba-stage relative mx-auto w-full" aria-label="Kalimba de madeira">
      <svg className="kalimba-body" viewBox="0 0 600 462" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-clip`}>
            <path d={BODY_SHAPE} />
          </clipPath>
          <linearGradient id={`${id}-wood`} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" className="wood-light" />
            <stop offset="0.5" className="wood-mid" />
            <stop offset="1" className="wood-dark" />
          </linearGradient>
          <radialGradient id={`${id}-hole`} cx="0.5" cy="0.44" r="0.6">
            <stop offset="0" className="soundhole-fill" />
            <stop offset="0.78" className="soundhole-fill" />
            <stop offset="1" className="soundhole-edge" />
          </radialGradient>
          {/* Veio fino procedural: turbulência tingida de marrom, em multiply. */}
          <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%">
            <feTurbulence
              type="turbulence"
              baseFrequency="0.012 0.14"
              numOctaves="2"
              seed="11"
              result="n"
            />
            <feColorMatrix
              in="n"
              type="matrix"
              values="0 0 0 0 0.29 0 0 0 0 0.16 0 0 0 0 0.08 0 0 0 0.55 0"
            />
          </filter>
        </defs>

        {/* corpo de madeira */}
        <path className="body-fill" d={BODY_SHAPE} fill={`url(#${id}-wood)`} />

        <g clipPath={`url(#${id}-clip)`}>
          {/* veio catedral desenhado */}
          {GRAIN_LINES.map((d, i) => (
            <path
              key={i}
              className="body-grain-line"
              d={d}
              strokeWidth={i % 2 === 0 ? 3 : 1.6}
            />
          ))}
          {/* textura fina de veio */}
          <rect className="body-grain" x="0" y="0" width="600" height="462" filter={`url(#${id}-grain)`} />
          {/* boca de ressonância escavada, logo abaixo das palhetas */}
          <circle cx="300" cy="372" r="52" fill={`url(#${id}-hole)`} />
          <circle className="soundhole-ring" cx="300" cy="372" r="52" />
          <circle
            key={ring}
            className={`soundhole-glow ${ring ? "is-ringing" : ""}`}
            cx="300"
            cy="372"
            r="52"
          />
        </g>

        {/* chanfro interno (madeira roteada) */}
        <path
          className="body-chamfer"
          d={BODY_SHAPE}
          transform="translate(300 231) scale(0.955) translate(-300 -231)"
        />
      </svg>

      <div className="tine-area">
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
                <span className="tine-key pointer-events-none absolute inset-x-0 top-[22%] text-center font-semibold">
                  {labelType === "numbered" ? letterNameForMidi(tine.midi) : numberedText(tine.degree)}
                </span>
                <span className="tine-note pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
                  {labelType === "numbered" ? (
                    <NumberedNote degree={tine.degree} className="tine-numbered" />
                  ) : labelType === "letter" ? (
                    <span className="tine-letter">{letterNameForMidi(tine.midi)}</span>
                  ) : (
                    <>
                      <span>{solfege}</span>
                      <span>{octave}</span>
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div aria-hidden className="kalimba-bridge">
          <span className="bridge-screw left" />
          <span className="bridge-screw right" />
        </div>
      </div>
    </div>
  );
}
