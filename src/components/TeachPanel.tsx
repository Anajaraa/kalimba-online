"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { Song } from "@/lib/types";
import { buildTines, letterNameForMidi } from "@/lib/kalimba-theory";
import { NumberedNote } from "./NumberedNote";
import { playKalimbaTone, unlockAudio } from "@/lib/audio";

interface TeachPanelProps {
  song: Song;
  rootMidi?: number;
  onHighlight: (position: number | null) => void;
}

export interface TeachPanelHandle {
  /** chamado pelo instrumento sempre que uma palheta é tocada (teclado/mouse/touch) */
  notifyPlayed: (position: number) => void;
}

type Mode = "ouvir" | "praticar";

export const TeachPanel = forwardRef<TeachPanelHandle, TeachPanelProps>(
  function TeachPanel({ song, rootMidi = 60, onHighlight }, ref) {
    const [mode, setMode] = useState<Mode>("ouvir");
    const [isPlaying, setIsPlaying] = useState(false);
    const [index, setIndex] = useState(0);
    const [tempoMultiplier, setTempoMultiplier] = useState(1);
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const tabsRef = useRef<HTMLDivElement>(null);

    const tines = buildTines(song.tineCount, rootMidi);
    const total = song.notes.length;
    const finished = index >= total;

    function reset() {
      setIsPlaying(false);
      setIndex(0);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    }

    useImperativeHandle(ref, () => ({
      notifyPlayed(position: number) {
        if (mode !== "praticar" || finished) return;
        const expected = song.notes[index]?.position;
        if (position === expected) {
          setIndex((i) => i + 1);
        }
      },
    }));

    // Modo ouvir: toca automaticamente nota a nota.
    useEffect(() => {
      if (mode !== "ouvir" || !isPlaying || index >= total) return;
      const note = song.notes[index];
      const tine = tines.find((t) => t.position === note.position);
      onHighlight(note.position);
      if (tine) {
        unlockAudio();
        playKalimbaTone(tine.freq);
      }
      const msPerBeat = (60_000 / song.bpm) * note.beats;
      timeoutRef.current = setTimeout(() => {
        if (index + 1 >= total) setIsPlaying(false);
        setIndex((i) => i + 1);
      }, msPerBeat / tempoMultiplier);

      return () => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, isPlaying, index, total, song, tempoMultiplier]);

    useEffect(() => {
      if (mode !== "ouvir" && index >= total) onHighlight(null);
      if (mode === "praticar") {
        onHighlight(finished ? null : song.notes[index]?.position ?? null);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, index]);

    // Mantém a nota atual da cifra visível, rolando só a caixa da cifra
    // (não a página inteira).
    useEffect(() => {
      const box = tabsRef.current;
      const chip = box?.querySelector<HTMLElement>(`[data-tab-index="${index}"]`);
      if (!box || !chip) return;
      const top = chip.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top + chip.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
      }
    }, [index]);

    function jumpTo(i: number) {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      setIndex(i);
      if (mode === "ouvir") onHighlight(song.notes[i]?.position ?? null);
    }

    function switchMode(next: Mode) {
      reset();
      setMode(next);
    }

    return (
      <div className="wood-panel w-full rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="font-serif text-lg text-neutral-800">{song.title}</p>
            {song.artist && <p className="text-xs text-neutral-500">{song.artist}</p>}
            {song.source && (
              <p className="mt-1 text-[10px] text-neutral-400">
                {song.source === "midi"
                  ? "Importada de MIDI"
                  : song.source === "preview"
                    ? "Prévia de áudio, transcrita automaticamente"
                    : song.source === "catalog"
                      ? "Melodia do catálogo"
                      : song.source === "recording"
                        ? "Gravação sua"
                        : "Gerada por IA"}
                {song.accuracy === "transposed" && " · transposta"}
                {song.accuracy === "approximate" && " · aproximada"}
              </p>
            )}
          </div>
          <div className="flex gap-1 rounded-full bg-rose-50 p-1 text-sm">
            <button
              onClick={() => switchMode("ouvir")}
              className={`rounded-full px-3 py-1 transition ${
                mode === "ouvir" ? "bg-rose-200 font-medium" : "text-neutral-500"
              }`}
            >
              Ouvir
            </button>
            <button
              onClick={() => switchMode("praticar")}
              className={`rounded-full px-3 py-1 transition ${
                mode === "praticar" ? "bg-rose-200 font-medium" : "text-neutral-500"
              }`}
            >
              Praticar
            </button>
          </div>
        </div>

        {song.aviso && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            ⚠ {song.aviso}
          </p>
        )}

        <div
          ref={tabsRef}
          className="mb-3 max-h-40 overflow-y-auto rounded-xl bg-rose-50/60 p-2"
          aria-label="Cifra da música"
        >
          <div className="flex flex-wrap items-end gap-1">
            {song.notes.map((note, i) => {
              const tine = tines.find((t) => t.position === note.position);
              if (!tine) return null;
              const isCurrent = i === index && !finished;
              const isDone = i < index;
              const phraseBreak = note.beats >= 1.5;
              return (
                <button
                  key={i}
                  type="button"
                  data-tab-index={i}
                  onClick={() => jumpTo(i)}
                  title={`${letterNameForMidi(tine.midi)} · ${note.beats} tempo${note.beats === 1 ? "" : "s"}`}
                  className={`flex min-w-7 flex-col items-center rounded-md px-1 pb-0.5 pt-1 text-base transition ${
                    isCurrent
                      ? "scale-110 bg-rose-300 text-white shadow"
                      : isDone
                        ? "text-neutral-400"
                        : "text-neutral-700 hover:bg-rose-100"
                  } ${phraseBreak ? "mr-3" : ""}`}
                >
                  <NumberedNote degree={tine.degree} />
                  <span className={`text-[8px] ${isCurrent ? "text-white/90" : "text-neutral-400"}`}>
                    {letterNameForMidi(tine.midi)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-rose-100">
          <div
            className="h-full rounded-full bg-rose-300 transition-all"
            style={{ width: `${total ? (Math.min(index, total) / total) * 100 : 0}%` }}
          />
        </div>

        {mode === "ouvir" ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                unlockAudio();
                if (finished) setIndex(0);
                setIsPlaying((p) => !p);
              }}
              className="rounded-full bg-rose-300 px-4 py-1.5 text-sm font-medium text-white shadow hover:bg-rose-400"
            >
              {isPlaying ? "Pausar" : finished ? "Tocar de novo" : "Tocar"}
            </button>
            <button
              onClick={reset}
              className="rounded-full border border-rose-200 px-3 py-1.5 text-sm text-rose-400 hover:bg-rose-50"
            >
              Reiniciar
            </button>
            <label className="flex items-center gap-2 text-xs text-neutral-500">
              Velocidade
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.1}
                value={tempoMultiplier}
                onChange={(e) => setTempoMultiplier(Number(e.target.value))}
              />
            </label>
            <span className="text-xs text-neutral-400">
              {Math.min(index, total)}/{total}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <button
              onClick={reset}
              className="rounded-full border border-rose-200 px-3 py-1.5 text-sm text-rose-400 hover:bg-rose-50"
            >
              Reiniciar
            </button>
            <span className="text-sm text-neutral-600">
              {finished
                ? "Você tocou a música toda! 🎉"
                : `Toque a palheta destacada — nota ${index + 1}/${total}`}
            </span>
          </div>
        )}
      </div>
    );
  },
);
