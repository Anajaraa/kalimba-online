import type { TineCount } from "./kalimba-theory";

export interface SongNote {
  /** posição da palheta, 1..N (esquerda -> direita) */
  position: number;
  /** duração em tempos (1 = semínima) */
  beats: number;
}

export interface Song {
  title: string;
  artist?: string;
  bpm: number;
  tineCount: TineCount;
  notes: SongNote[];
  /** presente quando a cifra foi gerada por IA: aviso de que é uma aproximação */
  aviso?: string;
}
