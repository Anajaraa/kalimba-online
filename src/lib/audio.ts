// Sintetizador simples que imita o timbre metálico/percussivo de uma
// palheta de kalimba usando apenas Web Audio API (sem samples externos).

let audioCtx: AudioContext | null = null;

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

/** Deve ser chamado dentro de um gesto do usuário (clique/toque/tecla) para desbloquear áudio no mobile. */
export function unlockAudio() {
  getContext();
}

/**
 * Agenda uma palheta tocando em qualquer contexto de áudio (ao vivo ou
 * offline), a partir de `startAt` (tempo absoluto do próprio contexto).
 * Reaproveitado tanto pelo toque ao vivo quanto pela renderização de
 * exportação (MP3/vídeo).
 */
export function scheduleKalimbaTone(
  ctx: BaseAudioContext,
  destination: AudioNode,
  freq: number,
  startAt: number,
  velocity = 1,
) {
  const master = ctx.createGain();
  master.gain.value = 0.5 * velocity;
  master.connect(destination);

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = Math.min(freq * 10, 8000);
  lowpass.connect(master);

  // Fundamental: onda triangular, decaimento longo (corpo do som).
  const fundamental = ctx.createOscillator();
  fundamental.type = "triangle";
  fundamental.frequency.value = freq;
  const fundamentalGain = ctx.createGain();
  fundamentalGain.gain.setValueAtTime(0, startAt);
  fundamentalGain.gain.linearRampToValueAtTime(1, startAt + 0.004);
  fundamentalGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.4);
  fundamental.connect(fundamentalGain).connect(lowpass);

  // Harmônico agudo curto: simula o "tique" metálico do dedilhado.
  const pluck = ctx.createOscillator();
  pluck.type = "sine";
  pluck.frequency.value = freq * 3.01;
  const pluckGain = ctx.createGain();
  pluckGain.gain.setValueAtTime(0.5, startAt);
  pluckGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.12);
  pluck.connect(pluckGain).connect(lowpass);

  fundamental.start(startAt);
  fundamental.stop(startAt + 1.5);
  pluck.start(startAt);
  pluck.stop(startAt + 0.15);
}

export function playKalimbaTone(freq: number, velocity = 1) {
  const ctx = getContext();
  scheduleKalimbaTone(ctx, ctx.destination, freq, ctx.currentTime, velocity);
}
