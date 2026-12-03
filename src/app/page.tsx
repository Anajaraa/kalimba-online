"use client";

import { useRef, useState } from "react";
import { Kalimba } from "@/components/Kalimba";
import { TeachPanel, type TeachPanelHandle } from "@/components/TeachPanel";
import { BUILTIN_SONGS } from "@/lib/songs";
import type { TineCount } from "@/lib/kalimba-theory";
import type { Song } from "@/lib/types";

const TINE_OPTIONS: TineCount[] = [8, 17, 21];

export default function Home() {
  const [tineCount, setTineCount] = useState<TineCount>(17);
  const [song, setSong] = useState<Song | null>(null);
  const [activePosition, setActivePosition] = useState<number | null>(null);
  const teachPanelRef = useRef<TeachPanelHandle>(null);

  const [songQuery, setSongQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pickBuiltin(s: Song) {
    setError(null);
    setSong(s);
    setTineCount(s.tineCount);
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!songQuery.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/cifra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ songName: songQuery.trim(), tineCount }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Não foi possível gerar a cifra.");
        return;
      }
      setSong({
        title: data.title,
        artist: data.artist,
        bpm: data.bpm,
        tineCount: data.tineCount,
        notes: data.notes,
        aviso: data.aviso,
      });
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <main className="flex flex-1 flex-col items-center px-4 py-10">
        <p className="mb-2 text-sm text-rose-400">✦ um pedacinho de calmaria</p>
        <h1 className="font-serif text-4xl text-neutral-800">Kalimba Online</h1>
        <p className="mt-1 text-sm italic text-neutral-500">
          Pequenas notas, um carinho no dia.
        </p>

        <div className="mt-8 w-full max-w-3xl">
          <Kalimba
            tineCount={tineCount}
            activePosition={activePosition}
            onPlayNote={(position) => teachPanelRef.current?.notifyPlayed(position)}
          />
          <p className="mt-2 text-center text-xs text-neutral-400">
            {tineCount} palhetas · Dó maior
          </p>
        </div>

        <div className="mt-6 flex items-center gap-2 rounded-full bg-white/60 p-1 text-sm">
          {TINE_OPTIONS.map((n) => (
            <button
              key={n}
              onClick={() => {
                setTineCount(n);
                setSong(null);
              }}
              className={`rounded-full px-3 py-1 transition ${
                tineCount === n
                  ? "bg-rose-300 font-medium text-white"
                  : "text-neutral-500 hover:bg-rose-50"
              }`}
            >
              {n} palhetas
            </button>
          ))}
        </div>

        <form
          onSubmit={handleGenerate}
          className="mt-6 flex w-full max-w-md flex-wrap items-center justify-center gap-2"
        >
          <input
            value={songQuery}
            onChange={(e) => setSongQuery(e.target.value)}
            placeholder="Nome da música que quer aprender..."
            disabled={loading}
            className="min-w-0 flex-1 rounded-full border border-rose-200 bg-white/80 px-4 py-2 text-sm outline-none focus:border-rose-300 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2 rounded-full bg-rose-300 px-4 py-2 text-sm font-medium text-white shadow hover:bg-rose-400 disabled:opacity-60"
          >
            {loading && (
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
            )}
            {loading ? "Gerando..." : "Gerar cifra"}
          </button>
        </form>
        {loading && (
          <p className="mt-2 text-center text-xs text-rose-400">
            Compondo sua cifra nota a nota... isso pode levar até 1 minuto ♪
          </p>
        )}
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <p className="mt-1 max-w-md text-center text-[11px] text-neutral-400">
          A cifra é gerada por IA a partir do nome da música — é uma aproximação, não uma
          transcrição oficial.
        </p>

        {song && (
          <div className="mt-8 w-full max-w-xl">
            <TeachPanel
              key={`${song.title}-${song.bpm}-${song.notes.length}`}
              ref={teachPanelRef}
              song={song}
              onHighlight={setActivePosition}
            />
          </div>
        )}
      </main>

      <section className="w-full bg-emerald-50/70 px-4 py-8">
        <div className="mx-auto flex max-w-xl flex-col items-center">
          <h2 className="mb-4 flex items-center gap-2 font-serif text-lg text-emerald-900">
            ♪ Musiquinhas
          </h2>
          <div className="flex flex-wrap justify-center gap-3">
            {BUILTIN_SONGS.map((s) => (
              <button
                key={s.title}
                onClick={() => pickBuiltin(s)}
                className="flex items-center gap-2 rounded-full border border-rose-200 bg-white px-4 py-2 text-sm text-rose-500 shadow-sm hover:bg-rose-50"
              >
                ▶ {s.title}
              </button>
            ))}
          </div>
        </div>
      </section>

      <footer className="w-full py-6 text-center text-xs text-neutral-400">
        Projetado por{" "}
        <a
          href="https://github.com/Anajaraa"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-rose-400"
        >
          Anajara Lucas
        </a>{" "}
        · produzido com auxílio Claude Code
      </footer>
    </div>
  );
}
