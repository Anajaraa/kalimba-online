import { Midi } from "@tonejs/midi";
import {
  degreesToPositions,
  highestDegree,
  lowestDegree,
  MAJOR_SCALE_STEPS,
  nearestDegreeForSemitone,
  type TineCount,
} from "./kalimba-theory";
import type { Song } from "./types";

const MAX_NOTES = 260;

// Perfil de Krumhansl-Schmuckler pra tom maior, usado só pra achar a
// transposição que melhor encaixa a melodia nas 7 notas brancas da kalimba
// (o modo — maior ou relativo menor — não importa pra esse encaixe).
const MAJOR_KEY_PROFILE = [
  6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];

/**
 * Acha a transposição (em semitons) que encaixa a melodia nas 7 notas da
 * kalimba (Dó maior). O critério principal é deixar o MÍNIMO de notas fora
 * da escala (cada uma vira uma aproximação audível), ponderado pela duração;
 * o perfil de Krumhansl-Schmuckler só desempata — sozinho ele às vezes
 * prefere o tom da nota mais frequente (ex: uma melodia em Dó centrada no
 * Sol vira "Sol maior" e ganha um sustenido que não existe na original).
 */
function detectTransposeToC(pitchClassWeights: number[]): number {
  const total = pitchClassWeights.reduce((a, b) => a + b, 0) || 1;
  let best = { shift: 0, outside: Infinity, profile: -Infinity };
  for (let root = 0; root < 12; root++) {
    const shift = ((-root + 6 + 12) % 12) - 6; // menor deslocamento absoluto
    let outside = 0;
    let profile = 0;
    for (let pitchClass = 0; pitchClass < 12; pitchClass++) {
      const w = pitchClassWeights[pitchClass];
      const degreeFromRoot = (pitchClass - root + 12) % 12;
      if (!MAJOR_SCALE_STEPS.includes(degreeFromRoot)) outside += w;
      profile += MAJOR_KEY_PROFILE[degreeFromRoot] * w;
    }
    // diferença de fora-da-escala abaixo de 1% do total conta como empate
    const outsideRatio = Math.round((outside / total) * 100);
    const bestRatio = Math.round((best.outside / total) * 100);
    const better =
      outsideRatio < bestRatio ||
      (outsideRatio === bestRatio && profile > best.profile + 1e-9) ||
      (outsideRatio === bestRatio && Math.abs(profile - best.profile) <= 1e-9 && Math.abs(shift) < Math.abs(best.shift));
    if (better) best = { shift, outside, profile };
  }
  return best.shift;
}

interface FlatNote {
  time: number;
  duration: number;
  midi: number;
}

function pickMelodyTrack(midi: Midi): FlatNote[] {
  const candidates = midi.tracks
    .filter((track) => !track.channel || track.channel !== 9)
    .map((track) => ({ track, notes: track.notes }))
    .filter((t) => t.notes.length > 0);

  if (candidates.length === 0) {
    throw new Error(
      "Não encontrei uma melodia tocável nesse arquivo (só tem percussão ou está vazio).",
    );
  }

  const named = candidates.find((c) => /melod|vocal|lead|voz|voice|tema/i.test(c.track.name));
  const chosen =
    named ??
    candidates.reduce((best, cur) => {
      if (cur.notes.length > best.notes.length * 1.2) return cur;
      if (best.notes.length > cur.notes.length * 1.2) return best;
      const avg = (notes: typeof cur.notes) =>
        notes.reduce((s, n) => s + n.midi, 0) / notes.length;
      return avg(cur.notes) > avg(best.notes) ? cur : best;
    });

  return chosen.notes.map((n) => ({ time: n.time, duration: n.duration, midi: n.midi }));
}

function isExactDiatonic(semitoneFromRoot: number): boolean {
  const remainder = ((semitoneFromRoot % 12) + 12) % 12;
  return MAJOR_SCALE_STEPS.includes(remainder);
}

/**
 * Desloca a melodia inteira em oitavas pra caber no alcance da kalimba,
 * mantendo o contorno (intervalos) intacto, centralizada o mais perto
 * possível do meio do instrumento. Lança erro se a extensão da melodia
 * (distância entre a nota mais grave e a mais aguda) for maior que o
 * alcance disponível mesmo na melhor oitava possível.
 */
