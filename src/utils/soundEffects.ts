let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.12,
  delay = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export const gameAudio = {
  attract(enabled: boolean) {
    if (!enabled) return;
    playTone(523.25, 0.14, 'triangle', 0.14, 0);
    playTone(659.25, 0.16, 'triangle', 0.14, 0.07);
    playTone(783.99, 0.22, 'sine', 0.15, 0.14);
  },
  repel(enabled: boolean) {
    if (!enabled) return;
    playTone(440, 0.14, 'sawtooth', 0.08, 0);
    playTone(293.66, 0.22, 'triangle', 0.1, 0.08);
  },
  nonMagnetic(enabled: boolean) {
    if (!enabled) return;
    playTone(220, 0.12, 'sine', 0.09, 0);
    playTone(196, 0.14, 'sine', 0.08, 0.08);
  },
  pulse(enabled: boolean) {
    if (!enabled) return;
    playTone(392, 0.15, 'sine', 0.09, 0);
    playTone(587.33, 0.18, 'sine', 0.08, 0.06);
  },
  correct(enabled: boolean) {
    if (!enabled) return;
    playTone(587.33, 0.14, 'triangle', 0.14, 0);
    playTone(880, 0.24, 'triangle', 0.15, 0.1);
  },
  wrong(enabled: boolean) {
    if (!enabled) return;
    playTone(233.08, 0.18, 'triangle', 0.11, 0);
    playTone(196, 0.24, 'triangle', 0.11, 0.12);
  },
  victory(enabled: boolean) {
    if (!enabled) return;
    playTone(523.25, 0.15, 'triangle', 0.14, 0);
    playTone(659.25, 0.15, 'triangle', 0.14, 0.11);
    playTone(783.99, 0.15, 'triangle', 0.14, 0.22);
    playTone(1046.5, 0.35, 'triangle', 0.16, 0.33);
  },
};
