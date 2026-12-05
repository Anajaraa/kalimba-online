import type { TineCount } from "./kalimba-theory";

export interface SongNote {
  /** posição da palheta, 1..N (esquerda -> direita) */
  position: number;
  /** duração em tempos (1 = semínima) */
  beats: number;
}

export type SongSource = "catalog" | "midi" | "ai" | "recording" | "preview";
export type SongAccuracy = "original" | "transposed" | "approximate";

export interface Song {
  title: string;
  artist?: string;
  bpm: number;
  tineCount: TineCount;
  notes: SongNote[];
  /** de onde veio a melodia: catálogo pronto, MIDI importado ou gerada por IA */
  source?: SongSource;
  /** o quão fiel a melodia é ao original */
  accuracy?: SongAccuracy;
  /** aviso exibido ao usuário quando há alguma adaptação ou aproximação */
  aviso?: string;
}
