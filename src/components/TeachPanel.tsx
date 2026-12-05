"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { Song } from "@/lib/types";
import { buildTines } from "@/lib/kalimba-theory";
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

    function switchMode(next: Mode) {
      reset();
      setMode(next);
    }

    return (
      <div className="w-full rounded-2xl bg-white/70 p-4 shadow-sm">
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
