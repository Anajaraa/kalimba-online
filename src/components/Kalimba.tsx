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

  const minTineWidth = 34;

  return (
    <div className="mx-auto w-full max-w-2xl select-none overflow-x-auto px-4 pb-6">
      <div className="mx-auto" style={{ minWidth: `${tineCount * minTineWidth}px` }}>
        {/* barra de fixação das palhetas */}
        <div className="mx-auto h-3 w-[96%] rounded-full bg-gradient-to-b from-[#c7a894] to-[#a9876f] shadow-md" />

        <div className="flex items-start justify-center gap-[3px]">
          {tines.map((tine) => {
            const heightPx = 150 - (tine.distanceFromCenter / maxDistance) * 90;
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
                className={`group relative flex flex-1 justify-center rounded-full border border-black/10 shadow transition-transform duration-75 active:translate-y-1 ${
                  isActive ? "-translate-y-2 ring-2 ring-rose-400" : ""
                }`}
                style={{
                  height: `${heightPx}px`,
                  minWidth: `${minTineWidth - 4}px`,
                  background:
                    "linear-gradient(to right, #cfc9c0 0%, #f7f4ef 30%, #ffffff 50%, #f7f4ef 70%, #cfc9c0 100%)",
                }}
              >
                <span
                  className="absolute bottom-[18%] flex flex-col items-center gap-0.5 rounded-full px-1.5 py-1 text-[9px] leading-none font-semibold whitespace-nowrap text-neutral-700 shadow-sm"
                  style={{ background: color }}
                >
                  <span>{tine.noteName}</span>
                  <span className="text-neutral-600">{keyForPosition(tineCount, tine.position)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
