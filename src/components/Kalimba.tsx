"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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

const VBW = 480; // largura do viewBox
const VBH = 560; // altura do viewBox — mais alta que larga pra caber orelhas e rosto

export function Kalimba({ tineCount, activePosition, onPlayNote }: KalimbaProps) {
  const tines = useMemo(() => buildTines(tineCount), [tineCount]);
  const keyMap = useMemo(() => buildKeyMap(tineCount), [tineCount]);
  const [pressedPosition, setPressedPosition] = useState<number | null>(null);

  const triggerPosition = useCallback(
    (position: number) => {
      const tine = tines.find((t) => t.position === position);
      if (!tine) return;
      unlockAudio();
      playKalimbaTone(tine.freq);
      onPlayNote?.(position);
      setPressedPosition(position);
      window.setTimeout(() => {
        setPressedPosition((current) => (current === position ? null : current));
      }, 160);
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

  const cx = VBW / 2;

  // geometria da barra e da área dos tubos, posicionadas sob o focinho do gato
  const barX = VBW * 0.1;
  const barW = VBW * 0.8;
  const barY = VBH * 0.5;
  const barH = VBH * 0.018;

  const tubesLeft = VBW * 0.133;
  const tubesRight = VBW * 0.867;
  const tubesTop = barY + barH;
  const tubesBottom = VBH * 0.84;
  const maxTubeH = tubesBottom - tubesTop;

  const gap = tineCount > 18 ? 2.5 : 3.5;
  const usableWidth = tubesRight - tubesLeft - gap * (tineCount - 1);
  const tubeW = usableWidth / tineCount;

  const headClipId = "kalimba-cat-head-clip";
  const headPath = useMemo(() => catHeadPath(cx), [cx]);

  return (
    <div className="relative mx-auto w-full max-w-xl select-none">
      <svg viewBox={`0 0 ${VBW} ${VBH}`} className="h-auto w-full drop-shadow-md" aria-hidden={false}>
        <defs>
          <linearGradient id="headGrad" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor="#e3b27e" />
            <stop offset="55%" stopColor="#c9935f" />
            <stop offset="100%" stopColor="#a9754a" />
          </linearGradient>
          <linearGradient id="earGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f6cdd6" />
            <stop offset="100%" stopColor="#f0b8c8" />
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
          <filter id="woodGrain" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.012 0.09"
              numOctaves={4}
              seed={7}
              result="noise"
            />
            <feColorMatrix
              in="noise"
              type="matrix"
              values="0 0 0 0 0.45
                      0 0 0 0 0.3
                      0 0 0 0 0.16
                      0 0 0 0.9 0"
              result="tintedNoise"
            />
            <feComposite in="tintedNoise" in2="SourceGraphic" operator="in" />
          </filter>
          <clipPath id={headClipId}>
            <path d={headPath} />
          </clipPath>
          <filter id="tubeGlow" x="-60%" y="-60%" width="220%" height="220%">
            <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#fb7185" floodOpacity="0.85" />
          </filter>
        </defs>

        {/* corpo da kalimba: rosto de gato com textura de madeira */}
        <path
          d={headPath}
          fill="url(#headGrad)"
          stroke="#8a5c37"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <g clipPath={`url(#${headClipId})`} opacity={0.5} style={{ mixBlendMode: "multiply" }}>
          <rect x={0} y={0} width={VBW} height={VBH} filter="url(#woodGrain)" />
        </g>
        <path
          d={headPath}
          fill="none"
          stroke="#fff3df"
          strokeWidth={3}
          strokeLinejoin="round"
          opacity={0.35}
          clipPath={`url(#${headClipId})`}
          transform="translate(-3,-3)"
        />

        {/* orelhinhas internas */}
        <path d={earInnerPath(cx, "left")} fill="url(#earGrad)" />
        <path d={earInnerPath(cx, "right")} fill="url(#earGrad)" />

        {/* olhos */}
        {[-1, 1].map((s) => (
          <g key={s} transform={`translate(${cx + s * 80}, 172)`}>
            <ellipse rx={16} ry={20} fill="#3f2f30" />
            <circle cx={-4 * s} cy={-6} r={4.5} fill="#ffffff" opacity={0.9} />
          </g>
        ))}

        {/* nariz */}
        <path d={`M ${cx - 12} 214 L ${cx + 12} 214 L ${cx} 228 Z`} fill="#e8879c" />

        {/* boca */}
        <path
          d={`M ${cx} 230 Q ${cx - 10} 242 ${cx - 22} 232 M ${cx} 230 Q ${cx + 10} 242 ${cx + 22} 232`}
          stroke="#3f2f30"
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
        />

        {/* bigodes */}
        {[-1, 1].flatMap((s) =>
          [-10, 2, 14].map((dy) => (
            <line
              key={`${s}-${dy}`}
              x1={cx + s * 70}
              y1={236 + dy}
              x2={cx + s * 135}
              y2={236 + dy * 1.6}
              stroke="#3f2f30"
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.55}
            />
          )),
        )}

        <rect x={barX} y={barY} width={barW} height={barH} rx={barH / 2} fill="url(#barGrad)" />

        {tines.map((tine) => {
          const tubeH = maxTubeH - (tine.distanceFromCenter / maxDistance) * maxTubeH * 0.6;
          const tubeX = tubesLeft + (tubeW + gap) * (tine.position - 1);
          const color = TINE_COLORS[(tine.position - 1) % TINE_COLORS.length];
          const isHighlighted = activePosition === tine.position;
          const isPressed = pressedPosition === tine.position;
          const isActive = isHighlighted || isPressed;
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
              filter={isActive ? "url(#tubeGlow)" : undefined}
              style={{
                cursor: "pointer",
                transform: isActive ? `translateY(${-VBH * 0.022}px) scale(1.06)` : undefined,
                transformOrigin: `${tubeX + tubeW / 2}px ${tubesTop + tubeH}px`,
                transition: "transform 140ms cubic-bezier(0.34, 1.56, 0.64, 1)",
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
                strokeWidth={isActive ? 3 : 1}
              />
              <g transform={`translate(${tubeX + tubeW / 2}, ${tubesTop + tubeH * 0.78})`}>
                <rect
                  x={-badgeW / 2}
                  y={-badgeH / 2}
                  width={badgeW}
                  height={badgeH}
                  rx={badgeH / 2}
                  fill={color}
                  stroke={isActive ? "#fb7185" : "#ffffffaa"}
                  strokeWidth={isActive ? 2.5 : 1}
                />
                {isActive && (
                  <rect
                    x={-badgeW / 2 - 4}
                    y={-badgeH / 2 - 4}
                    width={badgeW + 8}
                    height={badgeH + 8}
                    rx={(badgeH + 8) / 2}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth={2}
                    opacity={0.7}
                  />
                )}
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

/**
 * Spline de Catmull-Rom fechada, convertida pra uma sequência de curvas
 * cúbicas — usada pra desenhar a silhueta orgânica do rosto de gato a
 * partir de poucos pontos de controle, em vez de path data cravado.
 */
function catmullRomClosed(points: Point[]): string {
  const n = points.length;
  const segments: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    segments.push(
      `C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    );
  }
  return segments.join(" ") + " Z";
}

function catHeadPath(cx: number): string {
  const points: Point[] = [
    { x: cx, y: 80 }, // vale entre as orelhas
    { x: cx + 115, y: 30 }, // ponta orelha direita
    { x: cx + 170, y: 110 }, // base externa orelha direita
    { x: cx + 218, y: 260 }, // bochecha direita
    { x: cx + 160, y: 460 }, // mandíbula direita
    { x: cx, y: 500 }, // queixo
    { x: cx - 160, y: 460 }, // mandíbula esquerda
    { x: cx - 218, y: 260 }, // bochecha esquerda
    { x: cx - 170, y: 110 }, // base externa orelha esquerda
    { x: cx - 115, y: 30 }, // ponta orelha esquerda
  ];
  return catmullRomClosed(points);
}

function earInnerPath(cx: number, side: "left" | "right"): string {
  const s = side === "right" ? 1 : -1;
  const p0 = { x: cx + s * 130, y: 65 };
  const p1 = { x: cx + s * 150, y: 95 };
  const p2 = { x: cx + s * 110, y: 105 };
  return `M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y} Q ${p0.x + s * 10} ${p0.y + 20} ${p0.x} ${p0.y} Z`;
}
