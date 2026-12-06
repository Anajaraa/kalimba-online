// Transcreve um arquivo de áudio (voz, instrumento solo, gravação própria)
// pra MIDI usando o modelo Basic Pitch (Spotify, Apache-2.0) rodando 100%
// no navegador via TensorFlow.js. O MIDI gerado alimenta o mesmo
// parseMidiToSong() já usado pela importação de arquivo .mid — a conversão
// MIDI -> cifra de kalimba (detecção de tom, voz principal, encaixe na
// escala) não muda nada.

import { Midi } from "@tonejs/midi";
import {
  BasicPitch,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
  outputToNotesPoly,
  type NoteEventTime,
} from "@spotify/basic-pitch";
import { parseMidiToSong } from "./midi-import";
import type { TineCount } from "./kalimba-theory";

type NoteEvent = ReturnType<typeof outputToNotesPoly>[number];

// "contours" é a saliência de altura contínua que o próprio Basic Pitch
// calcula por instante (quadros de ~11.6ms, 264 bins cobrindo as 88 teclas de
// piano). Esses parâmetros são os mesmos usados internamente pelo modelo pra
// converter bin <-> MIDI (ver @spotify/basic-pitch/esm/toMidi.js).
const CONTOURS_BINS_PER_SEMITONE = 3;
const ANNOTATIONS_BASE_FREQUENCY = 27.5; // A0

function contourBinToMidi(bin: number): number {
  const freq = ANNOTATIONS_BASE_FREQUENCY * Math.pow(2, bin / (12 * CONTOURS_BINS_PER_SEMITONE));
  return 12 * Math.log2(freq / 440) + 69;
}

/**
 * Sem separar voz/instrumentos (isso seria um modelo tipo Demucs, bem mais
 * pesado), o Basic Pitch detecta TODA nota com altura definida na mistura —
 * baixo, harmônicos, vazamento de outros instrumentos — não só a melodia.
 * Em vez de só filtrar pela altura mais comum, rastreamos a linha melódica
 * contínua de verdade: pra cada quadro, achamos o pico da saliência de
 * contorno (mesma ideia do algoritmo Melodia de extração de melodia
 * predominante) e mantemos só as notas que acompanham essa linha na maior
 * parte da própria duração — descarta eficazmente o que é harmônico/ruído
 * mesmo quando sua altura está "no meio" da faixa.
 */
function trackMelodyLine(notes: NoteEvent[], contours: number[][]): NoteEvent[] {
  if (notes.length === 0 || contours.length === 0) return notes;

  const dominant = contours.map((frame) => {
    let bestBin = 0;
    let bestVal = frame[0] ?? 0;
    for (let i = 1; i < frame.length; i++) {
      if (frame[i] > bestVal) {
        bestVal = frame[i];
        bestBin = i;
      }
    }
    return { midi: contourBinToMidi(bestBin), salience: bestVal };
  });
  const saliences = [...dominant].map((d) => d.salience).sort((a, b) => a - b);
  const threshold = (saliences[Math.floor(saliences.length / 2)] ?? 0) * 0.5;

  const aligned = notes.filter((note) => {
    let hits = 0;
    let total = 0;
    for (let f = note.startFrame; f < note.startFrame + note.durationFrames; f++) {
      const d = dominant[f];
      if (!d || d.salience < threshold) continue;
      total++;
      if (Math.abs(d.midi - note.pitchMidi) <= 1.5) hits++;
    }
    return total > 0 && hits / total >= 0.5;
  });

  return aligned.length > 0 ? aligned : notes;
}

function notesToMidiBuffer(notes: NoteEventTime[]): ArrayBuffer {
  const midi = new Midi();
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
function fitToTineRange(notes: NoteEventTime[], tineCount: TineCount): NoteEventTime[] {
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

const MODEL_URL = "/basic-pitch-model/model.json";
const TARGET_SAMPLE_RATE = 22050;

let basicPitch: BasicPitch | null = null;

function getBasicPitch(): BasicPitch {
  if (!basicPitch) basicPitch = new BasicPitch(MODEL_URL);
  return basicPitch;
}

/** Decodifica o arquivo e reamostra pra mono/22050Hz, formato exigido pelo modelo. */
async function decodeToMono22050(file: Blob): Promise<Float32Array> {
  const arrayBuffer = await file.arrayBuffer();
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new Ctor();
  let decoded: AudioBuffer;
  try {
    decoded = await audioCtx.decodeAudioData(arrayBuffer);
  } finally {
    void audioCtx.close();
  }

  const offline = new OfflineAudioContext(
    1,
    Math.ceil(decoded.duration * TARGET_SAMPLE_RATE),
    TARGET_SAMPLE_RATE,
  );
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

/**
 * Converte um arquivo de áudio num MIDI (ArrayBuffer) com a melhor
 * transcrição que o Basic Pitch conseguir extrair. Pode levar alguns
 * segundos; onProgress reporta 0..1.
 */
export async function audioFileToMidi(
  file: Blob,
  tineCount: TineCount = 17,
  onProgress?: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const mono = await decodeToMono22050(file);

  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];

  await getBasicPitch().evaluateModel(
    mono,
    (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (fraction) => onProgress?.(fraction),
  );

  if (frames.length === 0) {
    throw new Error("Não consegui identificar nenhuma nota nesse áudio.");
  }

  const rawNotes = outputToNotesPoly(frames, onsets);
  const melodyNotes = trackMelodyLine(rawNotes, contours);

  const notesWithBends = addPitchBendsToNoteEvents(contours, melodyNotes);
  const timedNotesRaw = noteFramesToTime(notesWithBends);

  if (timedNotesRaw.length === 0) {
    throw new Error("Não consegui identificar nenhuma nota nesse áudio.");
  }

  const timedNotes = fitToTineRange(timedNotesRaw, tineCount);
  return notesToMidiBuffer(timedNotes);
}
