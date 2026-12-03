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

const VB = 480; // tamanho do viewBox (quadrado) — tudo escala a partir daqui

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

  // geometria da barra e da área dos tubos, tudo em unidades do viewBox
  const barX = VB * 0.1;
  const barW = VB * 0.8;
  const barY = VB * 0.24;
  const barH = VB * 0.02;

  const tubesLeft = VB * 0.12;
  const tubesRight = VB * 0.88;
  const tubesTop = barY + barH;
  const tubesBottom = VB * 0.92;
  const maxTubeH = tubesBottom - tubesTop;

  const gap = tineCount > 18 ? 2.5 : 3.5;
  const usableWidth = tubesRight - tubesLeft - gap * (tineCount - 1);
  const tubeW = usableWidth / tineCount;

  return (
    <div className="relative mx-auto w-full max-w-xl select-none">
      <svg viewBox={`0 0 ${VB} ${VB}`} className="h-auto w-full drop-shadow-md" aria-hidden={false}>
        <defs>
          <linearGradient id="starBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fffaf6" />
            <stop offset="100%" stopColor="#fbe9e4" />
          </linearGradient>
          <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c7a894" />
            <stop offset="100%" stopColor="#a9876f" />
          </linearGradient>
          <linearGradient id="tubeShine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#cfc9c0" />
            <stop offset="30%" stopColor="#f7f4ef" />
            <stop offset="50%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#f7f4ef" />
            <stop offset="100%" stopColor="#cfc9c0" />
          </linearGradient>
        </defs>

        <path
          d={roundedStarPath(VB * 0.5, VB * 0.49, VB * 0.46, VB * 0.245, 5, -90, 0.35)}
          fill="url(#starBody)"
          stroke="#e3b7ab"
          strokeWidth={VB * 0.003}
          strokeLinejoin="round"
        />

        <rect x={barX} y={barY} width={barW} height={barH} rx={barH / 2} fill="url(#barGrad)" />

        {tines.map((tine) => {
          const tubeH = maxTubeH - (tine.distanceFromCenter / maxDistance) * maxTubeH * 0.6;
          const tubeX = tubesLeft + (tubeW + gap) * (tine.position - 1);
          const color = TINE_COLORS[(tine.position - 1) % TINE_COLORS.length];
          const isActive = activePosition === tine.position;
          const badgeW = tubeW * 0.95;
          const badgeH = tubeW * 0.95;
          const badgeFont = tubeW * 0.4;

          return (
            <g
              key={tine.position}
              role="button"
              aria-label={`Palheta ${tine.position}, nota ${tine.noteName}`}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerPosition(tine.position);
              }}
              style={{
                cursor: "pointer",
                transform: isActive ? `translateY(${VB * 0.012}px)` : undefined,
                transition: "transform 80ms ease-out",
              }}
            >
              <rect
                x={tubeX}
                y={tubesTop}
                width={tubeW}
                height={tubeH}
                rx={tubeW / 2}
                fill="url(#tubeShine)"
                stroke={isActive ? "#fb7185" : "#00000022"}
                strokeWidth={isActive ? 2 : 1}
              />
              <g transform={`translate(${tubeX + tubeW / 2}, ${tubesTop + tubeH * 0.78})`}>
                <rect
                  x={-badgeW / 2}
                  y={-badgeH / 2}
                  width={badgeW}
                  height={badgeH}
                  rx={badgeH / 2}
                  fill={color}
                  stroke="#ffffffaa"
                />
                <text
                  y={-badgeFont * 0.12}
                  textAnchor="middle"
                  fontSize={badgeFont * 0.62}
                  fontWeight={700}
                  fill="#44403c"
                >
                  {tine.noteName}
                </text>
                <text
                  y={badgeFont * 0.6}
                  textAnchor="middle"
                  fontSize={badgeFont * 0.55}
                  fontWeight={600}
                  fill="#57534e"
                >
                  {keyForPosition(tineCount, tine.position)}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface Point {
  x: number;
  y: number;
}

function starVertices(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  rotateDeg: number,
): Point[] {
  const points: Point[] = [];
  const step = Math.PI / spikes;
  const rotation = (rotateDeg * Math.PI) / 180;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = i * step + rotation;
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  return points;
}

/**
 * Monta um "d" de SVG para uma estrela com pontas arredondadas e macias,
 * cortando cada vértice e conectando com uma curva quadrática — dá o
 * visual de corpo de instrumento, não de polígono pontudo.
 */
function roundedStarPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  rotateDeg: number,
  cornerFraction: number,
): string {
  const vertices = starVertices(cx, cy, outerR, innerR, spikes, rotateDeg);
  const n = vertices.length;
  const cut = (from: Point, to: Point) => ({
    x: from.x + (to.x - from.x) * cornerFraction,
    y: from.y + (to.y - from.y) * cornerFraction,
  });

  const segments: string[] = [];
  const first = cut(vertices[0], vertices[n - 1]);
  segments.push(`M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`);

  for (let i = 0; i < n; i++) {
    const current = vertices[i];
    const next = vertices[(i + 1) % n];
    const before = cut(current, vertices[(i - 1 + n) % n]);
    const after = cut(current, next);
    segments.push(`L ${before.x.toFixed(2)} ${before.y.toFixed(2)}`);
    segments.push(
      `Q ${current.x.toFixed(2)} ${current.y.toFixed(2)} ${after.x.toFixed(2)} ${after.y.toFixed(2)}`,
    );
  }
  segments.push("Z");
  return segments.join(" ");
}
