// Estado persistente (localStorage): jugadores, marcador, ajustes e historial para no repetir.
const KEY = 'cruzaletras.v1';

export const DEFAULTS = {
  players: ['J1', 'J2'],
  scores: [0, 0],
  settings: {
    songsPerRound: 4,
    countdown: 3,
    pistasRounds: 3,
    pistasSeconds: 90,
    pistasWords: 12,
    memoriaSeconds: 90,
    memoriaReveal: 10,
    roscoSeconds: 150,
    bonusPerPoint: 10,
    disabledCategories: [],
  },
  history: { songs: [], rosco: [], pistas: [], memoria: [] },
  match: null, // { step: 0..3 } cuando hay una partida completa en curso
};

function clone(x) { return JSON.parse(JSON.stringify(x)); }

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw) return clone(DEFAULTS);
    return {
      ...clone(DEFAULTS),
      ...raw,
      settings: { ...DEFAULTS.settings, ...(raw.settings || {}) },
      history: { ...clone(DEFAULTS.history), ...(raw.history || {}) },
    };
  } catch {
    return clone(DEFAULTS);
  }
}

export const state = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sin almacenamiento: seguimos en memoria */ }
}

const scoreListeners = new Set();
export function onScoreChange(fn) { scoreListeners.add(fn); return () => scoreListeners.delete(fn); }
function emit() { scoreListeners.forEach((f) => f()); }

export function addPoint(p, n = 1) {
  state.scores[p] = Math.max(0, (state.scores[p] || 0) + n);
  save();
  emit();
}
export function resetScores() { state.scores = [0, 0]; save(); emit(); }
export function playerName(p) { return (state.players[p] || '').trim() || `J${p + 1}`; }
export function setPlayerName(p, name) { state.players[p] = name; save(); emit(); }

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Elige n elementos del pool evitando los ya usados (historial). Si no quedan, se reinicia el historial. */
export function pickFresh(kind, pool, n, idOf = (x) => x) {
  const hist = new Set(state.history[kind] || []);
  let fresh = pool.filter((x) => !hist.has(idOf(x)));
  if (fresh.length < n) {
    state.history[kind] = [];
    fresh = pool.slice();
  }
  const chosen = shuffle(fresh).slice(0, n);
  state.history[kind] = [...(state.history[kind] || []), ...chosen.map(idOf)];
  save();
  return chosen;
}

// ---- Partida completa ----
export const STEPS = [
  { key: 'canciones', name: 'La canción' },
  { key: 'pistas', name: 'Dos pistas' },
  { key: 'memoria', name: 'Memoria' },
  { key: 'rosco', name: 'El rosco' },
];
export function startMatch() { state.match = { step: 0 }; resetScores(); save(); }
export function endMatch() { state.match = null; save(); emit(); }
export function matchStepOf(key) {
  if (!state.match) return -1;
  return STEPS[state.match.step]?.key === key ? state.match.step : -1;
}