function centerDegreesInRange(degrees: number[], tineCount: TineCount): number[] {
  const low = lowestDegree(tineCount);
  const high = highestDegree(tineCount);
  const minDegree = Math.min(...degrees);
  const maxDegree = Math.max(...degrees);
  const minShift = Math.ceil((low - minDegree) / 7);
  const maxShift = Math.floor((high - maxDegree) / 7);
  if (minShift > maxShift) {
    throw new Error(
      `A extensão dessa melodia é maior que o alcance de uma kalimba de ${tineCount} palhetas, mesmo trocando de oitava. Tente uma kalimba com mais palhetas ou uma versão mais curta do arquivo.`,
    );
  }
  const idealShift = Math.round(((low + high) / 2 - (minDegree + maxDegree) / 2) / 7);
  const octaveShift = Math.max(minShift, Math.min(maxShift, idealShift));
  return octaveShift === 0 ? degrees : degrees.map((d) => d + octaveShift * 7);
}

/** Entre notas que começam quase juntas (acorde), fica só a mais aguda — a "voz" da melodia. */
function collapseChordsToTopVoice(notes: FlatNote[]): FlatNote[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time);
  const result: FlatNote[] = [];
  for (const note of sorted) {
    const last = result[result.length - 1];
    if (last && Math.abs(note.time - last.time) < 0.05) {
      if (note.midi > last.midi) result[result.length - 1] = note;
      continue;
    }
    result.push(note);
  }
  return result;
}

export function parseMidiToSong(
  buffer: ArrayBuffer,
  tineCount: TineCount,
  fallbackTitle: string,
): Song {
  let midi: Midi;
  try {
    midi = new Midi(buffer);
  } catch {
    throw new Error("Não consegui ler esse arquivo como MIDI. Verifique se é um .mid válido.");
  }

  const rawNotes = collapseChordsToTopVoice(pickMelodyTrack(midi));
  if (rawNotes.length === 0) {
    throw new Error("Não encontrei notas suficientes nesse arquivo pra montar uma cifra.");
  }

  const pitchClassCounts = new Array(12).fill(0);
  for (const n of rawNotes) {
    pitchClassCounts[((n.midi % 12) + 12) % 12] += Math.max(0.05, Math.min(n.duration, 2));
  }
  const transpose = detectTransposeToC(pitchClassCounts);

  const bpmRaw = midi.header.tempos[0]?.bpm ?? 120;
  const bpm = Math.max(50, Math.min(200, Math.round(bpmRaw)));
  const secondsPerBeat = 60 / bpm;

  const truncated = rawNotes.length > MAX_NOTES;
  const notesToUse = rawNotes.slice(0, MAX_NOTES);

  const approximatedCount = notesToUse.filter(
    (n) => !isExactDiatonic(n.midi + transpose - 60),
  ).length;
  const prelimDegrees = notesToUse.map((n) => nearestDegreeForSemitone(n.midi + transpose - 60));
  const degrees = centerDegreesInRange(prelimDegrees, tineCount);
  const positions = degreesToPositions(tineCount, degrees);
  const notes = notesToUse.map((n, i) => {
    const beatsRaw = n.duration / secondsPerBeat;
    const beats = Math.max(0.125, Math.round(beatsRaw * 8) / 8);
    return { position: positions[i], beats };
  });

  const title = midi.header.name?.trim() || fallbackTitle.replace(/\.[^/.]+$/, "");
  const multiTrack = midi.tracks.filter((t) => t.channel !== 9 && t.notes.length > 0).length > 1;

  const avisoParts = [
    transpose === 0
      ? "Importado de um arquivo MIDI, sem precisar transpor o tom."
      : `Importado de um arquivo MIDI, transposto ${transpose > 0 ? "+" : ""}${transpose} semitons pra encaixar no tom fixo (Dó maior) da kalimba, preservando os intervalos.`,
    approximatedCount > 0
      ? ` ${approximatedCount} nota${approximatedCount > 1 ? "s" : ""} com sustenido/bemol foi${approximatedCount > 1 ? "ram" : ""} aproximada${approximatedCount > 1 ? "s" : ""} pro grau diatônico mais próximo, já que essa kalimba não tem semitons.`
      : "",
    truncated ? ` Só as primeiras ${MAX_NOTES} notas foram importadas.` : "",
    multiTrack
      ? " O arquivo tem mais de uma faixa — conferimos a mais provável, mas vale ouvir antes de praticar."
      : "",
  ];

  return {
    title,
    bpm,
    tineCount,
    notes,
    source: "midi",
    accuracy: approximatedCount > 0 ? "approximate" : transpose !== 0 ? "transposed" : "original",
    aviso: avisoParts.join(""),
  };
}
