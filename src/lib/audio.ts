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

export function playKalimbaTone(freq: number, velocity = 1) {
  const ctx = getContext();
  const now = ctx.currentTime;

  const master = ctx.createGain();
  master.gain.value = 0.5 * velocity;
  master.connect(ctx.destination);

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = Math.min(freq * 10, 8000);
  lowpass.connect(master);

  // Fundamental: onda triangular, decaimento longo (corpo do som).
  const fundamental = ctx.createOscillator();
  fundamental.type = "triangle";
  fundamental.frequency.value = freq;
  const fundamentalGain = ctx.createGain();
  fundamentalGain.gain.setValueAtTime(0, now);
  fundamentalGain.gain.linearRampToValueAtTime(1, now + 0.004);
  fundamentalGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
  fundamental.connect(fundamentalGain).connect(lowpass);

  // Harmônico agudo curto: simula o "tique" metálico do dedilhado.
  const pluck = ctx.createOscillator();
  pluck.type = "sine";
  pluck.frequency.value = freq * 3.01;
  const pluckGain = ctx.createGain();
  pluckGain.gain.setValueAtTime(0.5, now);
  pluckGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  pluck.connect(pluckGain).connect(lowpass);

  fundamental.start(now);
  fundamental.stop(now + 1.5);
  pluck.start(now);
  pluck.stop(now + 0.15);
}
