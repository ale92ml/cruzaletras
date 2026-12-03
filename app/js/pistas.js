// Prueba 2 · Dos pistas: 12 palabras, contador objetivo, ✓/✗ por palabra, 90 s, 3 rondas.
import { h, mount, modal, Timer, timerBar, keepAwake, vibrate } from './ui.js';
import { state, addPoint, pickFresh, playerName } from './store.js';
import { loadJSON } from './data.js';
import { sfx, unlockAudio } from './sfx.js';
import { nextButton, testHead } from './nav.js';

export default function pistas(root) {
  const S = state.settings;
  const N = S.pistasWords;
  let all = [];
  let round = 0;
  let player = 0;
  let target = N;
  let words = [];
  let marks = [];
  let phase = 'loading';
  let timer = null;
  let tbar = null;
  let rounds = []; // {player, target, ok, ko, win}
  let alive = true;
  let errMsg = '';
  let closeModal = null;

  loadJSON('data/pistas.json').then((d) => {
    if (!alive) return;
    all = d.palabras;
    phase = 'setup';
    draw();
  }).catch((e) => { errMsg = e.message; phase = 'error'; draw(); });

  const ticks = () => marks.filter((m) => m === 1).length;
  const crosses = () => marks.filter((m) => m === -1).length;

  /** 'win' si ya hay tantos ✓ como el contador; 'lose' si ya no se puede llegar. */
  function evaluate() {
    if (ticks() >= target) return 'win';
    if (crosses() > N - target) return 'lose';
    return null;
  }

  function start() {
    unlockAudio();
    keepAwake(true);
    words = pickFresh('pistas', all, N);
    marks = new Array(N).fill(0);
    phase = 'playing';
    timer = new Timer(S.pistasSeconds, {
      onTick: (s) => tbar && tbar.set(s, timer.fraction),
      onEnd: () => { sfx.end(); vibrate([100, 60, 100]); askConfirm(ticks() >= target ? 'win' : 'lose', true); },
    });
    draw();
    timer.start();
    sfx.go();
  }

  function setMark(i, v) {
    if (phase !== 'playing' && phase !== 'review') return;
    marks[i] = marks[i] === v ? 0 : v;
    if (v === 1 && marks[i] === 1) sfx.ok();
    if (v === -1 && marks[i] === -1) { sfx.ko(); vibrate(80); }
    draw();
    if (phase === 'playing') {
      const r = evaluate();
      if (r) askConfirm(r, false);
    }
  }

  function askConfirm(result, timeUp) {
    timer && timer.pause();
    if (closeModal) closeModal();
    const t = ticks();
    const body = h('div', { style: { display: 'grid', gap: '8px' } },
      h('div', { class: `result-big ${result}` }, result === 'win' ? '¡GANAS!' : 'PIERDES'),
      h('p', { class: 'sub center' },
        timeUp ? `¡Tiempo! ${t} ✓ de ${target} necesarios.`
          : result === 'win' ? `Has llegado a ${t} ✓ (contador: ${target}).`
            : `Con ${crosses()} ✗ ya no se puede llegar a ${target} ✓.`),
      h('p', { class: 'sub center' }, '¿Está bien marcado? Si te equivocaste de botón, rectifica.'));
    closeModal = modal({
      title: timeUp ? 'Se acabó el tiempo' : 'Confirmar resultado',
      body,
      buttons: [
        {
          label: 'Rectificar', cls: 'ghost',
          onClick: () => {
            closeModal = null;
            if (timer.left > 0) { phase = 'playing'; timer.resume(); } else { phase = 'review'; }
            draw();
          },
        },
        { label: 'Confirmar', cls: result === 'win' ? 'green' : 'red', onClick: () => { closeModal = null; finish(result); } },
      ],
    });
  }

  function finish(result) {
    timer && timer.stop();
    const win = result === 'win';
    rounds[round] = { player, target, ok: ticks(), ko: crosses(), win };
    if (win) { addPoint(player); sfx.win(); } else sfx.ko();
    phase = 'result';
    keepAwake(false);
    draw();
  }

  function nextRound() {
    round += 1;
    if (round >= S.pistasRounds) { phase = 'summary'; draw(); return; }
    player = round % 2;
    target = N;
    phase = 'setup';
    draw();
  }

  function draw() {
    const head = testHead('Prueba 2', 'Dos pistas');
    if (phase === 'loading') return mount(root, h('section', { class: 'screen' }, head, h('p', { class: 'sub' }, 'Cargando…')));
    if (phase === 'error') return mount(root, h('section', { class: 'screen' }, head, h('div', { class: 'card msg-ko' }, errMsg), nextButton('pistas')));

    if (phase === 'setup') {
      const val = h('div', { class: 'val' }, target);
      const need = h('div', { class: 'sub center' });
      const upd = () => {
        val.textContent = target;
        need.textContent = target === N
          ? `Hay que acertar las ${N}: un solo ✗ y se pierde.`
          : `Hay que llegar a ${target} ✓. Se pueden fallar como mucho ${N - target}.`;
      };
      upd();
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'sub' }, `Ronda ${round + 1} de ${S.pistasRounds}. Tú ves la palabra y le das a tu pareja solo dos palabras de pista.`),
        h('div', { class: 'card', style: { display: 'grid', gap: '14px' } },
          h('div', { class: 'label' }, '¿Para quién es el punto?'),
          playerPicker(),
          h('div', { class: 'label' }, 'Contador'),
          h('div', { class: 'stepper' },
            h('button', { class: 'btn', onclick: () => { target = Math.max(1, target - 1); upd(); } }, '−'),
            val,
            h('button', { class: 'btn', onclick: () => { target = Math.min(N, target + 1); upd(); } }, '+')),
          need),
        h('button', { class: 'btn green big block', onclick: start }, `Empezar (${S.pistasSeconds} s)`)));
    }

    if (phase === 'playing' || phase === 'review') {
      tbar = timerBar();
      tbar.set(timer.seconds, timer.fraction);
      const list = h('div', { class: 'words' }, words.map((w, i) => h('div', { class: `word-row ${marks[i] === 1 ? 'is-ok' : marks[i] === -1 ? 'is-ko' : ''}` },
        h('div', { class: 'w' }, w),
        h('button', { class: 'mark ok', 'aria-label': `Acierto ${w}`, onclick: () => setMark(i, 1) }, '✓'),
        h('button', { class: 'mark ko', 'aria-label': `Fallo ${w}`, onclick: () => setMark(i, -1) }, '✗'))));
      return mount(root, h('section', { class: 'screen' },
        h('div', { class: 'row' }, h('div', { class: 'grow' }, head),
          h('span', { class: `badge p${player}` }, playerName(player))),
        tbar.el,
        h('div', { class: 'counters' },
          h('span', { class: 'ok' }, `✓ ${ticks()} / ${target}`),
          h('span', { class: 'ko' }, `✗ ${crosses()}`),
          h('span', { class: 'sub', style: { marginLeft: 'auto' } }, `Ronda ${round + 1}/${S.pistasRounds}`)),
        list,
        h('button', {
          class: `btn ${phase === 'review' ? 'green big' : 'ghost'} block`,
          onclick: () => askConfirm(ticks() >= target ? 'win' : 'lose', timer.left <= 0),
        }, phase === 'review' ? 'Confirmar resultado' : 'Terminar ya')));
    }

    if (phase === 'result') {
      const r = rounds[round];
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'card center', style: { display: 'grid', gap: '10px' } },
          h('div', { class: `result-big ${r.win ? 'win' : 'lose'}` }, r.win ? '¡GANADO!' : 'PERDIDO'),
          h('div', { class: 'sub' }, `${r.ok} ✓ · ${r.ko} ✗ · contador ${r.target}`),
          r.win && h('div', null, 'Punto para ', h('span', { class: `badge p${r.player}` }, playerName(r.player)))),
        h('button', { class: 'btn primary big block', onclick: nextRound }, round + 1 >= S.pistasRounds ? 'Ver resumen' : 'Siguiente ronda')));
    }

    if (phase === 'summary') {
      return mount(root, h('section', { class: 'screen' }, head,
        h('div', { class: 'summary-list' }, rounds.map((r, i) => h('div', { class: 'it' },
          h('div', { class: 'x' }, h('b', null, `Ronda ${i + 1}`), h('span', null, `${playerName(r.player)} · ${r.ok}/${r.target} ✓`)),
          h('span', { class: `badge ${r.win ? 'ok' : 'ko'}` }, r.win ? 'Ganada' : 'Perdida')))),
        nextButton('pistas'),
        h('button', { class: 'btn ghost block', onclick: () => { round = 0; rounds = []; player = 0; target = N; phase = 'setup'; draw(); } }, 'Repetir la prueba')));
    }
    return null;
  }

  function playerPicker() {
    const wrap = h('div', { class: 'picker' });
    const paint = () => wrap.replaceChildren(...[0, 1].map((p) => h('button', {
      class: `btn j${p + 1} ${player === p ? 'on' : ''}`, onclick: () => { player = p; paint(); },
    }, playerName(p))));
    paint();
    return wrap;
  }

  draw();
  return () => { alive = false; timer && timer.stop(); if (closeModal) closeModal(); keepAwake(false); };
}
