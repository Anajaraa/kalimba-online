// Conversão de uma lista de notas (vinda do serviço de extração no backend
// ou do Basic Pitch no navegador) num MIDI que o parseMidiToSong() entende.
// Módulo leve de propósito: não importa TensorFlow.js.

import { Midi } from "@tonejs/midi";
import { parseMidiToSong } from "./midi-import";
import type { TineCount } from "./kalimba-theory";

export interface MelodyNote {
  pitchMidi: number;
  startTimeSeconds: number;
  durationSeconds: number;
  amplitude: number;
}

export function notesToMidiBuffer(notes: MelodyNote[], bpm?: number): ArrayBuffer {
  const midi = new Midi();
  if (bpm && Number.isFinite(bpm)) midi.header.setTempo(bpm);
  const track = midi.addTrack();
  for (const note of notes) {
    track.addNote({
      midi: note.pitchMidi,
      time: note.startTimeSeconds,
      duration: note.durationSeconds,
      velocity: Math.max(0.05, Math.min(1, note.amplitude)),
    });
  }
  const bytes = midi.toArray();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Rede de segurança: mesmo depois de isolar a linha melódica, o resultado
 * pode ainda abranger mais oitavas do que a kalimba escolhida alcança (ex:
 * melodia que sobe de registro no refrão). Afunila progressivamente em torno
 * da mediana, testando cada tentativa com o próprio parseMidiToSong (a
 * autoridade real sobre o que cabe, já que ele detecta tom/transposição) em
 * vez de reimplementar essa conta de forma aproximada.
 */
export function fitToTineRange<T extends MelodyNote>(notes: T[], tineCount: TineCount): T[] {
  if (notes.length === 0) return notes;
  const sortedPitches = [...notes].map((n) => n.pitchMidi).sort((a, b) => a - b);
  const median = sortedPitches[Math.floor(sortedPitches.length / 2)];

  let best = notes;
  for (let radius = 20; radius >= 6; radius -= 2) {
    const candidate = notes.filter((n) => Math.abs(n.pitchMidi - median) <= radius);
    if (candidate.length === 0) continue;
    best = candidate;
    try {
      parseMidiToSong(notesToMidiBuffer(candidate), tineCount, "fit-check");
      break;
    } catch {
      continue;
    }
  }
  return best;
}

/**
 * A cifra da kalimba guarda só a duração de cada nota (sem pausas), então
 * usamos o intervalo até a PRÓXIMA nota como duração — assim o ritmo
 * original (incluindo respirações entre frases) é preservado ao tocar.
 */
export function stretchToNextOnset<T extends MelodyNote>(notes: T[], maxSeconds = 2): T[] {
  const sorted = [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
  return sorted.map((note, i) => {
    const next = sorted[i + 1];
    const gap = next ? next.startTimeSeconds - note.startTimeSeconds : note.durationSeconds;
    return {
      ...note,
      durationSeconds: Math.max(note.durationSeconds, Math.min(gap, maxSeconds)),
    };
  });
}
