// Tiny WebAudio synth: engine hum that tracks speed, countdown beeps,
// pickup chime, boost whoosh and a finish jingle. No audio files.
let ctx = null, engine = null, engineGain = null;
export function audioStart() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engine = ctx.createOscillator(); engine.type = 'sawtooth';
    const sub = ctx.createOscillator(); sub.type = 'square';
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(filter); sub.connect(filter); filter.connect(engineGain).connect(ctx.destination);
    engine.start(); sub.start(); engine._sub = sub;
  } catch { ctx = null; }
}
export function engineSound(speedRatio, racing) {
  if (!ctx || !engine) return;
  const f = 55 + speedRatio * 165;
  engine.frequency.setTargetAtTime(f, ctx.currentTime, 0.06);
  engine._sub.frequency.setTargetAtTime(f / 2, ctx.currentTime, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.035 + speedRatio * 0.03 : 0, ctx.currentTime, 0.1);
}
function tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slide = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
export const beep = final => tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.1);
export const pickupSound = () => { tone(880, 0.12, 'sine', 0.12); tone(1318, 0.18, 'sine', 0.12, 0.08); };
export const boostSound = () => tone(220, 0.55, 'sawtooth', 0.08, 0, 990);
export const spinSound = () => tone(700, 0.6, 'triangle', 0.12, 0, 140);
export const coinSound = () => tone(1568, 0.09, 'square', 0.05);
export const finishSound = () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.13, i * 0.14));
