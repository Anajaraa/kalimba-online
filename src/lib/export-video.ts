// Grava um vídeo da gravação tocando: desenha uma visualização simples em
// canvas (palhetas acendendo conforme tocam) e captura o áudio real em
// tempo real via MediaRecorder. Usa MP4 quando o navegador suporta
// gravar nesse contêiner; cai para WebM nos demais (Firefox, por ex).

import { loadInstrument, type SoundfontId } from "./audio";
import { buildTines } from "./kalimba-theory";
import { songTimeline } from "./song-timeline";
import type { Song } from "./types";

const WIDTH = 800;
const HEIGHT = 450;
const FPS = 30;

const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

function pickMimeType(): { mimeType: string; extension: string } {
  for (const mimeType of MIME_CANDIDATES) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mimeType)) {
      return { mimeType, extension: mimeType.startsWith("video/mp4") ? "mp4" : "webm" };
    }
  }
  return { mimeType: "video/webm", extension: "webm" };
}

export interface VideoExportResult {
  blob: Blob;
  extension: string;
}

export async function recordSongToVideo(
  song: Song,
  onProgress?: (fraction: number) => void,
  rootMidi = 60,
  soundfont?: SoundfontId,
): Promise<VideoExportResult> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Este navegador não sabe gravar vídeo.");
  }

  const { mimeType, extension } = pickMimeType();
  const tines = buildTines(song.tineCount, rootMidi);
  const { notes: timeline, durationSec } = songTimeline(song, rootMidi);

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Não consegui criar o canvas de vídeo.");

  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new Ctor();
  const dest = audioCtx.createMediaStreamDestination();
  const startAt = audioCtx.currentTime + 0.15;
  const play = await loadInstrument(audioCtx, dest, soundfont);
  for (const note of timeline) {
    play(note.freq, startAt + note.startSec);
  }

  const videoStream = canvas.captureStream(FPS);
  const combined = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const recorder = new MediaRecorder(combined, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start();
  const renderStart = performance.now();
  const totalMs = durationSec * 1000;

  function draw() {
    const elapsedSec = audioCtx.currentTime - startAt;

    g!.fillStyle = "#fff1f2";
    g!.fillRect(0, 0, WIDTH, HEIGHT);

    g!.fillStyle = "#881337";
    g!.textAlign = "center";
    g!.font = "bold 32px serif";
    g!.fillText(song.title, WIDTH / 2, 70);
    if (song.artist) {
      g!.fillStyle = "#9f1239";
      g!.font = "18px sans-serif";
      g!.fillText(song.artist, WIDTH / 2, 100);
    }

    const activeIndex = timeline.findIndex((note, i) => {
      const next = timeline[i + 1];
      return elapsedSec >= note.startSec && (!next || elapsedSec < next.startSec);
    });
    const activeNote = activeIndex >= 0 ? timeline[activeIndex] : null;
    const activeFreq = activeNote?.freq ?? null;

    if (activeNote) {
      g!.fillStyle = "#e11d48";
      g!.font = "bold 120px sans-serif";
      g!.fillText(String(activeNote.position), WIDTH / 2, 230);
    }

    const barY = HEIGHT - 170;
    const barHeight = 110;
    const barWidth = (WIDTH - 80) / tines.length;
    tines.forEach((tine, i) => {
      const x = 40 + i * barWidth;
      const isActive = activeFreq !== null && Math.abs(tine.freq - activeFreq) < 0.01;
      g!.fillStyle = isActive ? "#fb7185" : "#fecdd3";
      const h = isActive ? barHeight : barHeight * 0.75;
      g!.fillRect(x + 2, barY + (barHeight - h), barWidth - 4, h);
    });

    const progress = Math.min(1, Math.max(0, elapsedSec / durationSec));
    g!.fillStyle = "#fecdd3";
    g!.fillRect(40, HEIGHT - 36, WIDTH - 80, 10);
    g!.fillStyle = "#fb7185";
    g!.fillRect(40, HEIGHT - 36, (WIDTH - 80) * progress, 10);

    onProgress?.(progress);

    if (performance.now() - renderStart < totalMs + 400) {
      requestAnimationFrame(draw);
    } else {
      recorder.stop();
      void audioCtx.close();
    }
  }
  requestAnimationFrame(draw);

  const blob = await stopped;
  return { blob, extension };
}
