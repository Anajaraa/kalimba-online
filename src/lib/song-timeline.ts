import { buildTines } from "./kalimba-theory";
import type { Song } from "./types";

export interface TimedNote {
  freq: number;
  startSec: number;
  position: number;
}

/** Converte os graus/posições da música numa linha do tempo em segundos, pronta pra sintetizar. */
export function songTimeline(
  song: Song,
  rootMidi = 60,
): { notes: TimedNote[]; durationSec: number } {
  const tines = buildTines(song.tineCount, rootMidi);
  const freqByPosition = new Map(tines.map((t) => [t.position, t.freq]));

  let t = 0;
  const notes: TimedNote[] = [];
  for (const note of song.notes) {
    const freq = freqByPosition.get(note.position);
    if (freq) notes.push({ freq, startSec: t, position: note.position });
    t += (60 / song.bpm) * note.beats;
  }
  // +1.5s de cauda pra deixar a última nota soar/decair por completo.
  return { notes, durationSec: t + 1.5 };
}
