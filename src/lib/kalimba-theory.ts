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
  /** grau na escala a partir da tônica (0 = "1"/dó, 7 = "1" com ponto em cima, -1 = "7" com ponto embaixo) */
  degree: number;
  midi: number;
  noteName: string; // ex: "C4"
  freq: number;
  isCenter: boolean;
  distanceFromCenter: number; // usado para altura visual e cor
}

export const MAJOR_SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11];
const CHROMATIC_PT = ["DÓ", "DÓ#", "RÉ", "RÉ#", "MI", "FÁ", "FÁ#", "SOL", "SOL#", "LÁ", "LÁ#", "SI"];
const CHROMATIC_LETTER = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * Grau mais grave de cada modelo, seguindo as kalimbas mais vendidas em Dó:
 * 8 palhetas = Dó4..Dó5, 17 palhetas = Dó4..Mi6, 21 palhetas = Fá3..Mi6
 * (a de 21 tem 4 notas abaixo do Dó central: Fá3, Sol3, Lá3, Si3).
 */
export function lowestDegree(tineCount: TineCount): number {
  return tineCount === 21 ? -4 : 0;
}

export function highestDegree(tineCount: TineCount): number {
  return lowestDegree(tineCount) + tineCount - 1;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToNoteName(midi: number): { label: string; octave: number } {
  const octave = Math.floor(midi / 12) - 1;
  const semitone = ((midi % 12) + 12) % 12;
  return { label: CHROMATIC_PT[semitone], octave };
}

/** Nome em letra, como vem gravado nas palhetas: "C4", "F#5"... */
export function letterNameForMidi(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${CHROMATIC_LETTER[((midi % 12) + 12) % 12]}${octave}`;
}

/**
 * Notação numérica (a "cifra" padrão de kalimba, gravada nas palhetas):
 * 1..7 = dó..si; pontos em cima = oitavas acima, pontos embaixo = abaixo.
 */
export function numberedNotation(degree: number): { digit: number; octaveShift: number } {
  return { digit: (((degree % 7) + 7) % 7) + 1, octaveShift: Math.floor(degree / 7) };
}

/** Versão em texto, pra copiar/colar: 1, 1°, 1°°, 5. (ponto embaixo). */
export function numberedNotationText(degree: number): string {
  const { digit, octaveShift } = numberedNotation(degree);
  if (octaveShift > 0) return `${digit}${"°".repeat(octaveShift)}`;
  if (octaveShift < 0) return `${digit}${".".repeat(-octaveShift)}`;
  return String(digit);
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
  const lowest = lowestDegree(tineCount);
  for (let meloIndex = 0; meloIndex < tineCount; meloIndex++) {
    const physicalIndex = physicalIndexByMelo[meloIndex];
    const degree = lowest + meloIndex;
    const midi = scaleDegreeToMidi(rootMidi, degree);
    const { label, octave } = midiToNoteName(midi);
    tinesByPhysical[physicalIndex] = {
      position: physicalIndex + 1,
      degree,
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
  const lowest = lowestDegree(tineCount);
  return degrees.map((d) => {
    const clamped = Math.max(0, Math.min(sortedByPitch.length - 1, d - lowest));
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
