// Teoria musical e layout físico da kalimba virtual.
// Convenção: cada palheta tem uma "posição" fixa de 1 a N, numerada da
// esquerda para a direita — é esse número que referenciamos nas cifras
// (prontas ou geradas por IA), igual às tabs numéricas usadas em kalimbas reais.

export type TineCount = 8 | 17 | 21;

/**
 * Ordem visual das palhetas na tela — não muda a posição/cifra de nenhuma
 * nota, só a ordem em que os botões aparecem da esquerda pra direita.
 * "alternating" é o formato clássico em V (padrão); "ascending"/"descending"
 * mostram as palhetas ordenadas por altura (grave -> agudo ou o inverso),
 * útil pra quem prefere ler a melodia em ordem ao tocar.
 */
export type Arrangement = "alternating" | "ascending" | "descending";

export interface Tine {
  position: number; // 1..N, esquerda -> direita
  midi: number;
  noteName: string; // ex: "C4"
  freq: number;
  isCenter: boolean;
  distanceFromCenter: number; // usado para altura visual e cor
}

export const MAJOR_SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11];
const NOTE_NAMES_PT = ["DÓ", "RÉ", "MI", "FÁ", "SOL", "LÁ", "SI"];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToNoteName(midi: number): { label: string; octave: number } {
  const octave = Math.floor(midi / 12) - 1;
  const semitone = ((midi % 12) + 12) % 12;
  const chromaticToScale: Record<number, number> = {
    0: 0,
    2: 1,
    4: 2,
    5: 3,
    7: 4,
    9: 5,
    11: 6,
  };
  const degree = chromaticToScale[semitone];
  const label = degree !== undefined ? NOTE_NAMES_PT[degree] : "?";
  return { label, octave };
}

function scaleDegreeToMidi(rootMidi: number, degreeIndex: number): number {
  const octave = Math.floor(degreeIndex / 7);
  const degreeInOctave = ((degreeIndex % 7) + 7) % 7;
  return rootMidi + octave * 12 + MAJOR_SCALE_STEPS[degreeInOctave];
}

/**
 * Monta as N palhetas no clássico formato em "V" da kalimba física:
 * a nota mais grave fica no centro e a afinação sobe alternando para os
 * lados, deixando as palhetas centrais mais compridas (graves) e as das
 * pontas mais curtas (agudas) — como na kalimba de referência.
 */
export function buildTines(tineCount: TineCount, rootMidi = 60): Tine[] {
  const physicalCenter = Math.floor((tineCount - 1) / 2);
  // Centro "geometrico" (pode ser fracionario em contagens pares) usado só
  // pra distanceFromCenter, pra manter o afunilamento visual simetrico dos
  // dois lados — physicalCenter (inteiro) continua sendo o grave real.
  const visualCenter = (tineCount - 1) / 2;
  const physicalIndexByMelo: number[] = new Array(tineCount);

  physicalIndexByMelo[0] = physicalCenter;
  let right = physicalCenter;
  let left = physicalCenter;
  let melo = 1;
  let goRight = true;
  while (melo < tineCount) {
    if (goRight) {
      right += 1;
      if (right <= tineCount - 1) {
        physicalIndexByMelo[melo] = right;
        melo += 1;
      }
    } else {
      left -= 1;
      if (left >= 0) {
        physicalIndexByMelo[melo] = left;
        melo += 1;
      }
    }
    goRight = !goRight;
  }

  const tinesByPhysical: Tine[] = new Array(tineCount);
  for (let meloIndex = 0; meloIndex < tineCount; meloIndex++) {
    const physicalIndex = physicalIndexByMelo[meloIndex];
    const midi = scaleDegreeToMidi(rootMidi, meloIndex);
    const { label, octave } = midiToNoteName(midi);
    tinesByPhysical[physicalIndex] = {
      position: physicalIndex + 1,
      midi,
      noteName: `${label}${octave}`,
      freq: midiToFreq(midi),
      isCenter: physicalIndex === physicalCenter,
      distanceFromCenter: Math.abs(physicalIndex - visualCenter),
    };
  }

  return tinesByPhysical;
}

/** Reordena as palhetas pra exibição, conforme o arranjo de teclado escolhido. */
export function orderTinesForArrangement(tines: Tine[], arrangement: Arrangement): Tine[] {
  if (arrangement === "ascending") return [...tines].sort((a, b) => a.midi - b.midi);
  if (arrangement === "descending") return [...tines].sort((a, b) => b.midi - a.midi);
  return tines;
}

export function noteNameForMidi(midi: number): string {
  const { label, octave } = midiToNoteName(midi);
  return `${label}${octave}`;
}

// Teclas do teclado físico atribuídas da esquerda para a direita.
const KEY_POOL = "1234567890qwertyuiopasdfghjklzx".split("");

export function buildKeyMap(tineCount: TineCount): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < tineCount; i++) {
    map.set(KEY_POOL[i], i + 1);
  }
  return map;
}

export function keyForPosition(tineCount: TineCount, position: number): string {
  if (position < 1 || position > tineCount) return "";
  return KEY_POOL[position - 1]?.toUpperCase() ?? "";
}

/**
 * Converte uma sequência de graus da escala (0 = dó, 1 = ré, ... pode passar
 * de 7 para subir de oitava) nas posições físicas correspondentes da
 * kalimba, úteis para escrever cifras prontas de forma legível.
 */
export function degreesToPositions(
  tineCount: TineCount,
  degrees: number[],
  rootMidi = 60,
): number[] {
  const sortedByPitch = [...buildTines(tineCount, rootMidi)].sort(
    (a, b) => a.midi - b.midi,
  );
  return degrees.map((d) => {
    const clamped = Math.max(0, Math.min(sortedByPitch.length - 1, d));
    return sortedByPitch[clamped].position;
  });
}

/**
 * Encontra o grau de escala (mesma convenção de degreesToPositions: 0=dó,
 * soma 7 por oitava) mais próximo de uma distância cromática qualquer a
 * partir do dó central — usado pra encaixar melodias importadas de MIDI
 * (cromáticas) na escala diatônica fixa da kalimba.
 */
export function nearestDegreeForSemitone(semitoneFromRoot: number): number {
  const octave = Math.floor(semitoneFromRoot / 12);
  const remainder = ((semitoneFromRoot % 12) + 12) % 12;
  let bestStep = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < MAJOR_SCALE_STEPS.length; i++) {
    const diff = Math.abs(MAJOR_SCALE_STEPS[i] - remainder);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestStep = i;
    }
  }
  return octave * 7 + bestStep;
}

export function describeTuningForPrompt(tineCount: TineCount, rootMidi = 60): string {
  const tines = buildTines(tineCount, rootMidi);
  return tines
    .map((t) => `posição ${t.position} = ${t.noteName}${t.isCenter ? " (centro)" : ""}`)
    .join(", ");
}
