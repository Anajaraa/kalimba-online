import { degreesToPositions } from "./kalimba-theory";
import type { Song, SongNote } from "./types";

// Graus da escala maior: 0=dó 1=ré 2=mi 3=fá 4=sol 5=lá 6=ti, somando 7 sobe a oitava.
function notes(degrees: number[], durations: number[]): SongNote[] {
  const positions = degreesToPositions(17, degrees);
  return positions.map((position, i) => ({ position, beats: durations[i] ?? 1 }));
}

const twinkleLine = (degrees: number[]) => notes(degrees, [1, 1, 1, 1, 1, 1, 2]);

export const BRILHA_BRILHA_ESTRELINHA: Song = {
  title: "Brilha, Brilha Estrelinha",
  bpm: 100,
  tineCount: 17,
  source: "catalog",
  accuracy: "original",
  notes: [
    ...twinkleLine([0, 0, 4, 4, 5, 5, 4]),
    ...twinkleLine([3, 3, 2, 2, 1, 1, 0]),
    ...twinkleLine([4, 4, 3, 3, 2, 2, 1]),
    ...twinkleLine([4, 4, 3, 3, 2, 2, 1]),
    ...twinkleLine([0, 0, 4, 4, 5, 5, 4]),
    ...twinkleLine([3, 3, 2, 2, 1, 1, 0]),
  ],
};

const odeLine = (degrees: number[]) =>
  notes(degrees, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2]);

const ODE_A = [2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 2, 1, 1];
const ODE_A_LINHA = [2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 1, 0, 0];

export const ODE_A_ALEGRIA: Song = {
  title: "Ode à Alegria",
  artist: "Beethoven",
  bpm: 120,
  tineCount: 17,
  source: "catalog",
  accuracy: "original",
  notes: [...odeLine(ODE_A), ...odeLine(ODE_A_LINHA), ...odeLine(ODE_A), ...odeLine(ODE_A_LINHA)],
};

export const BUILTIN_SONGS: Song[] = [BRILHA_BRILHA_ESTRELINHA, ODE_A_ALEGRIA];
