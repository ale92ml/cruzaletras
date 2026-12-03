// El rosco: dos jugadores, cada uno con su rosco A-Z y su reloj. Se cambia de turno al fallar o al pasar.
import { h, mount, modal, Timer, toast, keepAwake, vibrate, fmtTime } from './ui.js';
import { state, save, pickFresh, playerName, shuffle } from './store.js';
import { loadJSON } from './data.js';
import { sfx, unlockAudio } from './sfx.js';
import { checkWord, norm } from './text.js';
import { nextButton, testHead } from './nav.js';

export const LETTERS = 'ABCDEFGHIJLMNÑOPQRSTUVXYZ'.split('');
const CONTAINS = new Set(['Ñ', 'Q', 'X', 'Y']);
const LEVEL_NAME = { 1: 'Fácil', 2: 'Normal', 3: 'Difícil' };
const MIX = [...Array(10).fill(1), ...Array(12).fill(2), ...Array(3).fill(3)];

function ruleText(L) { return CONTAINS.has(L) ? `Contiene la ${L}` : `Empieza por la ${L}`; }
function aciertos(n) { return n === 1 ? '1 acierto' : `${n} aciertos`; }

/** Monta los dos roscos sin repetir palabras entre ellos ni con partidas anteriores. */
function buildRoscos(data) {
  const used = new Set();
  let hist = new Set(state.history.rosco || []);
  const roscos = [0, 1].map(() => {
    const lv = shuffle(MIX);
    return LETTERS.map((L, i) => {
      const pool = data.letters[L] || [];
      let c = pool.filter((e) => e.lvl === lv[i] && !used.has(e.w) && !hist.has(e.w));
      if (!c.length) {
        // agotadas las de este nivel en esta letra: se "olvidan" para que puedan volver a salir
        const lvlWords = new Set(pool.filter((e) => e.lvl === lv[i]).map((e) => e.w));
        state.history.rosco = (state.history.rosco || []).filter((w) => !lvlWords.has(w));
        hist = new Set(state.history.rosco);
        c = pool.filter((e) => e.lvl === lv[i] && !used.has(e.w));
      }
      if (!c.length) c = pool.filter((e) => !used.has(e.w));
      const e = c[Math.floor(Math.random() * c.length)];
      used.add(e.w);
      return { L, e, status: 'pending', answer: '' };
    });
  });
  state.history.rosco = [...(state.history.rosco || []), ...used];
  save();
  return roscos;
}

