// Gravação livre: captura as palhetas tocadas em tempo real (até 1 minuto)
// e guarda como música no localStorage, pra poder tocar de novo depois.

import type { TineCount } from "./kalimba-theory";
import type { Song } from "./types";

export const MAX_RECORDING_MS = 60_000;
export const RECORDING_BPM = 120;

export interface RecordedTap {
  position: number;
  atMs: number;
}

const STORAGE_KEY = "kalimba-recordings";

export function tapsToSong(taps: RecordedTap[], tineCount: TineCount, title: string): Song {
  const msPerBeat = 60_000 / RECORDING_BPM;
  const notes = taps.map((tap, i) => {
    const nextAtMs = i + 1 < taps.length ? taps[i + 1].atMs : tap.atMs + msPerBeat;
    const beats = Math.max(0.25, Math.round(((nextAtMs - tap.atMs) / msPerBeat) * 4) / 4);
    return { position: tap.position, beats };
  });
  return {
    title: title.trim() || "Minha gravação",
    bpm: RECORDING_BPM,
    tineCount,
    notes,
    source: "recording",
    accuracy: "original",
  };
}

export function loadRecordings(): Song[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(songs: Song[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(songs));
}

export function saveRecording(song: Song): Song[] {
  const current = loadRecordings().filter((s) => s.title !== song.title);
  const updated = [song, ...current].slice(0, 20);
  persist(updated);
  return updated;
}

export function deleteRecording(title: string): Song[] {
  const updated = loadRecordings().filter((s) => s.title !== title);
  persist(updated);
  return updated;
}
