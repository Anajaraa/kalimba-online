// Toca samples reais de kalimba via soundfont-player, no lugar da síntese por
// osciladores. Duas fontes sonoras à escolha: o instrumento "kalimba" do
// soundfont público FluidR3_GM, e o soundfont "Keylimba" vendorizado de
// github.com/Dunamis4tw/kalimba-online (MIT) em /public/soundfonts/keylimba.

import Soundfont, { type SoundfontPlayer } from "soundfont-player";

export type SoundfontId = "kalimba" | "keylimba";

const KEYLIMBA_URL = "/soundfonts/keylimba/kalimba.mp3.js";

function instrumentNameFor(id: SoundfontId): string {
  return id === "keylimba" ? KEYLIMBA_URL : "kalimba";
}

function freqToMidi(freq: number): number {
  return Math.round(69 + 12 * Math.log2(freq / 440));
}

let audioCtx: AudioContext | null = null;
let currentSoundfont: SoundfontId = "kalimba";
let liveInstrument: Promise<SoundfontPlayer> | null = null;

function getContext(): AudioContext {
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

function loadLiveInstrument(): Promise<SoundfontPlayer> {
  const ctx = getContext();
  if (!liveInstrument) {
    liveInstrument = Soundfont.instrument(ctx, instrumentNameFor(currentSoundfont));
  }
  return liveInstrument;
}

/** Troca a fonte sonora usada no toque ao vivo (não afeta exportações já em andamento). */
export function setSoundfont(id: SoundfontId) {
  if (id === currentSoundfont) return;
  currentSoundfont = id;
  liveInstrument = audioCtx ? Soundfont.instrument(audioCtx, instrumentNameFor(id)) : null;
}

export function getSoundfont(): SoundfontId {
  return currentSoundfont;
}

/** Deve ser chamado dentro de um gesto do usuário (clique/toque/tecla) para desbloquear áudio no mobile. */
export function unlockAudio() {
  getContext();
  void loadLiveInstrument();
}

export function playKalimbaTone(freq: number, velocity = 1) {
  const ctx = getContext();
  const midi = freqToMidi(freq);
  void loadLiveInstrument().then((player) => {
    player.play(midi, ctx.currentTime, { gain: 0.7 * velocity });
  });
}

/**
 * Carrega a fonte sonora escolhida dentro de um contexto/destino específico
 * (ex: OfflineAudioContext de exportação) e devolve uma função pra agendar
 * notas nele, no lugar de scheduleKalimbaTone.
 */
export async function loadInstrument(
  ctx: BaseAudioContext,
  destination: AudioNode,
  soundfont: SoundfontId = currentSoundfont,
): Promise<(freq: number, startAt: number, velocity?: number) => void> {
  const player = await Soundfont.instrument(ctx, instrumentNameFor(soundfont), { destination });
  return (freq, startAt, velocity = 1) => {
    player.play(freqToMidi(freq), startAt, { gain: 0.7 * velocity });
  };
}
