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
} from "@spotify/basic-pitch";

const MODEL_URL = "/basic-pitch-model/model.json";
const TARGET_SAMPLE_RATE = 22050;

let basicPitch: BasicPitch | null = null;

function getBasicPitch(): BasicPitch {
  if (!basicPitch) basicPitch = new BasicPitch(MODEL_URL);
  return basicPitch;
}

/** Decodifica o arquivo e reamostra pra mono/22050Hz, formato exigido pelo modelo. */
async function decodeToMono22050(file: File): Promise<Float32Array> {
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
  file: File,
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
  const notesWithBends = addPitchBendsToNoteEvents(contours, rawNotes);
  const timedNotes = noteFramesToTime(notesWithBends);

  if (timedNotes.length === 0) {
    throw new Error("Não consegui identificar nenhuma nota nesse áudio.");
  }

  const midi = new Midi();
  const track = midi.addTrack();
  for (const note of timedNotes) {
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
