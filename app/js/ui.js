// Utilidades de interfaz: creación de elementos, modales, avisos y temporizador.
import { playerName } from './store.js';

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function mount(root, ...nodes) {
  root.replaceChildren(...nodes.flat().filter(Boolean));
}

/** Modal con botones. Devuelve una función para cerrarlo. */
export function modal({ title, body, buttons = [] }) {
  const root = document.getElementById('overlay-root');
  let ov;
  const close = () => ov && ov.remove();
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
    title && h('h2', null, title),
    body,
    buttons.length && h('div', { class: 'modal-actions' },
      buttons.map((b) => h('button', {
        class: `btn ${b.cls || ''}`,
        onclick: () => { close(); b.onClick && b.onClick(); },
      }, b.label))));
  ov = h('div', { class: 'overlay' }, box);
  root.append(ov);
  return close;
}

export function confirmModal(title, text, yesLabel = 'Sí', noLabel = 'No', yesCls = 'red') {
  return new Promise((resolve) => {
    modal({
      title,
      body: text && h('p', { class: 'sub' }, text),
      buttons: [
        { label: noLabel, cls: 'ghost', onClick: () => resolve(false) },
        { label: yesLabel, cls: yesCls, onClick: () => resolve(true) },
      ],
    });
  });
}

let toastWrap;
export function toast(content, { ms = 1800, cls = '' } = {}) {
  if (!toastWrap) { toastWrap = h('div', { class: 'toast-wrap' }); document.body.append(toastWrap); }
  const t = h('div', { class: `toast ${cls}` }, content);
  toastWrap.replaceChildren(t);
  const id = setTimeout(() => t.remove(), ms);
  return () => { clearTimeout(id); t.remove(); };
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  if (s < 60) return String(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Temporizador pausable (cuenta atrás). */
export class Timer {
  constructor(seconds, { onTick, onEnd } = {}) {
    this.total = seconds * 1000;
    this.left = this.total;
    this.running = false;
    this.onTick = onTick;
    this.onEnd = onEnd;
  }
  get seconds() { return this.left / 1000; }
  get fraction() { return this.total ? this.left / this.total : 0; }
  start() {
    if (this.running || this.left <= 0) return;
    this.running = true;
    this.last = performance.now();
    this.iv = setInterval(() => this._step(), 100);
    this.onTick && this.onTick(this.seconds);
  }
  resume() { this.start(); }
  _step() {
    const now = performance.now();
    this.left -= now - this.last;
    this.last = now;
    if (this.left <= 0) {
      this.left = 0;
      clearInterval(this.iv);
      this.running = false;
      this.onTick && this.onTick(0);
      this.onEnd && this.onEnd();
    } else {
      this.onTick && this.onTick(this.seconds);
    }
  }
  pause() {
    if (!this.running) return;
    const now = performance.now();
    this.left = Math.max(0, this.left - (now - this.last));
    clearInterval(this.iv);
    this.running = false;
  }
  stop() { clearInterval(this.iv); this.running = false; }
}

/** Selector J1/J2. */
export function playerPicker(selected, onChange) {
  const wrap = h('div', { class: 'picker' });
  const draw = () => {
    wrap.replaceChildren(...[0, 1].map((p) => h('button', {
      class: `btn j${p + 1} ${selected === p ? 'on' : ''}`,
      onclick: () => { selected = p; draw(); onChange(p); },
    }, playerName(p))));
  };
  draw();
  return wrap;
}

/** Barra de tiempo (número + barra). */
export function timerBar() {
  const time = h('div', { class: 'time' }, '');
  const fill = h('i');
  const el = h('div', { class: 'timerbar' }, time, h('div', { class: 'bar' }, fill));
  return {
    el,
    set(sec, frac) {
      time.textContent = fmtTime(sec);
      time.classList.toggle('low', sec <= 10);
      fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    },
  };
}

/** Intenta mantener la pantalla encendida mientras se juega (solo funciona en https / localhost). */
let wakeLock = null;
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* no disponible */ }
}

export function vibrate(pattern) { try { navigator.vibrate && navigator.vibrate(pattern); } catch { /* */ } }

// ---- Exportar a JSON ----
function jsonFile(name, obj) {
  return new File([JSON.stringify(obj, null, 2)], name, { type: 'application/json' });
}
/** Descarga un objeto como archivo .json. */
export function downloadJSON(name, obj) {
  const url = URL.createObjectURL(jsonFile(name, obj));
  const a = h('a', { href: url, download: name, style: { display: 'none' } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
/** ¿Se pueden compartir archivos (hoja de compartir del móvil)? */
export function canShareFiles() {
  try { return !!(navigator.canShare && navigator.canShare({ files: [jsonFile('x.json', {})] })); } catch { return false; }
}
/** Comparte el .json (WhatsApp, Drive, Archivos…). Si no se puede, lo descarga. */
export async function shareJSON(name, obj) {
  const file = jsonFile(name, obj);
  if (canShareFiles()) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  downloadJSON(name, obj);
}
/** Botones «Descargar JSON» y «Compartir» para un objeto (o función que lo genera). */
export function exportButtons(name, getObj) {
  const get = () => (typeof getObj === 'function' ? getObj() : getObj);
  return h('div', { class: 'row', style: { gap: '8px' } },
    h('button', { class: 'btn ghost grow', onclick: () => { downloadJSON(name, get()); toast('JSON descargado', { cls: 'ok' }); } }, '⬇ Descargar JSON'),
    canShareFiles() && h('button', { class: 'btn ghost grow', onclick: () => shareJSON(name, get()) }, '↗ Compartir'));
}