export default function rosco(root) {
  const S = state.settings;
  let data = null;
  let phase = 'loading';
  let errMsg = '';
  let P = [];
  let cp = 0;
  let starter = state.scores[1] < state.scores[0] ? 1 : 0;
  let alive = true;
  let viewTab = 0;
  let closeModal = null;
  const refs = {};

  loadJSON('data/rosco.json').then((d) => {
    if (!alive) return;
    data = d;
    phase = 'setup';
    draw();
  }).catch((e) => { errMsg = e.message; phase = 'error'; draw(); });

  const secondsFor = (p) => S.roscoSeconds + (state.scores[p] || 0) * S.bonusPerPoint;
  const okCount = (p) => P[p].letters.filter((l) => l.status === 'ok').length;
  const koCount = (p) => P[p].letters.filter((l) => l.status === 'ko').length;
  const pendCount = (p) => P[p].letters.filter((l) => l.status === 'pending').length;
  const active = (p) => P[p].timer.left > 0 && pendCount(p) > 0;
  const cur = () => P[cp].letters[P[cp].idx];

  function nextPending(p, from, includeFrom = false) {
    const n = LETTERS.length;
    for (let k = includeFrom ? 0 : 1; k <= n; k++) {
      const i = (from + k) % n;
      if (P[p].letters[i].status === 'pending') return i;
    }
    return -1;
  }

  // ---------- flujo ----------
  function startGame() {
    unlockAudio();
    const roscos = buildRoscos(data);
    P = [0, 1].map((p) => ({
      letters: roscos[p],
      idx: 0,
      timer: new Timer(secondsFor(p), {
        onTick: () => paintClock(),
        onEnd: () => timeUp(),
      }),
    }));
    cp = starter;
    phase = 'turn';
    draw();
  }

  function beginTurn() {
    unlockAudio();
    keepAwake(true);
    const i = nextPending(cp, P[cp].idx, true);
    if (i >= 0) P[cp].idx = i;
    phase = 'play';
    draw();
    P[cp].timer.start();
    sfx.go();
    if (refs.input) refs.input.focus();
  }

  function submit() {
    if (phase !== 'play' || closeModal) return;
    const value = refs.input.value;
    if (!value.trim()) { refs.input.focus(); return; }
    const l = cur();
    const r = checkWord(value, [l.e.w, ...(l.e.s || [])]);
    l.answer = value.trim();
    refs.input.value = '';
    if (r.ok) {
      l.status = 'ok';
      sfx.ok();
      if (r.fixed || norm(value) !== value.trim().toLowerCase() || value.trim().toLowerCase() !== r.word) {
        if (value.trim().toLowerCase() !== r.word) toast(`✓ ${r.word.toUpperCase()}${r.fixed ? ' (corregida)' : ''}`, { cls: 'ok', ms: 1600 });
      }
      advanceSame();
    } else {
      l.status = 'ko';
      sfx.ko();
      vibrate(200);
      P[cp].timer.pause();
      paintPlay();
      showWrong(l);
    }
  }

  function advanceSame() {
    const i = nextPending(cp, P[cp].idx);
    if (i < 0) {
      P[cp].timer.pause();
      sfx.win();
      toast(`¡${playerName(cp)} ha completado su rosco!`, { cls: 'ok' });
      switchTurn();
      return;
    }
    P[cp].idx = i;
    paintPlay();
    if (refs.input) refs.input.focus();
  }

  function showWrong(l) {
    closeModal = modal({
      title: '✗ Fallo',
      body: h('div', { style: { display: 'grid', gap: '8px' } },
        h('div', { class: 'label' }, `Era (${ruleText(l.L).toLowerCase()})`),
        h('div', { style: { fontSize: '30px', fontWeight: 900, color: 'var(--yellow)', textTransform: 'uppercase' } }, l.e.w),
        l.e.s && l.e.s.length ? h('div', { class: 'sub' }, `También valía: ${l.e.s.join(', ')}`) : null,
        h('div', { class: 'sub' }, `Tu respuesta: «${l.answer}»`)),
      buttons: [
        {
          label: 'Dar por buena', cls: 'ghost',
          onClick: () => { closeModal = null; l.status = 'ok'; sfx.ok(); P[cp].timer.resume(); advanceSame(); },
        },
        {
          label: 'Continuar', cls: 'primary',
          onClick: () => {
            closeModal = null;
            const i = nextPending(cp, P[cp].idx);
            if (i >= 0) P[cp].idx = i;
            switchTurn();
          },
        },
      ],
    });
  }

  function pass() {
    if (phase !== 'play' || closeModal) return;
    sfx.pass();
    const i = nextPending(cp, P[cp].idx);
    if (i >= 0) P[cp].idx = i;
    if (refs.input) refs.input.value = '';
    switchTurn();
  }

  function switchTurn() {
    P[cp].timer.pause();
    const other = 1 - cp;
    if (active(other)) {
      cp = other;
      phase = 'turn';
      draw();
    } else if (active(cp)) {
      const i = nextPending(cp, P[cp].idx, true);
      if (i >= 0) P[cp].idx = i;
      if (phase !== 'play') { phase = 'play'; draw(); } else paintPlay();
      P[cp].timer.resume();
      if (refs.input) refs.input.focus();
    } else {
      end();
    }
  }

  function timeUp() {
    if (phase !== 'play') return;
    sfx.end();
    vibrate([120, 60, 120]);
    if (closeModal) { closeModal(); closeModal = null; }
    toast(`¡Se acabó el tiempo de ${playerName(cp)}!`, { cls: 'ko', ms: 2200 });
    switchTurn();
  }

  function end() {
    P.forEach((x) => x.timer.stop());
    phase = 'end';
    viewTab = 0;
    keepAwake(false);
    sfx.win();
    draw();
  }

  // ---------- pintado ----------
  function playersBar() {
    refs.pl = [0, 1].map((p) => {
      const tm = h('span', { class: 'tm' }, fmtTime(P[p].timer.seconds));
      const ok = h('span', { class: 'ok' }, `✓ ${okCount(p)}`);
      const ko = h('span', { class: 'ko' }, `✗ ${koCount(p)}`);
      const el = h('div', { class: `pl j${p + 1} ${p === cp ? 'on' : ''}` },
        h('div', { class: 'nm' }, playerName(p)), h('div', { class: 'st' }, ok, ko, tm));
      return { el, tm, ok, ko };
    });
    return h('div', { class: 'players' }, refs.pl.map((x) => x.el));
  }

  function ringEl(p, { withMid = true } = {}) {
    const n = LETTERS.length;
    refs.lt = P[p].letters.map((l, i) => {
      const a = ((-90 + (i * 360) / n) * Math.PI) / 180;
      return h('div', {
        class: 'lt',
        style: { left: `${50 + 44 * Math.cos(a)}%`, top: `${50 + 44 * Math.sin(a)}%` },
      }, l.L);
    });
    refs.midTime = h('div', { class: 'tm' }, fmtTime(P[p].timer.seconds));
    refs.midOk = h('div', { class: 'ac' }, aciertos(okCount(p)));
    return h('div', { class: 'rosco' }, refs.lt,
      withMid && h('div', { class: 'mid' }, h('div', null, h('div', { class: 'who', style: { color: `var(--j${p + 1})` } }, playerName(p)), refs.midTime, refs.midOk)));
  }

  function paintRing(p) {
    if (!refs.lt) return;
    P[p].letters.forEach((l, i) => {
      const el = refs.lt[i];
      el.className = `lt ${l.status === 'pending' ? '' : l.status} ${phase === 'play' && i === P[p].idx && p === cp ? 'cur' : ''}`;
    });
    if (refs.midOk) refs.midOk.textContent = aciertos(okCount(p));
  }

  function paintClock() {
    if (!P.length) return;
    if (refs.pl) refs.pl.forEach((x, p) => { x.tm.textContent = fmtTime(P[p].timer.seconds); });
    if (refs.midTime) {
      const s = P[cp].timer.seconds;
      refs.midTime.textContent = fmtTime(s);
      refs.midTime.classList.toggle('low', s <= 10);
    }
  }

  function paintPlay() {
    const l = cur();
    paintRing(cp);
    if (refs.pl) refs.pl.forEach((x, p) => { x.ok.textContent = `✓ ${okCount(p)}`; x.ko.textContent = `✗ ${koCount(p)}`; });
    if (refs.rule) {
      refs.rule.replaceChildren(
        h('span', null, ruleText(l.L)),
        h('span', { class: `lvl l${l.e.lvl}` }, LEVEL_NAME[l.e.lvl] || ''));
      refs.def.textContent = l.e.d;
    }
    paintClock();
  }

  function draw() {
    const head = testHead('Final', 'El rosco');
    Object.keys(refs).forEach((k) => delete refs[k]);
    if (phase === 'loading') return mount(root, h('section', { class: 'screen' }, head, h('p', { class: 'sub' }, 'Cargando palabras…')));
    if (phase === 'error') return mount(root, h('section', { class: 'screen' }, head, h('div', { class: 'card msg-ko' }, errMsg), nextButton('rosco')));

    if (phase === 'setup') {
      const pick = h('div', { class: 'picker' });
      const paintPick = () => pick.replaceChildren(...[0, 1].map((p) => h('button', {
        class: `btn j${p + 1} ${starter === p ? 'on' : ''}`, onclick: () => { starter = p; paintPick(); },
      }, playerName(p))));
      paintPick();
      return mount(root, h('section', { class: 'screen' }, head,
        h('p', { class: 'sub' }, 'Cada uno tiene su rosco y su reloj. Si aciertas, sigues; si fallas o pasas, le toca al otro. Las palabras con tilde o con alguna errata también valen.'),
        h('div', { class: 'card', style: { display: 'grid', gap: '10px' } },
          h('div', { class: 'label' }, 'Tiempo de cada uno'),
          [0, 1].map((p) => h('div', { class: 'row' },
            h('b', { class: 'grow', style: { color: `var(--j${p + 1})` } }, playerName(p)),
            h('span', { class: 'sub' }, `${S.roscoSeconds} s + ${state.scores[p] || 0} pts × ${S.bonusPerPoint} s =`),
            h('b', { style: { fontSize: '20px' } }, fmtTime(secondsFor(p))))),
          h('div', { class: 'label', style: { marginTop: '6px' } }, '¿Quién empieza?'),
          pick),
        h('button', { class: 'btn green big block', onclick: startGame }, 'Empezar el rosco')));
    }

    if (phase === 'turn') {
      return mount(root, h('section', { class: 'screen' },
        playersBar(),
        h('div', { class: 'card turn-card' },
          h('div', { class: 'label' }, 'Turno de'),
          h('div', { class: 'who', style: { color: `var(--j${cp + 1})` } }, playerName(cp)),
          h('div', { class: 'sub', style: { marginBottom: '16px' } }, `Le quedan ${fmtTime(P[cp].timer.seconds)} · ${pendCount(cp)} letras por responder`),
          h('button', { class: `btn j${cp + 1} big block`, onclick: beginTurn }, '¡Vamos!')),
        ringEl(cp)));
    }

    if (phase === 'play') {
      refs.rule = h('div', { class: 'rule' });
      refs.def = h('div', { class: 'def' });
      refs.input = h('input', {
        class: 'input', placeholder: 'Respuesta…', autocomplete: 'off', autocorrect: 'off',
        autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'send',
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } },
      });
      mount(root, h('section', { class: 'screen' },
        playersBar(),
        h('div', { class: 'defcard' }, refs.rule, refs.def),
        h('div', { class: 'answer-row' }, refs.input, h('button', { class: 'btn primary', onclick: submit }, 'Responder')),
        h('button', { class: 'btn yellow big block', onclick: pass }, 'PASO ⟳'),
        ringEl(cp)));
      paintPlay();
      return null;
    }

    if (phase === 'end') {
      const score = (p) => [okCount(p), -koCount(p)];
      const [a0, b0] = score(0);
      const [a1, b1] = score(1);
      let winner = null;
      if (a0 !== a1) winner = a0 > a1 ? 0 : 1;
      else if (b0 !== b1) winner = b0 > b1 ? 0 : 1;
      const table = h('div', { class: 'res-table' }, P[viewTab].letters.map((l) => h('div', { class: 'res-row' },
        h('button', {
          class: `L ${l.status === 'pending' ? '' : l.status}`,
          'aria-label': `Corregir letra ${l.L}`,
          onclick: () => { l.status = l.status === 'ok' ? 'ko' : l.status === 'ko' ? 'pending' : 'ok'; draw(); },
        }, l.L),
        h('div', { class: 'x' },
          h('b', null, l.e.w), l.e.s && l.e.s.length ? h('span', { class: 'sub' }, ` (${l.e.s.join(', ')})`) : null,
          h('div', { class: 'd' }, `${ruleText(l.L)} · ${LEVEL_NAME[l.e.lvl]}: ${l.e.d}`),
          l.answer && h('div', { class: 'a' }, `Respuesta: «${l.answer}»`)))));
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'winner', style: { color: winner == null ? 'var(--yellow)' : `var(--j${winner + 1})` } },
          winner == null ? '¡Empate!' : `¡Gana ${playerName(winner)}!`),
        h('div', { class: 'big-score' }, [0, 1].map((p) => h('div', { class: `j${p + 1}` },
          h('div', { class: 'who' }, playerName(p)),
          h('div', { class: 'pts' }, okCount(p)),
          h('div', { class: 'sub' }, `${koCount(p)} ${koCount(p) === 1 ? 'fallo' : 'fallos'} · ${pendCount(p)} sin responder`)))),
        h('div', { class: 'tabs' }, [0, 1].map((p) => h('button', {
          class: `btn small j${p + 1} ${viewTab === p ? 'on' : ''}`, onclick: () => { viewTab = p; draw(); },
        }, `Rosco de ${playerName(p)}`))),
        h('div', { class: 'sub' }, 'Toca una letra para corregirla (✓ → ✗ → sin responder).'),
        table,
        nextButton('rosco'),
        h('button', { class: 'btn ghost block', onclick: () => { phase = 'setup'; draw(); } }, 'Otro rosco')));
    }
    return null;
  }

  draw();
  return () => {
    alive = false;
    P.forEach((x) => x.timer.stop());
    if (closeModal) closeModal();
    keepAwake(false);
  };
}
