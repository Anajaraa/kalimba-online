"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Kalimba, type LabelType } from "@/components/Kalimba";
import { TeachPanel, type TeachPanelHandle } from "@/components/TeachPanel";
import { BUILTIN_SONGS } from "@/lib/songs";
import { parseMidiToSong } from "@/lib/midi-import";
import {
  MAX_RECORDING_MS,
  deleteRecording,
  loadRecordings,
  saveRecording,
  tapsToSong,
  type RecordedTap,
} from "@/lib/recordings";
import { renderSongToMp3 } from "@/lib/export-audio";
import { recordSongToVideo } from "@/lib/export-video";
import { setSoundfont, type SoundfontId } from "@/lib/audio";
import { noteNameForMidi, type Arrangement, type TineCount } from "@/lib/kalimba-theory";
import type { Song } from "@/lib/types";

function slugify(title: string): string {
  const slug = title
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return slug || "gravacao";
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatSeconds(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const TINE_OPTIONS: TineCount[] = [8, 17, 21];

const ARRANGEMENT_OPTIONS: { id: Arrangement; label: string }[] = [
  { id: "alternating", label: "Alternado" },
  { id: "ascending", label: "Ascendente" },
  { id: "descending", label: "Descendente" },
];

const LABEL_TYPE_OPTIONS: { id: LabelType; label: string }[] = [
  { id: "numbered", label: "Cifra (1 2 3)" },
  { id: "letter", label: "Letra (C D E)" },
  { id: "solfege", label: "Solfejo (Dó Ré Mi)" },
];

const SOUNDFONT_OPTIONS: { id: SoundfontId; label: string }[] = [
  { id: "kalimba", label: "Kalimba (GM)" },
  { id: "keylimba", label: "Keylimba" },
];

// Notas-base disponíveis pra afinação, de Dó3 a Dó5.
const BASE_NOTE_OPTIONS = Array.from({ length: 25 }, (_, i) => 48 + i);

export default function Home() {
  const [tineCount, setTineCount] = useState<TineCount>(17);
  const [song, setSong] = useState<Song | null>(null);
  const [activePosition, setActivePosition] = useState<number | null>(null);
  const [highlightSeq, setHighlightSeq] = useState(0);
  const handleHighlight = useCallback((position: number | null) => {
    setActivePosition(position);
    setHighlightSeq((s) => s + 1);
  }, []);
  const teachPanelRef = useRef<TeachPanelHandle>(null);

  const [rootMidi, setRootMidi] = useState(60);
  const [arrangement, setArrangement] = useState<Arrangement>("alternating");
  const [labelType, setLabelType] = useState<LabelType>("numbered");
  const [soundfontId, setSoundfontId] = useState<SoundfontId>("kalimba");

  useEffect(() => {
    setSoundfont(soundfontId);
  }, [soundfontId]);

  const [songQuery, setSongQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [generateStage, setGenerateStage] = useState<string | null>(null);
  const [noPreviewFound, setNoPreviewFound] = useState<{ title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importingMidi, setImportingMidi] = useState(false);
  const midiInputRef = useRef<HTMLInputElement>(null);
  const [importingAudio, setImportingAudio] = useState(false);
  const [audioImportProgress, setAudioImportProgress] = useState(0);
  const [audioImportStage, setAudioImportStage] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const [recordings, setRecordings] = useState<Song[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [pendingTaps, setPendingTaps] = useState<RecordedTap[] | null>(null);
  const [recordingName, setRecordingName] = useState("");
  const recordingRef = useRef(false);
  const tapsRef = useRef<RecordedTap[]>([]);
  const recordStartRef = useRef(0);
  const recordTineCountRef = useRef<TineCount>(tineCount);
  const recordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza com o localStorage no mount
    setRecordings(loadRecordings());
    return () => {
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
    };
  }, []);

  const stopRecording = useCallback(() => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setIsRecording(false);
    if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
    if (tapsRef.current.length > 0) {
      setPendingTaps([...tapsRef.current]);
      setRecordingName(`Minha gravação ${recordings.length + 1}`);
    }
  }, [recordings.length]);

  function startRecording() {
    setPendingTaps(null);
    tapsRef.current = [];
    recordTineCountRef.current = tineCount;
    recordStartRef.current = Date.now();
    recordingRef.current = true;
    setIsRecording(true);
    setRecordElapsedMs(0);
    recordIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - recordStartRef.current;
      setRecordElapsedMs(elapsed);
      if (elapsed >= MAX_RECORDING_MS) stopRecording();
    }, 250);
  }

  function handleSaveRecording() {
    if (!pendingTaps || pendingTaps.length === 0) return;
    const newSong = tapsToSong(pendingTaps, recordTineCountRef.current, recordingName);
    setRecordings(saveRecording(newSong));
    setPendingTaps(null);
  }

  function handleDiscardRecording() {
    setPendingTaps(null);
  }

  const [exportingAudio, setExportingAudio] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleDownloadMp3() {
    if (!song || exportingAudio) return;
    setExportError(null);
    setExportingAudio(true);
    try {
      const blob = await renderSongToMp3(song, rootMidi, soundfontId);
      downloadBlob(blob, `${slugify(song.title)}.mp3`);
    } catch {
      setExportError("Não consegui gerar o MP3. Tente de novo.");
    } finally {
      setExportingAudio(false);
    }
  }

  async function handleDownloadVideo() {
    if (!song || exportingVideo) return;
    setExportError(null);
    setExportingVideo(true);
    setVideoProgress(0);
    try {
      const { blob, extension } = await recordSongToVideo(
        song,
        setVideoProgress,
        rootMidi,
        soundfontId,
      );
      downloadBlob(blob, `${slugify(song.title)}.${extension}`);
    } catch {
      setExportError("Não consegui gravar o vídeo. Tente de novo.");
    } finally {
      setExportingVideo(false);
    }
  }

  function handleDeleteRecording(title: string) {
    if (!window.confirm(`Apagar a gravação "${title}"? Essa ação não pode ser desfeita.`)) return;
    setRecordings(deleteRecording(title));
    if (song?.source === "recording" && song.title === title) setSong(null);
  }

  const handlePlayNote = useCallback((position: number) => {
    teachPanelRef.current?.notifyPlayed(position);
    if (recordingRef.current) {
      tapsRef.current.push({ position, atMs: Date.now() - recordStartRef.current });
    }
  }, []);

  function pickBuiltin(s: Song) {
    setError(null);
    setSong(s);
    setTineCount(s.tineCount);
  }

  /**
   * Transcreve a prévia do iTunes: primeiro no serviço de backend (separa a
   * voz com Demucs + CREPE); se ele não estiver configurado ou estiver fora
   * do ar, cai pro Basic Pitch no navegador, como antes.
   */
  async function transcribePreview(
    previewUrl: string,
    title: string,
    count: TineCount,
  ): Promise<Song | null> {
    const service = await import("@/lib/melody-service");
    if (service.melodyServiceConfigured()) {
      try {
        return await service.extractMelodyFromUrl(previewUrl, title, count, ({ stage, fraction }) =>
          setGenerateStage(`${stage}... ${Math.round(fraction * 100)}%`),
        );
      } catch (err) {
        if (err instanceof service.MelodyAudioError) throw err;
        console.warn("Serviço de melodia indisponível, usando o navegador.", err);
      }
    }

    setGenerateStage("Transcrevendo a melodia no seu navegador...");
    const { audioFileToMidi } = await import("@/lib/audio-to-midi");
    const audioRes = await fetch(previewUrl);
    if (!audioRes.ok) {
      setError("Achei a música, mas não consegui baixar a prévia de áudio. Tente de novo.");
      return null;
    }
    const midiBuffer = await audioFileToMidi(await audioRes.blob(), count);
    return parseMidiToSong(midiBuffer, count, title);
  }

  async function handleGenerate(e?: React.FormEvent, forceAi = false) {
    e?.preventDefault();
    if (!songQuery.trim() || loading) return;
    setLoading(true);
    setGenerateStage(
      forceAi ? "Compondo uma versão aproximada por IA..." : "Buscando uma prévia de áudio...",
    );
    setError(null);
    setNoPreviewFound(null);
    try {
      const res = await fetch("/api/cifra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ songName: songQuery.trim(), tineCount, forceAi }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Não foi possível gerar a cifra.");
        return;
      }

      if (data.source === "none") {
        setNoPreviewFound({ title: data.title ?? songQuery.trim() });
        return;
      }

      if (data.source === "preview" && typeof data.previewUrl === "string") {
        setGenerateStage("Achei uma prévia de áudio! Extraindo a melodia...");
        const previewTineCount = data.tineCount ?? tineCount;
        const parsed = await transcribePreview(data.previewUrl, data.title, previewTineCount);
        if (!parsed) return;
        parsed.title = data.title;
        parsed.artist = data.artist ?? undefined;
        parsed.source = "preview";
        parsed.accuracy = "approximate";
        parsed.aviso = `Prévia de 30s (limite da Apple) — geralmente cobre o trecho mais reconhecível. Pra música inteira, use "Importar áudio" com o arquivo completo. ${parsed.aviso ?? ""}`.trim();
        setSong(parsed);
        return;
      }

      setSong({
        title: data.title,
        artist: data.artist,
        bpm: data.bpm,
        tineCount: data.tineCount,
        notes: data.notes,
        source: data.source,
        accuracy: data.accuracy,
        aviso: data.aviso,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
      setGenerateStage(null);
    }
  }

  async function handleMidiFile(file: File) {
    setImportingMidi(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseMidiToSong(buffer, tineCount, file.name);
      setSong(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não consegui importar esse arquivo MIDI.");
    } finally {
      setImportingMidi(false);
      if (midiInputRef.current) midiInputRef.current.value = "";
    }
  }

  async function handleAudioFile(file: File) {
    setImportingAudio(true);
    setAudioImportProgress(0);
    setAudioImportStage(null);
    setError(null);
    try {
      const service = await import("@/lib/melody-service");
      if (service.melodyServiceConfigured()) {
        try {
          const parsed = await service.extractMelodyFromFile(
            file,
            file.name,
            tineCount,
            ({ stage, fraction }) => {
              setAudioImportStage(stage);
              setAudioImportProgress(fraction);
            },
          );
          parsed.source = "midi";
          setSong(parsed);
          return;
        } catch (err) {
          if (err instanceof service.MelodyAudioError) throw err;
          console.warn("Serviço de melodia indisponível, usando o navegador.", err);
          setAudioImportStage("Transcrevendo no navegador");
          setAudioImportProgress(0);
        }
      }

      const { audioFileToMidi } = await import("@/lib/audio-to-midi");
      const midiBuffer = await audioFileToMidi(file, tineCount, setAudioImportProgress);
      const parsed = parseMidiToSong(midiBuffer, tineCount, file.name);
      parsed.source = "midi";
      parsed.accuracy = "approximate";
      parsed.aviso = `Transcrito automaticamente de um áudio (Basic Pitch) — ${parsed.aviso ?? ""}`.trim();
      setSong(parsed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não consegui transcrever esse arquivo de áudio.",
      );
    } finally {
      setImportingAudio(false);
      setAudioImportStage(null);
      if (audioInputRef.current) audioInputRef.current.value = "";
    }
  }

  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <main className="flex flex-1 flex-col items-center px-4 py-12">
        <p className="eyebrow mb-3">Um pedacinho de calmaria</p>
        <h1 className="title-display text-center text-4xl sm:text-5xl md:text-6xl">Kalimba Online</h1>
        <p className="tagline mt-2 text-base">Pequenas notas, um carinho no dia.</p>

        <div className="mt-10 w-full max-w-xl">
          <Kalimba
            tineCount={tineCount}
            rootMidi={rootMidi}
            arrangement={arrangement}
            labelType={labelType}
            activePosition={activePosition}
            highlightSeq={highlightSeq}
            onPlayNote={handlePlayNote}
          />
          <p className="mt-4 text-center text-xs uppercase tracking-[0.18em] text-amber-800/60">
            {tineCount} palhetas · afinação Dó maior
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

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-neutral-500">
          <label className="flex items-center gap-1.5">
            Som
            <select
              value={soundfontId}
              onChange={(e) => setSoundfontId(e.target.value as SoundfontId)}
              className="rounded-full border border-rose-200 bg-white/80 px-2 py-1 text-xs"
            >
              {SOUNDFONT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            Teclado
            <select
              value={arrangement}
              onChange={(e) => setArrangement(e.target.value as Arrangement)}
              className="rounded-full border border-rose-200 bg-white/80 px-2 py-1 text-xs"
            >
              {ARRANGEMENT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            Afinação
            <select
              value={rootMidi}
              onChange={(e) => setRootMidi(Number(e.target.value))}
              className="rounded-full border border-rose-200 bg-white/80 px-2 py-1 text-xs"
            >
              {BASE_NOTE_OPTIONS.map((midi) => (
                <option key={midi} value={midi}>
                  {noteNameForMidi(midi)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            Rótulo
            <select
              value={labelType}
              onChange={(e) => setLabelType(e.target.value as LabelType)}
              className="rounded-full border border-rose-200 bg-white/80 px-2 py-1 text-xs"
            >
              {LABEL_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-col items-center gap-2">
          {!isRecording && !pendingTaps && (
            <button
              type="button"
              onClick={startRecording}
              className="flex items-center gap-2 rounded-full border border-rose-200 bg-white/80 px-4 py-1.5 text-sm text-rose-500 shadow-sm hover:bg-rose-50"
            >
              ● Gravar o que eu tocar (até 1 min)
            </button>
          )}
          {isRecording && (
            <button
              type="button"
              onClick={stopRecording}
              className="flex items-center gap-2 rounded-full bg-red-400 px-4 py-1.5 text-sm font-medium text-white shadow animate-pulse hover:bg-red-500"
            >
              ■ Gravando... {formatSeconds(Math.floor(recordElapsedMs / 1000))} / 1:00
            </button>
          )}
          {pendingTaps && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <input
                value={recordingName}
                onChange={(e) => setRecordingName(e.target.value)}
                placeholder="Nome da gravação"
                className="min-w-0 flex-1 rounded-full border border-rose-200 bg-white/80 px-4 py-1.5 text-sm outline-none focus:border-rose-300"
              />
              <button
                type="button"
                onClick={handleSaveRecording}
                className="rounded-full bg-rose-300 px-4 py-1.5 text-sm font-medium text-white shadow hover:bg-rose-400"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={handleDiscardRecording}
                className="rounded-full border border-rose-200 px-3 py-1.5 text-sm text-rose-400 hover:bg-rose-50"
              >
                Descartar
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={handleGenerate}
          className="mt-6 flex w-full max-w-md flex-wrap items-center justify-center gap-2"
        >
          <input
            value={songQuery}
            onChange={(e) => setSongQuery(e.target.value)}
            placeholder="Nome da música, ou link do Spotify/YouTube..."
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
            {generateStage ?? "Compondo sua cifra nota a nota... isso pode levar até 1 minuto ♪"}
          </p>
        )}
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        {noPreviewFound && (
          <div className="mt-2 flex flex-col items-center gap-2">
            <p className="text-center text-xs text-neutral-500">
              Não achei uma prévia de áudio real pra &quot;{noPreviewFound.title}&quot;.
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleGenerate(undefined, true)}
              className="rounded-full border border-rose-200 bg-white/80 px-4 py-1.5 text-sm text-rose-500 shadow-sm hover:bg-rose-50 disabled:opacity-60"
            >
              Gerar versão aproximada por IA (até 1 min)
            </button>
          </div>
        )}
        <p className="mt-1 max-w-md text-center text-[11px] text-neutral-400">
          Primeiro tentamos achar uma prévia de áudio real pra transcrever a melodia fiel; se não
          encontrar, você pode pedir uma versão aproximada composta por IA.
        </p>

        <div className="mt-4 flex flex-col items-center gap-1">
          <input
            ref={midiInputRef}
            type="file"
            accept=".mid,.midi"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleMidiFile(file);
            }}
          />
          <button
            type="button"
            disabled={importingMidi}
            onClick={() => midiInputRef.current?.click()}
            className="flex items-center gap-2 rounded-full border border-amber-900/20 bg-white/80 px-4 py-1.5 text-sm text-amber-800 shadow-sm hover:bg-amber-100/50 disabled:opacity-60"
          >
            {importingMidi && (
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" />
            )}
            {importingMidi ? "Importando..." : "Importar arquivo MIDI (.mid)"}
          </button>
          <p className="max-w-md text-center text-[11px] text-neutral-400">
            Tem o MIDI da música? Importe direto — fica 100% fiel à melodia original, só encaixada
            nas notas da kalimba.
          </p>

          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleAudioFile(file);
            }}
          />
          <button
            type="button"
            disabled={importingAudio}
            onClick={() => audioInputRef.current?.click()}
            className="mt-2 flex items-center gap-2 rounded-full border border-amber-900/20 bg-white/80 px-4 py-1.5 text-sm text-amber-800 shadow-sm hover:bg-amber-100/50 disabled:opacity-60"
          >
            {importingAudio && (
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" />
            )}
            {importingAudio
              ? `${audioImportStage ?? "Transcrevendo"}... ${Math.round(audioImportProgress * 100)}%`
              : "Importar áudio (música inteira)"}
          </button>
          <p className="max-w-md text-center text-[11px] text-neutral-400">
            Envie o MP3 da música inteira: a voz é separada dos instrumentos automaticamente e a
            melodia vira cifra. Pode levar de 1 a 3 minutos numa música completa.
          </p>
        </div>

        {song && (
          <div className="mt-8 w-full max-w-xl">
            <TeachPanel
              key={`${song.title}-${song.bpm}-${song.notes.length}`}
              ref={teachPanelRef}
              song={song}
              rootMidi={rootMidi}
              onHighlight={handleHighlight}
            />
            {song.source === "recording" && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadMp3}
                  disabled={exportingAudio}
                  className="rounded-full border border-rose-200 bg-white/80 px-3 py-1.5 text-xs text-rose-500 shadow-sm hover:bg-rose-50 disabled:opacity-60"
                >
                  {exportingAudio ? "Gerando MP3..." : "⬇ Baixar MP3"}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadVideo}
                  disabled={exportingVideo}
                  className="rounded-full border border-rose-200 bg-white/80 px-3 py-1.5 text-xs text-rose-500 shadow-sm hover:bg-rose-50 disabled:opacity-60"
                >
                  {exportingVideo
                    ? `Gravando vídeo... ${Math.round(videoProgress * 100)}%`
                    : "⬇ Baixar vídeo"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteRecording(song.title)}
                  className="rounded-full border border-red-200 bg-white/80 px-3 py-1.5 text-xs text-red-500 shadow-sm hover:bg-red-50"
                >
                  🗑 Apagar esta gravação
                </button>
              </div>
            )}
            {exportError && (
              <p className="mt-2 text-center text-xs text-red-500">{exportError}</p>
            )}
          </div>
        )}
      </main>

      <section className="mt-10 w-full border-t border-amber-900/10 bg-amber-100/40 px-4 py-10">
        <div className="mx-auto flex max-w-xl flex-col items-center">
          <h2 className="title-display mb-5 flex items-center gap-2 text-2xl">
            Musiquinhas prontas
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

      {recordings.length > 0 && (
        <section className="w-full border-t border-amber-900/10 bg-rose-100/30 px-4 py-10">
          <div className="mx-auto flex max-w-xl flex-col items-center">
            <h2 className="title-display mb-5 flex items-center gap-2 text-2xl">
              Minhas gravações
            </h2>
            <div className="flex flex-wrap justify-center gap-3">
              {recordings.map((r) => (
                <div
                  key={r.title}
                  className="flex items-center gap-1 rounded-full border border-amber-900/20 bg-white py-1 pl-4 pr-1 text-sm shadow-sm"
                >
                  <button onClick={() => pickBuiltin(r)} className="text-amber-800 hover:underline">
                    ▶ {r.title}
                  </button>
                  <button
                    onClick={() => handleDeleteRecording(r.title)}
                    aria-label={`Apagar gravação ${r.title}`}
                    title="Apagar gravação"
                    className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-red-50 hover:text-red-500"
                  >
                    🗑
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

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
