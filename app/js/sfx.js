// Efectos de sonido sintetizados (sin archivos).
// Abrir la app con ?silencio en la URL apaga todo el sonido (efectos y canciones).
export const MUTED = new URLSearchParams(location.search).has('silencio');
let ctx = null;

export function unlockAudio() {
  if (MUTED) return;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* sin WebAudio */ }
}

function tone(freq, dur, { type = 'sine', vol = 0.18, when = 0, slide = 0 } = {}) {
  if (!ctx || MUTED) return;
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  tick() { tone(660, 0.12); },
  go() { tone(990, 0.35, { vol: 0.22 }); },
  ok() { tone(660, 0.12); tone(990, 0.22, { when: 0.11 }); },
  ko() { tone(220, 0.38, { type: 'sawtooth', vol: 0.12, slide: -80 }); },
  pass() { tone(520, 0.1, { type: 'triangle' }); tone(440, 0.14, { type: 'triangle', when: 0.09 }); },
  end() { tone(880, 0.18); tone(660, 0.18, { when: 0.18 }); tone(440, 0.4, { when: 0.36 }); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, { when: i * 0.12, vol: 0.2 })); },
  flip() { tone(1200, 0.05, { type: 'triangle', vol: 0.08 }); },
};
