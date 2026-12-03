// Estado persistente (localStorage): jugadores, marcador, ajustes e historial para no repetir.
const KEY = 'cruzaletras.v1';

const SETTINGS_VERSION = 2;

export const DEFAULTS = {
  players: ['J1', 'J2'],
  scores: [0, 0], // puntos (canciones y dos pistas); cada punto = bonusPerPoint segundos de rosco
  extra: [0, 0], // segundos ganados directamente (memoria)
  settings: {
    songsPerRound: 4,
    countdown: 2,
    pistasRounds: 3,
    pistasSeconds: 90,
    pistasWords: 12,
    memoriaSeconds: 90,
    memoriaReveal: 10,
    memoriaFullBonus: 15,
    roscoSeconds: 150,
    roscoSoloSeconds: 210,
    roscoMode: 'estandar', // dificultad del rosco (ver MODES en rosco.js)
    roscoCustom: [10, 12, 3, 0], // personalizado: fáciles, normales, difíciles, rarísimas
    bonusPerPoint: 15,
    disabledCategories: [],
  },
  settingsVersion: SETTINGS_VERSION,
  learned: {}, // respuestas dadas por buenas a mano en el rosco: { palabra: [respuestas] }
  repaso: [], // palabras del rosco falladas o sin responder: [{ L, w, d, s, lvl, veces, fecha, estado }]
  history: { songs: [], rosco: [], pistas: [], memoria: [] },
  match: null, // { step: 0..3 } cuando hay una partida completa en curso
};

function clone(x) { return JSON.parse(JSON.stringify(x)); }

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw) return clone(DEFAULTS);
    const st = {
      ...clone(DEFAULTS),
      ...raw,
      settings: { ...DEFAULTS.settings, ...(raw.settings || {}) },
      history: { ...clone(DEFAULTS.history), ...(raw.history || {}) },
    };
    if ((raw.settingsVersion || 1) < 2) {
      // v2: cada punto vale 15 s y la cuenta atrás de las canciones es de 2 s
      st.settings.bonusPerPoint = 15;
      st.settings.countdown = 2;
    }
    st.settingsVersion = SETTINGS_VERSION;
    if (!Array.isArray(st.extra)) st.extra = [0, 0];
    if (!Array.isArray(st.repaso)) st.repaso = [];
    st.settings.songsPerRound = Math.max(1, Math.min(9, Math.round(st.settings.songsPerRound) || 4));
    if (!Array.isArray(st.settings.roscoCustom) || st.settings.roscoCustom.length !== 4) st.settings.roscoCustom = [...DEFAULTS.settings.roscoCustom];
    return st;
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
export function addSeconds(p, n) {
  state.extra[p] = Math.max(0, (state.extra[p] || 0) + n);
  save();
  emit();
}
export function resetScores() { state.scores = [0, 0]; state.extra = [0, 0]; save(); emit(); }

/** Respuestas que se dieron por buenas a mano: se aceptan también en adelante. */
export function learnAnswer(word, answer) {
  const a = String(answer || '').trim().toLowerCase();
  if (!a) return;
  const list = state.learned[word] || [];
  if (!list.includes(a)) state.learned[word] = [...list, a];
  save();
}
export function learnedFor(word) { return state.learned[word] || []; }

// ---- Palabras para repasar (las falladas o sin responder en el rosco) ----
const today = () => new Date().toISOString().slice(0, 10);
/** Añade (o actualiza) una palabra. `nueva` = cuenta como una vez más que no se supo. */
export function addRepaso({ L, e, status }, nueva = true) {
  const estado = status === 'ko' ? 'fallada' : 'sin responder';
  const i = state.repaso.findIndex((x) => x.w === e.w && x.L === L);
  const prev = i >= 0 ? state.repaso.splice(i, 1)[0] : null;
  state.repaso.unshift({
    L, w: e.w, d: e.d, s: e.s || [], lvl: e.lvl,
    veces: (prev ? prev.veces : 0) + (nueva || !prev ? 1 : 0),
    fecha: today(), estado,
  });
  save();
}
/** Deshace una vez (p. ej. si al final del rosco se corrige una letra a acertada). */
export function undoRepaso(w, L) {
  const x = state.repaso.find((r) => r.w === w && r.L === L);
  if (!x) return;
  if (x.veces > 1) { x.veces -= 1; save(); } else removeRepaso(w, L);
}
export function removeRepaso(w, L) {
  state.repaso = state.repaso.filter((x) => !(x.w === w && (L == null || x.L === L)));
  save();
}
export function clearRepaso() { state.repaso = []; save(); }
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
/** ¿Esta prueba se está jugando dentro de una partida completa? */
export function inMatch(key) {
  return !!(state.match && STEPS[state.match.step]?.key === key);
}
export function matchStepOf(key) {
  if (!state.match) return -1;
  return STEPS[state.match.step]?.key === key ? state.match.step : -1;
}
