"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  buildKeyMap,
  buildTines,
  keyForPosition,
  type TineCount,
} from "@/lib/kalimba-theory";
import { playKalimbaTone, unlockAudio } from "@/lib/audio";

const TINE_COLORS = [
  "#A7D8E8", // dó - azul
  "#B6E3C6", // ré - verde
  "#F6E6A1", // mi - amarelo
  "#F3C9A1", // fá - pêssego
  "#F0B8C8", // sol - rosa
  "#CDB6E8", // lá - lilás
  "#9FE0D6", // ti - menta
];

interface KalimbaProps {
  tineCount: TineCount;
  activePosition?: number | null;
  onPlayNote?: (position: number) => void;
}

export function Kalimba({ tineCount, activePosition, onPlayNote }: KalimbaProps) {
  const tines = useMemo(() => buildTines(tineCount), [tineCount]);
  const keyMap = useMemo(() => buildKeyMap(tineCount), [tineCount]);

  const triggerPosition = useCallback(
    (position: number) => {
      const tine = tines.find((t) => t.position === position);
      if (!tine) return;
      unlockAudio();
      playKalimbaTone(tine.freq);
      onPlayNote?.(position);
    },
    [tines, onPlayNote],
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

  const maxDistance = Math.max(...tines.map((t) => t.distanceFromCenter), 1);

  return (
    <div className="relative mx-auto flex aspect-square w-full max-w-xl items-center justify-center select-none">
      <svg
        viewBox="0 0 100 100"
        className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-sm"
        aria-hidden
      >
        <polygon
          points={starPoints(50, 50, 48, 22, 5, -90)}
          fill="#fdf6f3"
          stroke="#e8c9c0"
          strokeWidth="1.2"
        />
      </svg>

      {/* barra de fixação das palhetas */}
      <div className="absolute left-[10%] right-[10%] top-[26%] z-10 h-[3%] rounded-full bg-[#b89a8a] shadow" />

      <div className="absolute left-[11%] right-[11%] top-[27%] bottom-[6%] z-10 flex items-start justify-center gap-[2px]">
        {tines.map((tine) => {
          const heightPct = 100 - (tine.distanceFromCenter / maxDistance) * 50;
          const color = TINE_COLORS[(tine.position - 1) % TINE_COLORS.length];
          const isActive = activePosition === tine.position;
          return (
            <button
              key={tine.position}
              type="button"
              aria-label={`Palheta ${tine.position}, nota ${tine.noteName}`}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerPosition(tine.position);
              }}
              className={`group relative flex min-w-0 flex-1 flex-col items-center justify-end rounded-b-full border border-black/10 shadow-sm transition-transform duration-75 active:translate-y-1 ${
                isActive ? "-translate-y-2 ring-2 ring-rose-400" : ""
              }`}
              style={{
                height: `${heightPct}%`,
                background: `linear-gradient(to bottom, #efece8 0%, ${color} 90%)`,
              }}
            >
              <span className="mb-2 flex flex-col items-center gap-0.5 text-[9px] font-medium whitespace-nowrap text-neutral-700">
                <span className="rounded bg-white/80 px-1">{tine.noteName}</span>
                <span className="text-neutral-500">{keyForPosition(tineCount, tine.position)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function starPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  rotateDeg: number,
): string {
  const points: string[] = [];
  const step = Math.PI / spikes;
  const rotation = (rotateDeg * Math.PI) / 180;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = i * step + rotation;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    points.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return points.join(" ");
}
