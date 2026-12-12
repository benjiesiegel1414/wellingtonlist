/* Dressage explainer tools: arena figures and letter quiz, footfall patterns, judge's sheet, freestyle score, levels.
   Rule values (arena size and letters, scale of marks, error penalties, freestyle formula) come from the
   FEI, U.S. Equestrian and U.S. Dressage Federation sources cited in the article. */
(function () {
  'use strict';
  var D = document, NS = 'http://www.w3.org/2000/svg';
  function $(s, r) { return (r || D).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); }
  function el(tag, attrs, kids) {
    var n = D.createElement(tag), k;
    if (attrs) for (k in attrs) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? D.createTextNode(c) : c); });
    return n;
  }
  function s(tag, attrs, text) {
    var n = D.createElementNS(NS, tag), k;
    if (attrs) for (k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function cell(k, v, hot) { return el('div', { 'class': 'eq-cell' + (hot ? ' hot' : '') }, [el('span', { 'class': 'eq-k', text: k }), el('span', { 'class': 'eq-v', text: v })]); }
  var reduceMotion = false;
  try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  function onResize(host, fn) {
    var last = host.clientWidth, timer;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (host.clientWidth !== last) { last = host.clientWidth; fn(); } }, 160);
    });
  }
  function guard(name, fn) { try { fn(); } catch (e) { if (window.console) console.error('eq-dressage: ' + name, e); } }
  function pressed(box, test) { $$('.eq-chip', box).forEach(function (c) { c.setAttribute('aria-pressed', test(c) ? 'true' : 'false'); }); }
  function pct3(x) { return x.toFixed(3) + '%'; }
  function trim(x) { return String(Math.round(x * 100) / 100); }

  /* ---- Scoring rules ---- */
  // FEI scale of marks, 0 to 10 (FEI Dressage Rules). Half marks are allowed.
  var WORDS = ['Not executed', 'Very bad', 'Bad', 'Fairly bad', 'Insufficient', 'Sufficient', 'Satisfactory', 'Fairly good', 'Good', 'Very good', 'Excellent'];
  var ERROR_POINTS = 2;     // FEI tests: the first error of course costs 2 percentage points per judge; the second is elimination
  var TIME_FAULT = 0.5;     // freestyle: 0.5% off the artistic score when the test runs long or short
  // One judge's sheet: marks times coefficients, divided by the most points possible.
  function sheet(marks, coefs) {
    var pts = 0, max = 0, i;
    for (i = 0; i < marks.length; i++) { pts += marks[i] * coefs[i]; max += 10 * coefs[i]; }
    return { points: pts, max: max, pct: max ? pts / max * 100 : 0 };
  }
  // The score on the board is the average of the judges' percentages.
  function panel(list) { var t = 0; list.forEach(function (v) { t += v; }); return list.length ? t / list.length : 0; }
  // Freestyle: five artistic marks, each with coefficient 4 (200 points), become a percentage; the final score is the average of the two halves.
  function freestyle(tech, art, timeFault) {
    var sum = 0; art.forEach(function (v) { sum += v; });
    var artistic = sum * 4 / 200 * 100 - (timeFault ? TIME_FAULT : 0);
    return { technical: tech, artistic: artistic, final: (tech + artistic) / 2 };
  }
  window.eqDressage = { sheet: sheet, panel: panel, freestyle: freestyle, words: WORDS };

  /* Builds a labelled slider row: name, coefficient tag, live value. Returns the input. */
  function sliderRow(host, id, name, coef, min, max, step, value, show) {
    var out = el('output', { id: id + '-out', 'for': id });
    var input = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(value) });
    var head = el('span', null, [el('span', { text: name }), coef > 1 ? el('span', { 'class': 'eq-x', text: coef === 2 ? 'counts double' : 'counts ' + coef + ' times' }) : null, out]);
    host.appendChild(el('label', { 'class': 'eq-field', 'for': id }, [head, input]));
    input._show = function () { out.textContent = show(+input.value); };
    input._show();
    return input;
  }

  /* =====================================================================
     1. Ride the arena: figures to scale, judges, letter quiz
     ===================================================================== */
  guard('arena', function () {
    var root = $('#eq-arena');
    if (!root) return;
    var stage = $('#eq-arena-stage', root), board = $('#eq-arena-board', root), result = $('#eq-arena-result', root);
    var figBox = $('#eq-arena-figs', root), playBtn = $('#eq-arena-play', root), judgeBtn = $('#eq-arena-judges', root), quizBtn = $('#eq-arena-quiz', root);
    var LEN = 60, WID = 20, FT = 3.28084, PI = Math.PI; // metres (FEI Dressage Rules)
    // [letter, metres from the A end, metres across from the K-E-H side, kind]. Corner letters are 6 m in, the rest 12 m apart.
    var LET = [
      ['A', 0, 10, 'end'], ['K', 6, 0, 'top'], ['V', 18, 0, 'top'], ['E', 30, 0, 'top'], ['S', 42, 0, 'top'], ['H', 54, 0, 'top'],
      ['C', 60, 10, 'end'], ['M', 54, 20, 'bot'], ['R', 42, 20, 'bot'], ['B', 30, 20, 'bot'], ['P', 18, 20, 'bot'], ['F', 6, 20, 'bot'],
      ['D', 6, 10, 'mid'], ['L', 18, 10, 'mid'], ['X', 30, 10, 'mid'], ['I', 42, 10, 'mid'], ['G', 54, 10, 'mid']
    ];
    function arc(c, r, a0, a1) {
      var n = 48, out = [], i, a;
      for (i = 0; i <= n; i++) { a = a0 + (a1 - a0) * i / n; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
      return out;
    }
    var FIGS = [
      { id: 'centre', label: 'Centre line', name: 'Down the centre line, A to X', len: 30, pts: [[0, 10], [30, 10]],
        text: 'A test begins with the entry at A. The rider comes straight at the judge at C, and in the Grand Prix the first movement ends with a halt and salute. Under FEI rules the rider has 45 seconds to enter after the bell.' },
      { id: 'circle', label: '20-metre circle', name: '20-metre circle at A', len: 2 * PI * 10, pts: arc([10, 10], 10, PI, 3 * PI),
        text: 'A 20-metre circle is as wide as the arena, so it touches both long sides. Circles this size are in Training Level tests.' },
      { id: 'volte', label: '10-metre volte', name: '10-metre volte at B', len: 2 * PI * 5, pts: arc([30, 15], 5, PI / 2, PI / 2 + 2 * PI),
        text: 'A volte is a small circle of 6, 8 or 10 metres. A 10-metre volte reaches from the track to the centre line, half the width of the arena.' },
      { id: 'serp', label: 'Three-loop serpentine', name: 'Three-loop serpentine, A to C', len: 3 * PI * 10,
        pts: arc([10, 10], 10, PI, 2 * PI).concat(arc([30, 10], 10, PI, 0).slice(1), arc([50, 10], 10, PI, 2 * PI).slice(1)),
        text: 'Three half circles joined end to end, each touching a long side. The horse changes direction twice on the way from A to C. It is ridden in trot at Training Level.' },
      { id: 'diag', label: 'Across the diagonal', name: 'The diagonal, H to F through X', len: 52, pts: [[54, 0], [6, 20]],
        text: 'The diagonal is the longest straight line in the arena, and it passes through X. Riders use it to change direction.' },
      { id: 'half', label: 'Half-pass', name: 'Half-pass, K to X', len: 26, pts: [[6, 0], [30, 10]], fixed: 0,
        text: 'In a half-pass the horse travels forward and sideways at the same time along a diagonal line, bent in the direction it is going. It keeps facing up the arena as it moves across.' }
    ];
    var JUDGES = [['C', 60, 10, 'end'], ['H', 60, 2.5, 'end'], ['M', 60, 17.5, 'end'], ['E', 30, 0, 'top'], ['B', 30, 20, 'bot']];
    var st = { fig: FIGS[0], t: 1, raf: 0, judges: false, quiz: null };
    var dom = {};

    function geo() {
      var W = Math.max(250, stage.clientWidth || 640), padL = 26, padR = 46, padT = 42, padB = 42, sc = (W - padL - padR) / LEN;
      return { W: W, H: Math.round(WID * sc + padT + padB), sc: sc, X: function (l) { return padL + l * sc; }, Y: function (w) { return padT + w * sc; } };
    }
    function labelPos(g, L) {
      var x = g.X(L[1]), y = g.Y(L[2]);
      if (L[3] === 'top') return [x, y - 15];
      if (L[3] === 'bot') return [x, y + 17];
      if (L[3] === 'mid') return [x, y];
      return [L[0] === 'A' ? x - 14 : x + 14, y];
    }
    function where(L) {
      if (L[3] === 'mid') return 'Centre line, ' + L[1] + ' metres from A';
      if (L[3] === 'end') return L[0] === 'A' ? 'The entrance' : 'The far end';
      return 'Long side at the ' + (L[3] === 'top' ? 'top' : 'bottom') + ' of the plan, ' + L[1] + ' metres from the A end';
    }
    // Point and heading at fraction f of the current figure, in metres.
    function along(f) {
      var p = st.fig.pts, cum = st.fig.cum, total = cum[cum.length - 1], d = f * total, i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      var a = p[i - 1], b = p[i], span = cum[i] - cum[i - 1] || 1, k = (d - cum[i - 1]) / span;
      return { l: a[0] + (b[0] - a[0]) * k, w: a[1] + (b[1] - a[1]) * k, ang: st.fig.fixed != null ? st.fig.fixed : Math.atan2(b[1] - a[1], b[0] - a[0]), seg: i, k: k };
    }
    FIGS.forEach(function (f) {
      var c = [0], i;
      for (i = 1; i < f.pts.length; i++) c.push(c[i - 1] + Math.sqrt(Math.pow(f.pts[i][0] - f.pts[i - 1][0], 2) + Math.pow(f.pts[i][1] - f.pts[i - 1][1], 2)));
      f.cum = c;
    });

    function place() {
      if (!dom.trail) return;
      var g = dom.g, pos = along(st.t), pts = st.fig.pts.slice(0, pos.seg).map(function (p) { return g.X(p[0]).toFixed(1) + ',' + g.Y(p[1]).toFixed(1); });
      pts.push(g.X(pos.l).toFixed(1) + ',' + g.Y(pos.w).toFixed(1));
      dom.trail.setAttribute('points', pts.join(' '));
      dom.rider.setAttribute('transform', 'translate(' + g.X(pos.l).toFixed(1) + ' ' + g.Y(pos.w).toFixed(1) + ') rotate(' + (pos.ang * 180 / PI).toFixed(1) + ')');
    }

    function draw() {
      var g = geo(), q = st.quiz, svg, i;
      stage.textContent = '';
      svg = s('svg', { viewBox: '0 0 ' + g.W + ' ' + g.H, width: g.W, height: g.H, 'class': 'eq-arena-svg' });
      if (q) { svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'Plan of a dressage arena with the letters hidden. A and C are shown.'); }
      else { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Plan of a dressage arena, 60 metres long and 20 metres wide, with its 17 letters. A is at the left end and C is at the right end. Figure shown: ' + st.fig.name + '.'); }
      var x0 = g.X(0), y0 = g.Y(0), aw = LEN * g.sc, ah = WID * g.sc;
      svg.appendChild(s('rect', { x: x0, y: y0, width: aw, height: ah, 'class': 'sand' }));
      svg.appendChild(s('line', { x1: x0, y1: g.Y(10), x2: x0 + aw, y2: g.Y(10), 'class': 'cl' }));
      svg.appendChild(s('rect', { x: x0, y: y0, width: aw, height: ah, 'class': 'fence-edge' }));
      svg.appendChild(s('rect', { x: x0 + 1.5, y: y0 + 1.5, width: aw - 3, height: ah - 3, 'class': 'fence' }));
      // entrance gap at A
      svg.appendChild(s('line', { x1: x0, y1: g.Y(8.6), x2: x0, y2: g.Y(11.4), stroke: '#F4ECDC', 'stroke-width': 5 }));
      if (!q) {
        svg.appendChild(s('polyline', { points: st.fig.pts.map(function (p) { return g.X(p[0]).toFixed(1) + ',' + g.Y(p[1]).toFixed(1); }).join(' '), 'class': 'preview' }));
        dom.trail = s('polyline', { points: '', 'class': 'trail' });
        svg.appendChild(dom.trail);
      } else dom.trail = null;
      if (st.judges && !q) JUDGES.forEach(function (J) {
        var x = J[3] === 'end' ? g.X(60) + 34 : g.X(J[1]), y = J[3] === 'top' ? g.Y(0) - 33 : J[3] === 'bot' ? g.Y(20) + 33 : g.Y(J[2]);
        svg.appendChild(s('rect', { x: x - 7, y: y - 7, width: 14, height: 14, rx: 3, 'class': 'hut' }));
        svg.appendChild(s('text', { x: x, y: y + 3.6, 'class': 'hut-t' }, J[0]));
      });
      LET.forEach(function (L, idx) {
        var p = labelPos(g, L), x = g.X(L[1]), y = g.Y(L[2]);
        if (L[3] === 'top' || L[3] === 'bot') svg.appendChild(s('line', { x1: x, y1: y + (L[3] === 'top' ? -4 : 4), x2: x, y2: y + (L[3] === 'top' ? 3 : -3), 'class': 'tick' }));
        if (L[3] === 'mid' && !q) svg.appendChild(s('circle', { cx: x, cy: y, r: 2, fill: '#7A6A45' }));
        var hidden = q && L[3] !== 'end' && !q.shown[L[0]];
        if (!q) {
          svg.appendChild(s('text', { x: p[0], y: p[1] + (L[3] === 'mid' ? -6 : 4.5), 'class': 'lt' + (L[3] === 'mid' ? ' mid' : '') }, L[0]));
          return;
        }
        if (L[3] === 'end') { svg.appendChild(s('text', { x: p[0], y: p[1] + 4.5, 'class': 'lt' }, L[0])); return; }
        var mk = s('g', { 'class': 'mk' + (q.shown[L[0]] ? ' ' + q.shown[L[0]] : ''), 'data-l': L[0] });
        mk.appendChild(s('circle', { cx: p[0], cy: p[1], r: 12 }));
        if (!hidden) mk.appendChild(s('text', { x: p[0], y: p[1] + 4.5, 'class': 'lt' }, L[0]));
        if (!q.answered && !q.done) {
          mk.setAttribute('role', 'button'); mk.setAttribute('tabindex', '0');
          mk.setAttribute('aria-label', hidden ? where(L) : L[0] + ', ' + where(L).toLowerCase());
          mk.addEventListener('click', function () { answer(L[0]); });
          mk.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); answer(L[0]); } });
        } else mk.setAttribute('aria-label', (hidden ? 'Hidden letter. ' : L[0] + '. ') + where(L));
        svg.appendChild(mk);
      });
      if (!q) {
        dom.rider = s('g', { 'class': 'rider' });
        dom.rider.appendChild(s('ellipse', { cx: 0, cy: 0, rx: 9, ry: 4.6 }));
        dom.rider.appendChild(s('circle', { cx: 10.5, cy: 0, r: 3.4 }));
        svg.appendChild(dom.rider);
      } else dom.rider = null;
      dom.g = g;
      stage.appendChild(svg);
      place();
    }

    function paint() {
      var f = st.fig;
      board.textContent = '';
      if (st.quiz) {
        board.appendChild(cell('Question', Math.min(st.quiz.i + 1, st.quiz.qs.length) + ' of ' + st.quiz.qs.length));
        board.appendChild(cell('Correct so far', String(st.quiz.score), true));
      } else {
        board.appendChild(cell('Figure', f.label));
        board.appendChild(cell('Distance', (Math.round(f.len * 10) / 10) + ' m'));
        board.appendChild(cell('In feet', Math.round(f.len * FT) + ' ft'));
        result.textContent = ''; result.className = 'eq-result';
        result.appendChild(el('strong', { text: f.name + '. ' }));
        result.appendChild(D.createTextNode(f.text));
        if (st.judges) result.appendChild(el('p', { style: 'margin:8px 0 0', text: 'The judges: on a five-judge panel the head judge sits at C, two more sit along the same short side toward H and M, and one sits on each long side at E and B. When seven judges are used, the other two sit at the opposite end.' }));
      }
      pressed(figBox, function (c) { return !st.quiz && c.getAttribute('data-id') === f.id; });
      judgeBtn.setAttribute('aria-pressed', st.judges ? 'true' : 'false');
      judgeBtn.textContent = st.judges ? 'Hide the judges' : 'Show the judges';
      judgeBtn.disabled = !!st.quiz; playBtn.disabled = !!st.quiz;
      quizBtn.textContent = st.quiz ? 'End the quiz' : 'Quiz me on the letters';
    }

    function stop() { if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0; playBtn.textContent = 'Ride it'; }
    function ride() {
      stop();
      if (reduceMotion) { st.t = 1; place(); return; }
      var dur = Math.max(2200, Math.min(6000, st.fig.len * 58)), t0 = 0;
      st.t = 0; place(); playBtn.textContent = 'Riding...';
      function step(now) {
        if (!t0) t0 = now;
        st.t = Math.min(1, (now - t0) / dur); place();
        if (st.t < 1) st.raf = requestAnimationFrame(step); else { st.raf = 0; playBtn.textContent = 'Ride it again'; }
      }
      st.raf = requestAnimationFrame(step);
    }

    /* Letter quiz: five hidden letters, tap where each belongs. */
    function ask() {
      var q = st.quiz, L = q.qs[q.i];
      result.textContent = ''; result.className = 'eq-result';
      result.appendChild(el('strong', { text: 'Question ' + (q.i + 1) + ' of ' + q.qs.length + '. ' }));
      result.appendChild(D.createTextNode('Tap the marker where ' + L + ' belongs.'));
      if (q.i === 0) result.appendChild(el('p', { style: 'margin:8px 0 0', text: 'A and C are shown to get you started. Clockwise from A, the main letters are A, K, E, H, C, M, B, F. V, S, R and P sit between them, and D, L, X, I, G run down the centre line from A to C.' }));
    }
    function startQuiz() {
      stop();
      var pool = LET.filter(function (L) { return L[3] !== 'end'; }).map(function (L) { return L[0]; }), i, j, tmp;
      for (i = pool.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp; }
      st.quiz = { qs: pool.slice(0, 5), i: 0, score: 0, shown: {}, answered: false, done: false };
      draw(); paint(); ask();
    }
    function endQuiz() { st.quiz = null; st.t = 1; draw(); paint(); }
    function answer(letter) {
      var q = st.quiz;
      if (!q || q.answered || q.done) return;
      var want = q.qs[q.i], ok = letter === want, last = q.i === q.qs.length - 1;
      q.answered = true;
      if (ok) { q.score++; q.shown[want] = 'right'; } else { q.shown[letter] = 'wrong'; q.shown[want] = 'target'; }
      if (last) q.done = true;
      draw(); paint();
      result.textContent = ''; result.className = 'eq-result ' + (ok ? 'ok' : 'bad');
      result.appendChild(el('strong', { text: ok ? 'Correct. ' : 'Not quite. ' }));
      result.appendChild(D.createTextNode(ok ? 'That is ' + want + '.' : 'You tapped ' + letter + '. ' + want + ' is the marker outlined in gold.'));
      var btn;
      if (last) {
        result.appendChild(el('p', { style: 'margin:8px 0 0', text: 'You placed ' + q.score + ' of ' + q.qs.length + '. ' + (q.score === q.qs.length ? 'You could read a test sheet.' : q.score >= 3 ? 'Close. The rhyme helps: All King Edward\'s Horses Can Make Big Fences.' : 'It takes riders a while too. The rhyme helps: All King Edward\'s Horses Can Make Big Fences.') }));
        btn = el('button', { type: 'button', 'class': 'eq-btn small', text: 'Play again' });
        btn.addEventListener('click', startQuiz);
      } else {
        btn = el('button', { type: 'button', 'class': 'eq-btn small', text: 'Next question' });
        btn.addEventListener('click', function () {
          var keep = q.shown, k;
          for (k in keep) if (keep[k] === 'wrong' || keep[k] === 'target') keep[k] = 'seen';
          q.i++; q.answered = false; draw(); paint(); ask();
          var first = $('.mk[role="button"]', stage);
          if (first && first.focus) try { first.focus({ preventScroll: true }); } catch (e) {}
        });
      }
      result.appendChild(el('p', { style: 'margin:10px 0 0' }, [btn]));
      try { btn.focus({ preventScroll: true }); } catch (e) {}
    }

    FIGS.forEach(function (f) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-id': f.id, 'aria-pressed': 'false', text: f.label });
      b.addEventListener('click', function () { stop(); st.quiz = null; st.fig = f; st.t = 1; draw(); paint(); ride(); });
      figBox.appendChild(b);
    });
    playBtn.addEventListener('click', ride);
    judgeBtn.addEventListener('click', function () { st.judges = !st.judges; draw(); paint(); });
    quizBtn.addEventListener('click', function () { if (st.quiz) endQuiz(); else startQuiz(); });
    onResize(stage, function () { draw(); });
    draw(); paint();
  });

  /* =====================================================================
     2. See the footfalls
     ===================================================================== */
  guard('gaits', function () {
    var root = $('#eq-gaits');
    if (!root) return;
    var stage = $('#eq-gaits-stage', root), beats = $('#eq-gaits-beats', root), list = $('#eq-gaits-list', root), result = $('#eq-gaits-result', root);
    var playBtn = $('#eq-gaits-play', root), stepBtn = $('#eq-gaits-step', root), soundIn = $('#eq-gaits-sound', root), speedIn = $('#eq-gaits-speed', root), speedOut = $('#eq-gaits-speed-out', root);
    var NAMES = { LH: 'Left hind', LF: 'Left fore', RH: 'Right hind', RF: 'Right fore' };
    // Each stride is a row of slots: the feet that land together, or null for a moment of suspension.
    // ms and travel only set how fast the diagram plays; they are not measurements.
    var G = [
      { id: 'walk', label: 'Walk', slots: [['LH'], ['LF'], ['RH'], ['RF']], ms: 300, travel: 34,
        text: 'Four beats, evenly spaced: left hind, left fore, right hind, right fore. The walk has no moment of suspension.' },
      { id: 'trot', label: 'Trot', slots: [['LH', 'RF'], null, ['RH', 'LF'], null], ms: 190, travel: 80,
        text: 'Two beats. The legs move in diagonal pairs: left hind with right fore, then right hind with left fore. Between the beats comes a moment of suspension, with no feet on the ground.' },
      { id: 'canter-r', label: 'Canter, right lead', slots: [['LH'], ['RH', 'LF'], ['RF'], null], ms: 170, travel: 130,
        text: 'Three beats and then a moment of suspension: left hind, then right hind and left fore together, then the right fore.' },
      { id: 'canter-l', label: 'Canter, left lead', slots: [['RH'], ['LH', 'RF'], ['LF'], null], ms: 170, travel: 130,
        text: 'The mirror image: right hind, then left hind and right fore together, then the left fore. A flying change swaps one pattern for the other in a single stride, during the moment of suspension.' },
      { id: 'passage', label: 'Passage', slots: [['LH', 'RF'], null, ['RH', 'LF'], null], ms: 330, travel: 26,
        text: 'The same diagonal pairs as the trot, but highly collected, elevated and cadenced.' },
      { id: 'piaffe', label: 'Piaffe', slots: [['LH', 'RF'], ['RH', 'LF']], ms: 330, travel: 0,
        text: 'Diagonal pairs again, with the horse giving the impression of staying in place. The Grand Prix asks for 12 to 15 steps.' }
    ];
    var st = { g: G[0], slot: -1, playing: false, raf: 0, last: 0, acc: 0, off: 0, strides: 0 };
    var dom = { hoof: {}, num: {}, ground: null }, audio = null;

    function click(n) {
      if (!soundIn.checked) return;
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        var o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime;
        o.type = 'triangle'; o.frequency.setValueAtTime(n > 1 ? 150 : 190, at); o.frequency.exponentialRampToValueAtTime(70, at + 0.09);
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(n > 1 ? 0.3 : 0.22, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
        o.connect(g); g.connect(audio.destination); o.start(at); o.stop(at + 0.14);
      } catch (e) {}
    }
    function order() { // hoof -> beat number within the stride
      var out = {}, n = 0;
      st.g.slots.forEach(function (sl) { if (sl) { n++; sl.forEach(function (h) { out[h] = n; }); } });
      return out;
    }
    function draw() {
      var W = Math.max(250, stage.clientWidth || 640), big = W >= 520, H = big ? 250 : 214, cx = W / 2, cy = big ? 118 : 100, dx = big ? 86 : Math.min(58, W * 0.2), dy = big ? 62 : 50, hr = big ? 18 : 15;
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'class': 'eq-gait-svg', role: 'img', 'aria-label': 'A horse seen from above, facing right, with its four hooves marked. The hooves light up in the order they land.' });
      var pos = { LF: [cx + dx, cy - dy], RF: [cx + dx, cy + dy], LH: [cx - dx, cy - dy], RH: [cx - dx, cy + dy] }, k;
      for (k in pos) svg.appendChild(s('line', { x1: pos[k][0], y1: pos[k][1], x2: pos[k][0] + (k.charAt(1) === 'F' ? -14 : 14), y2: cy + (k.charAt(0) === 'L' ? -(big ? 22 : 16) : (big ? 22 : 16)), 'class': 'leg' }));
      svg.appendChild(s('path', { d: 'M' + (cx - dx - 20) + ' ' + cy + ' q -16 -4 -26 6', fill: 'none', 'class': 'leg' }));
      svg.appendChild(s('ellipse', { cx: cx, cy: cy, rx: dx + 22, ry: big ? 30 : 23, 'class': 'body' }));
      svg.appendChild(s('ellipse', { cx: cx + dx + (big ? 40 : 34), cy: cy, rx: big ? 27 : 21, ry: big ? 13 : 10.5, 'class': 'body' }));
      svg.appendChild(s('text', { x: cx, y: cy + 4.5, 'class': 'hoof-l' }, 'Front is to the right'));
      var ord = order();
      dom.hoof = {}; dom.num = {};
      for (k in pos) {
        dom.hoof[k] = s('circle', { cx: pos[k][0], cy: pos[k][1], r: hr, 'class': 'hoof' });
        dom.num[k] = s('text', { x: pos[k][0], y: pos[k][1] + 4.6, 'class': 'hoof-n' }, String(ord[k]));
        svg.appendChild(dom.hoof[k]); svg.appendChild(dom.num[k]);
        svg.appendChild(s('text', { x: pos[k][0], y: pos[k][1] + (k.charAt(0) === 'L' ? -(hr + 7) : hr + 16), 'class': 'hoof-l' }, NAMES[k]));
      }
      dom.ground = s('line', { x1: 8, y1: H - 9, x2: W - 8, y2: H - 9, 'class': 'ground', 'stroke-dashoffset': st.off.toFixed(1) });
      svg.appendChild(dom.ground);
      stage.appendChild(svg);
      beats.textContent = '';
      var n = 0;
      st.g.slots.forEach(function (sl) {
        if (sl) n++;
        beats.appendChild(el('div', { 'class': 'eq-beat' + (sl ? '' : ' air') }, [sl ? 'Beat ' + n : 'Air', el('small', { text: sl ? sl.join(' + ') : 'suspension' })]));
      });
      light();
    }
    function light() {
      var sl = st.slot >= 0 ? st.g.slots[st.slot] : null, k;
      for (k in dom.hoof) {
        var on = !!(sl && sl.indexOf(k) > -1);
        dom.hoof[k].setAttribute('class', 'hoof' + (on ? ' on' : ''));
        dom.num[k].setAttribute('class', 'hoof-n' + (on ? ' on' : ''));
      }
      $$('.eq-beat', beats).forEach(function (b, i) { b.className = 'eq-beat' + (st.g.slots[i] ? '' : ' air') + (i === st.slot ? ' cur' : ''); });
    }
    function advance(sound) {
      var n = st.g.slots.length;
      st.slot = (st.slot + 1) % n;
      if (st.slot === 0) st.strides++;
      light();
      if (sound && st.g.slots[st.slot]) click(st.g.slots[st.slot].length);
    }
    function stop() { st.playing = false; if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0; playBtn.textContent = 'Play'; playBtn.setAttribute('aria-pressed', 'false'); }
    function frame(now) {
      if (!st.playing) return;
      var dt = Math.min(120, now - st.last), sp = +speedIn.value;
      st.last = now; st.acc += dt * sp; st.off += dt / 1000 * st.g.travel * sp;
      while (st.acc >= st.g.ms) { st.acc -= st.g.ms; advance(true); }
      if (dom.ground) dom.ground.setAttribute('stroke-dashoffset', st.off.toFixed(1));
      if (st.strides > 12) { stop(); return; }
      st.raf = requestAnimationFrame(frame);
    }
    function play() {
      if (st.playing) { stop(); return; }
      st.playing = true; st.strides = 0; st.acc = st.g.ms; st.last = performance.now();
      playBtn.textContent = 'Pause'; playBtn.setAttribute('aria-pressed', 'true');
      st.raf = requestAnimationFrame(frame);
    }
    function describe() {
      var n = 0; st.g.slots.forEach(function (sl) { if (sl) n++; });
      result.textContent = ''; result.className = 'eq-result';
      result.appendChild(el('strong', { text: st.g.label + ': ' + n + (n === 1 ? ' beat. ' : ' beats. ') }));
      result.appendChild(D.createTextNode(st.g.text));
      pressed(list, function (c) { return c.getAttribute('data-id') === st.g.id; });
    }
    G.forEach(function (g) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-id': g.id, 'aria-pressed': 'false', text: g.label });
      b.addEventListener('click', function () { var was = st.playing; stop(); st.g = g; st.slot = -1; draw(); describe(); if (was) play(); });
      list.appendChild(b);
    });
    playBtn.addEventListener('click', play);
    stepBtn.addEventListener('click', function () { stop(); advance(true); });
    function speedText() { speedOut.textContent = (+speedIn.value).toFixed(1) + 'x'; }
    speedIn.addEventListener('input', speedText);
    if (reduceMotion) playBtn.hidden = true;
    onResize(stage, draw);
    speedText(); draw(); describe();
  });

  /* =====================================================================
     3. Be the judge
     ===================================================================== */
  guard('judge', function () {
    var root = $('#eq-judge');
    if (!root) return;
    var host = $('#eq-judge-sheet', root), presets = $('#eq-judge-presets', root), board = $('#eq-judge-board', root), result = $('#eq-judge-result', root);
    var errIn = $('#eq-judge-errors', root), spreadIn = $('#eq-judge-spread', root), spreadOut = $('#eq-judge-spread-out', root);
    // A shortened sample: eight movements from the FEI Grand Prix test, with the coefficients that test gives them.
    var MOVES = [['Entry, halt and salute', 1], ['Extended trot', 1], ['Trot half-pass', 2], ['Passage', 1], ['Piaffe, 12 to 15 steps', 2], ['Nine changes every second stride', 1], ['Fifteen changes every stride', 2], ['Canter pirouette', 2]];
    var COEF = MOVES.map(function (m) { return m[1]; });
    var PRE = [
      ['All 7s', [7, 7, 7, 7, 7, 7, 7, 7]],
      ['A winning ride', [8, 8, 7.5, 8, 8.5, 7.5, 8, 7.5]],
      ['One costly mistake', [8, 8, 7.5, 8, 8.5, 7.5, 4, 7.5]],
      ['A tense day', [6.5, 6, 6.5, 6, 6, 6.5, 6, 6.5]]
    ];
    var OTHERS = [['E', -1.2], ['H', 0.7], ['M', 1.4], ['B', -0.4]]; // made-up offsets, in percentage points, scaled by the slider
    var cur = 1;
    function word(v) { return v.toFixed(1) + (v % 1 === 0 ? ' ' + WORDS[v] : ''); }
    var inputs = MOVES.map(function (m, i) { return sliderRow(host, 'eq-judge-m' + i, m[0], m[1], 0, 10, 0.5, PRE[cur][1][i], word); });
    function update() {
      var marks = inputs.map(function (n) { n._show(); return +n.value; }), sh = sheet(marks, COEF), errors = +errIn.value, spread = +spreadIn.value;
      var mine = Math.max(0, sh.pct - (errors === 1 ? ERROR_POINTS : 0));
      var judges = [['C', mine]].concat(OTHERS.map(function (o) { return [o[0], Math.max(0, Math.min(100, mine + o[1] * spread))]; }));
      var avg = panel(judges.map(function (j) { return j[1]; }));
      spreadOut.textContent = spread === 0 ? 'all agree' : 'up to ' + trim(1.4 * spread) + ' points';
      board.textContent = '';
      board.appendChild(cell('Your points', trim(sh.points) + ' of ' + sh.max));
      board.appendChild(cell('Judge at C', errors === 2 ? 'Eliminated' : pct3(mine)));
      board.appendChild(cell('Score on the board', errors === 2 ? 'Eliminated' : pct3(avg), true));
      result.textContent = '';
      if (errors === 2) {
        result.className = 'eq-result bad';
        result.appendChild(el('strong', { text: 'Eliminated. ' }));
        result.appendChild(D.createTextNode('Under FEI rules a second error of course ends the ride, whatever the marks were. In a U.S. national test it would cost 4 points, and the third error would mean elimination.'));
      } else {
        result.className = 'eq-result';
        result.appendChild(el('strong', { text: 'Your sheet: ' + pct3(sh.pct) + '. ' }));
        result.appendChild(D.createTextNode(trim(sh.points) + ' points out of a possible ' + sh.max + '. Movements that count twice move the total twice as far.' + (errors === 1 ? ' One error of course takes ' + ERROR_POINTS + ' percentage points off every judge, which leaves you at ' + pct3(mine) + '.' : '')));
        result.appendChild(el('p', { style: 'margin:8px 0 0', text: 'The panel: ' + judges.map(function (j) { return j[0] + ' ' + pct3(j[1]); }).join(', ') + '. The average of the five, ' + pct3(avg) + ', is the score on the board.' }));
      }
      pressed(presets, function (c) { return +c.getAttribute('data-i') === cur; });
    }
    PRE.forEach(function (p, i) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-i': String(i), 'aria-pressed': 'false', text: p[0] });
      b.addEventListener('click', function () { cur = i; inputs.forEach(function (n, k) { n.value = String(p[1][k]); }); errIn.value = '0'; update(); });
      presets.appendChild(b);
    });
    inputs.forEach(function (n) { n.addEventListener('input', function () { cur = -1; update(); }); });
    errIn.addEventListener('change', update);
    spreadIn.addEventListener('input', update);
    update();
  });

  /* =====================================================================
     4. Score a freestyle
     ===================================================================== */
  guard('kur', function () {
    var root = $('#eq-kur');
    if (!root) return;
    var host = $('#eq-kur-sheet', root), presets = $('#eq-kur-presets', root), board = $('#eq-kur-board', root), result = $('#eq-kur-result', root), bars = $('#eq-kur-bars', root);
    var techIn = $('#eq-kur-tech', root), techOut = $('#eq-kur-tech-out', root), timeIn = $('#eq-kur-time', root);
    // The five artistic marks on the FEI Grand Prix Freestyle sheet. Each has a coefficient of 4.
    var ART = ['Rhythm, energy and elasticity', 'Harmony between horse and rider', 'Choreography and use of the arena', 'Degree of difficulty', 'Music and its interpretation'];
    var PRE = [
      ['Clean and careful', 73, [7.2, 7.4, 7, 6.8, 7.3]],
      ['Crowd favourite', 75, [8.4, 8.5, 8.6, 8, 9]],
      ['High risk, small mistakes', 70.5, [7.6, 7.2, 8.2, 9, 8]]
    ];
    var cur = 1;
    var inputs = ART.map(function (name, i) { return sliderRow(host, 'eq-kur-a' + i, name, 4, 5, 10, 0.1, PRE[cur][2][i], function (v) { return v.toFixed(1); }); });
    techIn.value = String(PRE[cur][1]);
    function bar(cls, name, v) {
      return el('div', { 'class': 'eq-bar ' + cls }, [el('span', { text: name }), el('div', { 'class': 'eq-track' }, [el('div', { 'class': 'eq-fill', style: 'width:' + Math.max(0, Math.min(100, v)).toFixed(2) + '%' })]), el('b', { text: v.toFixed(1) + '%' })]);
    }
    function update() {
      var tech = +techIn.value, art = inputs.map(function (n) { n._show(); return +n.value; }), late = timeIn.checked, r = freestyle(tech, art, late);
      techOut.textContent = tech.toFixed(1) + '%';
      bars.textContent = '';
      bars.setAttribute('role', 'img');
      bars.setAttribute('aria-label', 'Bar chart from 0 to 100 percent. Technical ' + r.technical.toFixed(1) + ' percent, artistic ' + r.artistic.toFixed(1) + ' percent, final score ' + r.final.toFixed(1) + ' percent.');
      bars.appendChild(bar('tech', 'Technical', r.technical));
      bars.appendChild(bar('art', 'Artistic', r.artistic));
      bars.appendChild(bar('final', 'Final', r.final));
      board.textContent = '';
      board.appendChild(cell('Technical', pct3(r.technical)));
      board.appendChild(cell('Artistic', pct3(r.artistic)));
      board.appendChild(cell('Final score', pct3(r.final), true));
      var gap = r.artistic - r.technical;
      result.textContent = ''; result.className = 'eq-result';
      result.appendChild(el('strong', { text: 'Final score: ' + pct3(r.final) + '. ' }));
      result.appendChild(D.createTextNode('That is the average of ' + pct3(r.technical) + ' technical and ' + pct3(r.artistic) + ' artistic. ' +
        (Math.abs(gap) < 0.05 ? 'The two halves match.' : gap > 0 ? 'The artistic half lifted the result ' + (gap / 2).toFixed(3) + ' points above the technical score.' : 'The artistic half pulled the result ' + (-gap / 2).toFixed(3) + ' points below the technical score.') +
        (late ? ' Finishing outside the time window took ' + TIME_FAULT + ' off the artistic score.' : '')));
      result.appendChild(el('p', { style: 'margin:8px 0 0', text: 'Each artistic mark counts four times, so the five of them are worth as much as the whole technical sheet. If two riders tie, the higher artistic score wins.' }));
      pressed(presets, function (c) { return +c.getAttribute('data-i') === cur; });
    }
    PRE.forEach(function (p, i) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-i': String(i), 'aria-pressed': 'false', text: p[0] });
      b.addEventListener('click', function () { cur = i; techIn.value = String(p[1]); inputs.forEach(function (n, k) { n.value = String(p[2][k]); }); timeIn.checked = false; update(); });
      presets.appendChild(b);
    });
    inputs.concat([techIn]).forEach(function (n) { n.addEventListener('input', function () { cur = -1; update(); }); });
    timeIn.addEventListener('change', update);
    update();
  });

  /* =====================================================================
     5. Climb the levels
     ===================================================================== */
  guard('levels', function () {
    var root = $('#eq-levels');
    if (!root) return;
    var stage = $('#eq-levels-stage', root), result = $('#eq-levels-result', root), prev = $('#eq-levels-prev', root), next = $('#eq-levels-next', root);
    // What each level adds, from YourDressage (U.S. Dressage Federation). true marks the international (FEI) levels.
    var LV = [
      ['Introductory', false, 'Simple walk-trot and walk-trot-canter tests, with large circles and changes of gait.'],
      ['Training Level', false, 'Walk, trot and canter, 20-metre circles, stretching circles and a three-loop serpentine in trot.'],
      ['First Level', false, 'Lengthened strides in trot and canter, 10-metre circles and counter-canter.'],
      ['Second Level', false, 'Collected gaits, rein-back, simple changes, shoulder-in, travers and a half turn on the haunches.'],
      ['Third Level', false, 'Extended gaits, single flying changes and half-pass in trot and canter.'],
      ['Fourth Level', false, 'Half-pirouettes in walk, working pirouettes in canter and tempi changes.'],
      ['Prix St. Georges', true, '8-metre voltes, canter half-pass zigzags, canter half-pirouettes and changes every fourth and third stride.'],
      ['Intermediate I', true, 'Changes every second stride.'],
      ['Intermediate II', true, 'Passage, piaffe and changes every stride.'],
      ['Grand Prix', true, 'Steeper half-passes, piaffe on the spot and more changes every second stride and every stride.']
    ];
    var cur = 9, steps = [];
    function draw() {
      var W = Math.max(250, stage.clientWidth || 640), n = LV.length, pad = 4, w = (W - pad * 2) / n, base = 34, rise = Math.min(15, (W < 420 ? 11 : 15)), H = base + rise * (n - 1) + 22;
      stage.textContent = ''; steps = [];
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, 'class': 'eq-stairs', role: 'group', 'aria-label': 'Ten dressage levels drawn as a staircase, from Introductory at the bottom left to Grand Prix at the top right.' });
      LV.forEach(function (L, i) {
        var h = base + rise * i, x = pad + i * w, y = H - 8 - h;
        var g = s('g', { 'class': 'st' + (L[1] ? ' fei' : ''), role: 'button', tabindex: '0', 'aria-label': 'Step ' + (i + 1) + ': ' + L[0] });
        g.appendChild(s('rect', { x: x, y: y, width: w, height: h, rx: 3 }));
        g.appendChild(s('text', { x: x + w / 2, y: y + 19 }, String(i + 1)));
        g.addEventListener('click', function () { cur = i; paint(); });
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cur = i; paint(); } });
        svg.appendChild(g); steps.push(g);
      });
      stage.appendChild(svg);
      paint();
    }
    function paint() {
      var L = LV[cur];
      steps.forEach(function (g, i) {
        g.setAttribute('class', 'st' + (LV[i][1] ? ' fei' : '') + (i === cur ? ' sel' : ''));
        g.setAttribute('aria-pressed', i === cur ? 'true' : 'false');
      });
      result.textContent = ''; result.className = 'eq-result';
      result.appendChild(el('strong', { text: 'Step ' + (cur + 1) + ' of ' + LV.length + ': ' + L[0] + '. ' }));
      result.appendChild(D.createTextNode((L[1] ? 'An international (FEI) level. ' : 'A U.S. national level. ') + 'What it adds: ' + L[2]));
      prev.disabled = cur === 0; next.disabled = cur === LV.length - 1;
    }
    prev.addEventListener('click', function () { if (cur > 0) { cur--; paint(); } });
    next.addEventListener('click', function () { if (cur < LV.length - 1) { cur++; paint(); } });
    onResize(stage, draw);
    draw();
  });
})();
