// Normalización y comparación tolerante de respuestas (tildes, mayúsculas, faltas de ortografía).

const N_MARK = '\u0001';

/** minúsculas, sin tildes ni diéresis (pero conservando la ñ), sin signos. */
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ñ/g, N_MARK)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(new RegExp(N_MARK, 'g'), 'ñ')
    .replace(/[^a-zñ0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Pronunciación" aproximada para perdonar faltas típicas: b/v, h, ll/y, c/z/s, g/j, qu/k, dobles... */
export function phon(s) {
  let t = norm(s).replace(/ /g, '');
  t = t
    .replace(/ch/g, 'X')
    .replace(/h/g, '')
    .replace(/qu/g, 'k')
    .replace(/c([ei])/g, 's$1')
    .replace(/z/g, 's')
    .replace(/c/g, 'k')
    .replace(/gu([ei])/g, 'G$1')
    .replace(/g([ei])/g, 'j$1')
    .replace(/G/g, 'g')
    .replace(/v/g, 'b')
    .replace(/w/g, 'u')
    .replace(/ll/g, 'y')
    .replace(/y$/, 'i')
    .replace(/x/g, 'ks')
    .replace(/X/g, 'ch')
    .replace(/(.)\1+/g, '$1');
  return t;
}

/** Distancia de edición (con transposiciones). */
export function dist(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const d = [];
  for (let i = 0; i <= m; i++) { d.push(new Array(n + 1).fill(0)); d[i][0] = i; }
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

/** Erratas permitidas según la longitud de la palabra. */
export function tolerance(len) {
  if (len <= 4) return 0;
  if (len <= 7) return 1;
  return 2;
}

const ARTICLES = /^(el|la|los|las|un|una|unos|unas|lo) /;

/**
 * Comprueba una respuesta del rosco frente a la palabra y sus sinónimos.
 * Devuelve { ok, word, fixed } — fixed = se aceptó corrigiendo una errata.
 */
export function checkWord(input, answers) {
  const n = norm(input).replace(ARTICLES, '').replace(/ /g, '');
  if (!n) return { ok: false };
  for (const a of answers) {
    if (n === norm(a).replace(/ /g, '')) return { ok: true, word: a, fixed: false };
  }
  const pn = phon(n);
  for (const a of answers) {
    const na = norm(a).replace(/ /g, '');
    if (pn === phon(na)) return { ok: true, word: a, fixed: true };
    const t = tolerance(na.length);
    if (t && (dist(n, na) <= t || dist(pn, phon(na)) <= t)) return { ok: true, word: a, fixed: true };
  }
  return { ok: false };
}

// Palabras que no cuentan para acertar una canción (si no, "la" valdría para todo).
const STOP = new Set(`a al ante con contra de del desde el en entre hacia hasta la las lo los mas me mi mis no o para pero por que se sin so su sus te tu tus un una unas uno unos y ya yo e u le les nos os es si
the an of to in on and or my your you me is it be for at by from with as are i im its this that oh feat ft featuring remix mix version edit live radio original vivo directo extended vs x`
  .split(/\s+/).filter(Boolean));

export function songTokens(song) {
  return norm(`${song.t} ${song.a || ''}`).split(' ').filter((w) => w && !STOP.has(w));
}

/** Prueba de canciones: vale si alguna palabra escrita coincide con alguna del título o del artista. */
export function checkSong(input, song) {
  const typed = norm(input);
  if (!typed) return { ok: false };
  const words = typed.split(' ').filter((w) => w.length >= 2 && !STOP.has(w));
  const tokens = songTokens(song);
  for (const w of words) {
    for (const t of tokens) {
      if (w === t) return { ok: true, hit: t };
      if (t.length >= 4 && phon(w) === phon(t)) return { ok: true, hit: t, fixed: true };
      const tl = tolerance(t.length);
      if (tl && (dist(w, t) <= tl || dist(phon(w), phon(t)) <= tl)) return { ok: true, hit: t, fixed: true };
    }
  }
  // "daddyyankee" o frases pegadas
  const glued = typed.replace(/ /g, '');
  if (glued.length >= 5 && norm(`${song.t} ${song.a || ''}`).replace(/ /g, '').includes(glued)) return { ok: true, hit: typed };
  return { ok: false };
}
