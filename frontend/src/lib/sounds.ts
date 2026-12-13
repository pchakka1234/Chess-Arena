/**
 * Small synthesized sound effects (Web Audio API), so the app ships no third-party audio assets.
 */
export type SoundKind = 'move' | 'capture' | 'check' | 'end' | 'illegal';

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  return context;
}

function tone(ctx: AudioContext, frequency: number, start: number, duration: number, gain: number, type: OscillatorType) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, ctx.currentTime + start);
  amp.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  amp.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.005);
  amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration + 0.02);
}

export function playSound(kind: SoundKind): void {
  const ctx = audio();
  if (!ctx) return;
  switch (kind) {
    case 'move':
      tone(ctx, 520, 0, 0.07, 0.18, 'triangle');
      break;
    case 'capture':
      tone(ctx, 300, 0, 0.1, 0.25, 'triangle');
      tone(ctx, 180, 0.03, 0.12, 0.18, 'sine');
      break;
    case 'check':
      tone(ctx, 660, 0, 0.09, 0.18, 'square');
      tone(ctx, 880, 0.1, 0.12, 0.14, 'square');
      break;
    case 'end':
      tone(ctx, 523, 0, 0.35, 0.16, 'sine');
      tone(ctx, 659, 0.08, 0.35, 0.14, 'sine');
      tone(ctx, 784, 0.16, 0.45, 0.12, 'sine');
      break;
    case 'illegal':
      tone(ctx, 140, 0, 0.12, 0.15, 'sawtooth');
      break;
  }
}
