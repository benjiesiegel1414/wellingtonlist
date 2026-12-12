/* Show jumping explainer tools: sample course, round scorer, jump size, stride counter.
   Rule values (4 faults, 1 time fault per second started, time limit = 2 x time allowed,
   size limits) come from the FEI Jumping Rules cited in the article. */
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
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function ftin(m) {
    var inches = Math.round(m / 0.0254), ft = Math.floor(inches / 12), inch = inches % 12;
    return ft + ' ft' + (inch ? ' ' + inch + ' in' : '');
  }
  var reduceMotion = false;
  try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  function onResize(host, fn) {
    var last = host.clientWidth, timer;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (host.clientWidth !== last) { last = host.clientWidth; fn(); } }, 160);
    });
  }
  function guard(name, fn) { try { fn(); } catch (e) { if (window.console) console.error('eq-jumping: ' + name, e); } }

  /* FEI Table A, as cited in the article. */
  var RULES = { rail: 4, refusal: 4, water: 4, maxRefusals: 1, timeLimitFactor: 2 };
  function timeAllowed(lengthM, speed) { return Math.ceil(lengthM / speed * 60 - 1e-9); }
  function timeFaults(time, allowed) { return time > allowed ? Math.ceil(time - allowed - 1e-9) : 0; }
  window.eqJumping = { timeAllowed: timeAllowed, timeFaults: timeFaults };

  /* =====================================================================
     1. Sample course
     ===================================================================== */
  guard('course', function () {
    var root = $('#eq-course');
    if (!root) return;
    var stage = $('#eq-course-stage', root), board = $('#eq-course-board', root), result = $('#eq-course-result', root);
    var chipsBox = $('#eq-course-rounds', root), speedSel = $('#eq-course-speed', root), paceIn = $('#eq-course-pace', root), paceOut = $('#eq-course-pace-out', root);
    var rideBtn = $('#eq-course-ride', root), resetBtn = $('#eq-course-reset', root), joBtn = $('#eq-course-jo', root), modeLabel = $('#eq-course-mode', root);

    var LENGTH = 450;            // metres, first round (sample)
    var PLAY = 5;                // animation runs at 5x real time
    // Waypoints in a 720 x 470 arena. f = fence label, t = type, side = which side the number sits on.
    var ROUND = [
      { x: 92, y: 402, start: 1 },
      { x: 215, y: 402, f: '1', t: 'vertical', side: -1 },
      { x: 400, y: 406, f: '2', t: 'oxer', side: -1 },
      { x: 560, y: 396 }, { x: 640, y: 342 }, { x: 656, y: 262 },
      { x: 640, y: 186, f: '3', t: 'vertical', side: 1 },
      { x: 610, y: 116 }, { x: 540, y: 78 },
      { x: 450, y: 72, f: '4A', t: 'vertical', side: 1 },
      { x: 395, y: 72, f: '4B', t: 'oxer', side: 1 },
      { x: 240, y: 76, f: '5', t: 'triple', side: 1 },
      { x: 130, y: 92 }, { x: 76, y: 150 }, { x: 72, y: 230 },
      { x: 100, y: 292, f: '6', t: 'vertical', side: 1 },
      { x: 165, y: 336 },
      { x: 275, y: 318, f: '7', t: 'water', side: 1 },
      { x: 420, y: 276, f: '8', t: 'liverpool', side: 1 },
      { x: 525, y: 240 }, { x: 572, y: 200 }, { x: 545, y: 168 },
      { x: 465, y: 160, f: '9A', t: 'vertical', side: 1 },
      { x: 410, y: 160, f: '9B', t: 'vertical', side: 1 },
      { x: 355, y: 160, f: '9C', t: 'oxer', side: 1 },
      { x: 222, y: 192, f: '10', t: 'oxer', side: 1 },
      { x: 142, y: 210, finish: 1 }
    ];
    var JUMPOFF = [
      { x: 92, y: 402, start: 1 },
      { x: 215, y: 402, f: '1' }, { x: 400, y: 406, f: '2' },
      { x: 535, y: 388 }, { x: 606, y: 322 }, { x: 634, y: 252 },
      { x: 640, y: 186, f: '3' },
      { x: 612, y: 118 }, { x: 540, y: 78 },
      { x: 450, y: 72, f: '4A' }, { x: 395, y: 72, f: '4B' },
      { x: 322, y: 92 }, { x: 292, y: 150 }, { x: 300, y: 228 }, { x: 345, y: 282 },
      { x: 420, y: 276, f: '8' },
      { x: 480, y: 262 }, { x: 494, y: 234 }, { x: 455, y: 216 }, { x: 335, y: 206 },
      { x: 222, y: 192, f: '10' },
      { x: 142, y: 210, finish: 1 }
    ];
    var TYPE_NAME = { vertical: 'vertical', oxer: 'oxer', triple: 'triple bar', water: 'open water', liverpool: 'liverpool' };
    var FENCES = {}; ROUND.forEach(function (p) { if (p.f) FENCES[p.f] = p; });

    var ROUND_PRESETS = [
      { id: 'clear', label: 'Clear round', rails: [], refusals: [], pace: 10 },
      { id: 'rail', label: 'One rail down', rails: ['4B'], refusals: [], pace: 10 },
      { id: 'slow', label: 'A rail and too slow', rails: ['9C'], refusals: [], pace: -12 },
      { id: 'splash', label: 'Foot in the water', rails: ['7'], refusals: [], pace: 10 },
      { id: 'refusal', label: 'One refusal', rails: [], refusals: ['8'], pace: 10 },
      { id: 'out', label: 'Two refusals', rails: [], refusals: ['6', '8'], pace: 10 }
    ];
    var JO_PRESETS = [
      { id: 'safe', label: 'Safe and clear', rails: [], refusals: [], pace: 385 },
      { id: 'fast', label: 'Fast and clear', rails: [], refusals: [], pace: 430 },
      { id: 'risk', label: 'Flat out, last rail down', rails: ['10'], refusals: [], pace: 455 }
    ];
    // Sample jump-off results to rank against. Fictional, for illustration only.
    var RIVALS = [
      { name: 'Sample rider A', faults: 0, time: 46.20 },
      { name: 'Sample rider B', faults: 4, time: 41.37 },
      { name: 'Sample rider C', faults: 0, time: 49.80 },
      { name: 'Sample rider D', faults: 8, time: 43.90 }
    ];

    var st = { mode: 'round', rails: {}, refusals: [], preset: 'clear', running: false, raf: 0, portrait: false, done: null };
    var geo = null; // built by draw()

    function P(p) { return st.portrait ? { x: p.y, y: p.x } : { x: p.x, y: p.y }; }
    function catmull(pts) {
      var d = 'M' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
      for (var i = 0; i < pts.length - 1; i++) {
        var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        var c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6, c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
        d += ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ' ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
      }
      return d;
    }
    // Distance along the path (px) of the point nearest to each waypoint, searched in order.
    function locate(path, pts) {
      var L = path.getTotalLength(), out = [], from = 0;
      pts.forEach(function (p, idx) {
        if (idx === 0) { out.push(0); return; }
        if (idx === pts.length - 1) { out.push(L); return; }
        var best = from, bd = 1e9;
        for (var l = from; l <= Math.min(L, from + 420); l += 2) {
          var q = path.getPointAtLength(l), dd = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y);
          if (dd < bd) { bd = dd; best = l; }
        }
        out.push(best); from = best;
      });
      return out;
    }
    function angleAt(path, l) {
      var a = path.getPointAtLength(Math.max(0, l - 3)), b = path.getPointAtLength(Math.min(path.getTotalLength(), l + 3));
      return Math.atan2(b.y - a.y, b.x - a.x);
    }

    function fenceGroup(f, pt, ang) {
      var deg = ang * 180 / Math.PI;
      var g = s('g', { 'class': 'fence', transform: 'translate(' + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1) + ') rotate(' + deg.toFixed(1) + ')' });
      var W = 18;
      function rail(x, cls) { return s('line', { x1: x, y1: -W, x2: x, y2: W, 'class': 'rail ' + (cls || ''), 'stroke-width': 5, 'stroke-linecap': 'round' }); }
      function posts(x) { g.appendChild(s('rect', { x: x - 3.5, y: -W - 7, width: 7, height: 7, 'class': 'post' })); g.appendChild(s('rect', { x: x - 3.5, y: W, width: 7, height: 7, 'class': 'post' })); }
      if (f.t === 'water') {
        g.appendChild(s('rect', { x: -4, y: -W - 3, width: 46, height: 2 * W + 6, rx: 3, 'class': 'water' }));
        g.appendChild(s('line', { x1: -7, y1: -W - 3, x2: -7, y2: W + 3, 'class': 'brush', 'stroke-width': 6, 'stroke-linecap': 'round' }));
        g.appendChild(s('line', { x1: 43, y1: -W - 3, x2: 43, y2: W + 3, 'class': 'lath', 'stroke-width': 3 }));
      } else if (f.t === 'liverpool') {
        g.appendChild(s('rect', { x: -12, y: -W + 1, width: 24, height: 2 * W - 2, rx: 3, 'class': 'water' }));
        posts(-6); posts(6); g.appendChild(rail(-6)); g.appendChild(rail(6, 'back'));
      } else if (f.t === 'oxer') {
        posts(-6); posts(6); g.appendChild(rail(-6)); g.appendChild(rail(6, 'back'));
      } else if (f.t === 'triple') {
        posts(-10); posts(0); posts(10); g.appendChild(rail(-10)); g.appendChild(rail(0)); g.appendChild(rail(10, 'back'));
      } else {
        posts(0); g.appendChild(rail(0, 'back'));
      }
      return g;
    }

    function draw() {
      cancel();
      st.portrait = (stage.clientWidth || 700) < 520;
      var VW = st.portrait ? 470 : 720, VH = st.portrait ? 720 : 470;
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + VW + ' ' + VH, 'class': 'eq-course-svg' + (st.portrait ? ' portrait' : ''), role: 'group', 'aria-label': 'Plan of a sample show jumping course with ten numbered obstacles. Use the fence buttons to knock rails down.' });
      svg.appendChild(s('rect', { x: 6, y: 6, width: VW - 12, height: VH - 12, rx: 16, 'class': 'arena' }));
      var pts = (st.mode === 'round' ? ROUND : JUMPOFF).map(function (p) { var q = P(p); q.src = p; return q; });
      var d = catmull(pts);
      var track = s('path', { d: d, 'class': 'track' });
      var done = s('path', { d: d, 'class': 'track-done' });
      svg.appendChild(track); svg.appendChild(done);
      stage.appendChild(svg);
      var L = track.getTotalLength(), at = locate(track, pts);
      done.setAttribute('stroke-dasharray', '0 ' + (L + 10));
      var lengthM = st.mode === 'round' ? LENGTH : Math.round(LENGTH * L / geoRoundLen(svg) / 5) * 5;
      var pxPerM = L / lengthM;

      // Fences that are not part of the jump-off stay on the plan, greyed out.
      var inCourse = {}; pts.forEach(function (p) { if (p.src.f) inCourse[p.src.f] = 1; });
      var fenceEls = {}, list = [];
      // Orientation of every fence comes from the first-round track so it never flips between rounds.
      var refPath = track, refAt = at, refPts = pts;
      if (st.mode !== 'round') {
        refPts = ROUND.map(function (p) { var q = P(p); q.src = p; return q; });
        refPath = s('path', { d: catmull(refPts) }); svg.appendChild(refPath); refPath.setAttribute('visibility', 'hidden');
        refAt = locate(refPath, refPts);
      }
      refPts.forEach(function (p, i) {
        var f = p.src; if (!f.f) return;
        var ang = angleAt(refPath, refAt[i]);
        var g = fenceGroup(f, p, ang);
        if (!inCourse[f.f]) g.setAttribute('class', 'fence idle');
        svg.appendChild(g);
        // number badge, offset to one side of the track
        var nx = -Math.sin(ang) * (st.portrait ? -1 : 1), ny = Math.cos(ang) * (st.portrait ? -1 : 1), off = 36 * (f.side || 1);
        var bx = p.x + nx * off, by = p.y + ny * off;
        var badge = s('g', { 'class': 'badge' + (inCourse[f.f] ? '' : ' idle') });
        badge.appendChild(s('circle', { cx: bx, cy: by, r: (st.portrait ? 14.5 : 12) + (f.f.length > 1 ? 1.5 : 0) }));
        badge.appendChild(s('text', { x: bx, y: by + (st.portrait ? 5.5 : 4.8), 'text-anchor': 'middle' }, f.f));
        svg.appendChild(badge);
        fenceEls[f.f] = { g: g, badge: badge, pt: p };
      });
      pts.forEach(function (p, i) { if (p.src.f) list.push({ id: p.src.f, at: at[i], type: FENCES[p.src.f].t }); });

      // start and finish gates
      [[0, 'Start'], [pts.length - 1, 'Finish']].forEach(function (g) {
        var p = pts[g[0]], ang = angleAt(track, at[g[0]]), nx = -Math.sin(ang), ny = Math.cos(ang);
        svg.appendChild(s('line', { x1: p.x + nx * 22, y1: p.y + ny * 22, x2: p.x - nx * 22, y2: p.y - ny * 22, 'class': 'gate' }));
        var lx = p.x + (g[0] === 0 ? -Math.cos(ang) : Math.cos(ang)) * 6, ly = p.y + (st.portrait ? (g[0] === 0 ? -30 : 34) : 38);
        svg.appendChild(s('text', { x: lx, y: ly, 'text-anchor': 'middle', 'class': 'gate-label' }, g[1]));
      });

      // tap targets (on top of everything except the horse)
      list.forEach(function (f) {
        var fe = fenceEls[f.id];
        var hit = s('circle', { cx: fe.pt.x, cy: fe.pt.y, r: 25, 'class': 'hit', tabindex: '0', role: 'button' });
        hit.addEventListener('click', function () { toggleRail(f.id); });
        hit.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleRail(f.id); } });
        svg.appendChild(hit); fe.hit = hit;
      });

      var horse = s('g', { 'class': 'horse' });
      horse.appendChild(s('circle', { r: 12 }));
      horse.appendChild(s('path', { d: 'M-3.5 -5.5 L6.5 0 L-3.5 5.5 Z' }));
      svg.appendChild(horse);

      geo = { svg: svg, track: track, done: done, L: L, pxPerM: pxPerM, lengthM: lengthM, fences: list, els: fenceEls, horse: horse };
      placeHorse(0);
      paint();
    }
    var roundLenCache = {};
    function geoRoundLen(svg) {
      var key = st.portrait ? 'p' : 'l';
      if (!roundLenCache[key]) {
        var tmp = s('path', { d: catmull(ROUND.map(P)) }); svg.appendChild(tmp);
        roundLenCache[key] = tmp.getTotalLength(); svg.removeChild(tmp);
      }
      return roundLenCache[key];
    }
    function placeHorse(px) {
      var p = geo.track.getPointAtLength(px), a = angleAt(geo.track, px) * 180 / Math.PI;
      geo.horse.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ') rotate(' + a.toFixed(1) + ')');
      geo.done.setAttribute('stroke-dasharray', px.toFixed(1) + ' ' + (geo.L + 10));
    }
    function speed() { return +speedSel.value; }
    function allowed() { return timeAllowed(geo.lengthM, speed()); }
    function fenceLabel(id) {
      var f = FENCES[id], down = !!st.rails[id];
      if (f.t === 'water') return 'Fence ' + id + ', open water: ' + (down ? 'a foot lands in the water' : 'cleared') + '. Activate to change.';
      return 'Fence ' + id + ', ' + TYPE_NAME[f.t] + ': ' + (down ? 'rail down' : 'rail up') + '. Activate to change.';
    }
    function paint() {
      geo.fences.forEach(function (f) {
        var fe = geo.els[f.id], down = !!st.rails[f.id], refuse = st.refusals.indexOf(f.id) >= 0;
        fe.g.setAttribute('class', 'fence' + (down ? ' down' : '') + (refuse ? ' refuse' : ''));
        fe.badge.setAttribute('class', 'badge' + (down ? ' down' : '') + (refuse ? ' refuse' : ''));
        fe.hit.setAttribute('aria-pressed', down ? 'true' : 'false');
        fe.hit.setAttribute('aria-label', fenceLabel(f.id));
      });
      paceOut.textContent = paceIn.value + ' m/min';
      $$('.eq-chip', chipsBox).forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-id') === st.preset ? 'true' : 'false'); });
      if (!st.running && !st.done) showBoard(0, 0, 0, null);
    }
    function toggleRail(id) {
      if (st.running) return;
      if (st.rails[id]) delete st.rails[id]; else st.rails[id] = 1;
      st.preset = ''; st.done = null; result.textContent = ''; result.className = 'eq-result';
      joBtn.hidden = true; placeHorse(0); paint();
    }
    function cell(k, v, hot) { return el('div', { 'class': 'eq-cell' + (hot ? ' hot' : '') }, [el('span', { 'class': 'eq-k', text: k }), el('span', { 'class': 'eq-v', text: v })]); }
    function showBoard(time, jf, tf, status) {
      board.textContent = '';
      board.appendChild(cell('Time', time.toFixed(2) + ' s', time > allowed()));
      board.appendChild(cell('Time allowed', allowed() + ' s'));
      board.appendChild(cell('Jumping faults', status ? '\u2013' : String(jf), !status && jf > 0));
      board.appendChild(cell('Time faults', status ? '\u2013' : String(tf), !status && tf > 0));
      board.appendChild(cell(status ? 'Result' : 'Total', status || String(jf + tf), !!status || jf + tf > 0));
    }

    /* Build the ride as a list of segments, then play it back. */
    function plan() {
      var v = +paceIn.value / 60, segs = [], pos = 0, refusals = 0, eliminated = null;
      var events = [];
      geo.fences.forEach(function (f) {
        var fm = f.at / geo.pxPerM;
        if (eliminated) return;
        var nRef = st.refusals.filter(function (r) { return r === f.id; }).length;
        for (var i = 0; i < nRef; i++) {
          var stop = Math.max(pos, fm - 3);
          segs.push({ from: pos, to: stop }); pos = stop;
          refusals++;
          events.push({ seg: segs.length - 1, end: true, kind: 'refusal', id: f.id, n: refusals });
          if (refusals > RULES.maxRefusals) { eliminated = { why: 'refusal', id: f.id }; return; }
          segs.push({ halt: 1.5 });
          var back = Math.max(0, stop - 18);
          segs.push({ from: stop, to: back }); segs.push({ from: back, to: stop }); pos = stop;
        }
        segs.push({ from: pos, to: fm }); pos = fm;
        events.push({ seg: segs.length - 1, end: true, kind: st.rails[f.id] ? (f.type === 'water' ? 'splash' : 'rail') : 'clear', id: f.id });
      });
      if (!eliminated) segs.push({ from: pos, to: geo.lengthM });
      var t = 0;
      segs.forEach(function (g) { g.t0 = t; g.dur = g.halt ? g.halt : Math.abs(g.to - g.from) / v; t += g.dur; g.t1 = t; });
      return { segs: segs, events: events, total: t, eliminated: eliminated };
    }
    function cancel() { if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0; st.running = false; }
    function setBusy(b) {
      st.running = b; rideBtn.disabled = b; speedSel.disabled = b; paceIn.disabled = b;
      $$('.eq-chip', chipsBox).forEach(function (c) { c.disabled = b; });
      rideBtn.textContent = b ? 'Riding…' : (st.mode === 'round' ? 'Ride the round' : 'Ride the jump-off');
    }
    function ride() {
      if (st.running) return;
      result.textContent = ''; result.className = 'eq-result'; joBtn.hidden = true; st.done = null;
      geo.fences.forEach(function (f) { geo.els[f.id].g.classList.remove('hitnow'); });
      var p = plan(), jf = 0, fired = {}, log = [];
      setBusy(true);
      function fire(ev) {
        var fe = geo.els[ev.id];
        if (ev.kind === 'rail') { jf += RULES.rail; fe.g.classList.add('hitnow'); log.push('Fence ' + ev.id + ': rail down, ' + RULES.rail + ' faults.'); }
        else if (ev.kind === 'splash') { jf += RULES.water; fe.g.classList.add('hitnow'); log.push('Fence ' + ev.id + ': a foot in the water, ' + RULES.water + ' faults.'); }
        else if (ev.kind === 'refusal') {
          fe.g.classList.add('hitnow');
          if (ev.n <= RULES.maxRefusals) { jf += RULES.refusal; log.push('Fence ' + ev.id + ': first refusal, ' + RULES.refusal + ' faults. The clock keeps running while the rider circles back.'); }
          else log.push('Fence ' + ev.id + ': second refusal. Under FEI rules the round is over.');
        }
      }
      function frame(simT) {
        var seg = p.segs[p.segs.length - 1], i;
        for (i = 0; i < p.segs.length; i++) { if (simT < p.segs[i].t1) { seg = p.segs[i]; break; } }
        var idx = p.segs.indexOf(seg), pos;
        if (seg.halt) pos = p.segs[idx - 1].to;
        else pos = seg.from + (seg.to - seg.from) * Math.min(1, (simT - seg.t0) / (seg.dur || 1));
        p.events.forEach(function (ev, k) { if (!fired[k] && (ev.seg < idx || (ev.seg === idx && simT >= p.segs[ev.seg].t1) || simT >= p.total)) { fired[k] = 1; fire(ev); } });
        placeHorse(Math.max(0, Math.min(geo.L, pos * geo.pxPerM)));
        var shown = Math.min(simT, p.total);
        showBoard(shown, jf, timeFaults(shown, allowed()), null);
      }
      function finish() {
        frame(p.total + 0.001);
        var T = Math.round(p.total * 100) / 100, TA = allowed(), tf = timeFaults(T, TA), total = jf + tf, status = null;
        if (p.eliminated) status = 'Eliminated';
        else if (T > TA * RULES.timeLimitFactor) { status = 'Eliminated'; log.push('The round took more than twice the time allowed (the time limit), which means elimination.'); }
        showBoard(T, jf, status ? 0 : tf, status);
        setBusy(false);
        st.done = { time: T, jf: jf, tf: tf, total: total, status: status };
        report(T, TA, jf, tf, status, log);
      }
      if (reduceMotion) { finish(); return; }
      var t0 = null;
      function step(now) {
        if (t0 === null) t0 = now;
        var simT = (now - t0) / 1000 * PLAY;
        if (simT >= p.total) { finish(); return; }
        frame(simT);
        st.raf = requestAnimationFrame(step);
      }
      st.raf = requestAnimationFrame(step);
    }
    function report(T, TA, jf, tf, status, log) {
      result.textContent = '';
      var head = el('strong'), ul = el('ul');
      log.forEach(function (l) { ul.appendChild(el('li', { text: l })); });
      if (status) {
        head.textContent = 'Eliminated.';
        result.className = 'eq-result bad';
        result.appendChild(head);
        result.appendChild(D.createTextNode(' An eliminated rider gets no score and cannot be placed.'));
        result.appendChild(ul);
        return;
      }
      if (tf) ul.appendChild(el('li', { text: 'Time: ' + T.toFixed(2) + ' seconds against ' + TA + ' allowed. That is ' + (T - TA).toFixed(2) + ' over, and every second started costs a fault: ' + plural(tf, 'time fault') + '.' }));
      else ul.appendChild(el('li', { text: 'Time: ' + T.toFixed(2) + ' seconds, inside the ' + TA + ' allowed. No time faults.' }));
      if (st.mode === 'round') {
        if (jf + tf === 0) {
          head.textContent = 'Clear round!';
          result.className = 'eq-result ok';
          result.appendChild(head);
          result.appendChild(D.createTextNode(' No faults and inside the time. Riders who go clear come back for the jump-off.'));
          joBtn.hidden = false;
        } else {
          head.textContent = plural(jf + tf, 'fault') + '.';
          result.className = 'eq-result';
          result.appendChild(head);
          result.appendChild(D.createTextNode(' ' + (jf ? jf + ' jumping' : '') + (jf && tf ? ' plus ' : '') + (tf ? tf + ' time' : '') + '. If other riders go clear, this round will not make the jump-off.'));
        }
        result.appendChild(ul);
        return;
      }
      // Jump-off: rank against the sample riders. Fewest faults first, then fastest time.
      var rows = RIVALS.map(function (r) { return { name: r.name, faults: r.faults, time: r.time }; });
      rows.push({ name: 'You', faults: jf + tf, time: T, me: true });
      rows.sort(function (a, b) { return a.faults - b.faults || a.time - b.time; });
      var place = rows.map(function (r) { return r.me; }).indexOf(true) + 1;
      head.textContent = place === 1 ? 'You win the class!' : 'You finish ' + ['', '1st', '2nd', '3rd', '4th', '5th'][place] + '.';
      result.className = 'eq-result ' + (place === 1 ? 'ok' : '');
      result.appendChild(head);
      result.appendChild(D.createTextNode(' In a jump-off the fewest faults win, and the clock only separates riders on the same score.'));
      result.appendChild(ul);
      var table = el('table', { 'class': 'eq-t' }, [el('thead', null, [el('tr', null, [el('th', { text: 'Place' }), el('th', { text: 'Rider' }), el('th', { 'class': 'num', text: 'Faults' }), el('th', { 'class': 'num', text: 'Time' })])])]);
      var tb = el('tbody');
      rows.forEach(function (r, i) { tb.appendChild(el('tr', r.me ? { 'class': 'me' } : null, [el('td', { text: String(i + 1) }), el('td', { text: r.name }), el('td', { 'class': 'num', text: String(r.faults) }), el('td', { 'class': 'num', text: r.time.toFixed(2) + ' s' })])); });
      table.appendChild(tb); result.appendChild(table);
    }

    function applyPreset(p) {
      st.preset = p.id; st.rails = {}; p.rails.forEach(function (r) { st.rails[r] = 1; }); st.refusals = p.refusals.slice();
      paceIn.value = String(st.mode === 'round' ? speed() + p.pace : p.pace);
      st.done = null; result.textContent = ''; result.className = 'eq-result'; joBtn.hidden = true;
      placeHorse(0); paint();
    }
    function buildChips() {
      chipsBox.textContent = '';
      (st.mode === 'round' ? ROUND_PRESETS : JO_PRESETS).forEach(function (p) {
        var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-id': p.id, 'aria-pressed': 'false', text: p.label });
        b.addEventListener('click', function () { if (!st.running) applyPreset(p); });
        chipsBox.appendChild(b);
      });
    }
    function setMode(m) {
      cancel(); st.mode = m; st.done = null;
      paceIn.min = m === 'round' ? '330' : '360'; paceIn.max = m === 'round' ? '420' : '460';
      modeLabel.textContent = m === 'round' ? 'First round: 10 obstacles, 13 jumping efforts, 450 metres' : 'Jump-off: 6 obstacles, a shorter track with tighter turns';
      resetBtn.textContent = m === 'round' ? 'Reset' : 'Back to the first round';
      buildChips(); draw(); setBusy(false);
      applyPreset((m === 'round' ? ROUND_PRESETS : JO_PRESETS)[0]);
    }
    rideBtn.addEventListener('click', ride);
    resetBtn.addEventListener('click', function () { if (st.mode === 'round') { cancel(); setBusy(false); applyPreset(ROUND_PRESETS[0]); } else setMode('round'); });
    joBtn.addEventListener('click', function () { setMode('jumpoff'); });
    speedSel.addEventListener('change', function () {
      if (st.running) return;
      var p = (st.mode === 'round' ? ROUND_PRESETS : JO_PRESETS).filter(function (x) { return x.id === st.preset; })[0];
      if (p && st.mode === 'round') paceIn.value = String(speed() + p.pace);
      st.done = null; result.textContent = ''; result.className = 'eq-result'; joBtn.hidden = true; placeHorse(0); paint();
    });
    paceIn.addEventListener('input', function () { st.preset = ''; st.done = null; result.textContent = ''; result.className = 'eq-result'; joBtn.hidden = true; placeHorse(0); paint(); });
    setMode('round');
    onResize(stage, function () { var wasPortrait = st.portrait; if (((stage.clientWidth || 700) < 520) !== wasPortrait && !st.running) { draw(); placeHorse(0); } });
  });

  /* =====================================================================
     2. Score a round
     ===================================================================== */
  guard('score', function () {
    var root = $('#eq-score');
    if (!root) return;
    var v = { rails: 1, refusals: 0, water: 0 };
    var len = $('#eq-score-len', root), lenOut = $('#eq-score-len-out', root), spd = $('#eq-score-speed', root), time = $('#eq-score-time', root), timeOut = $('#eq-score-time-out', root);
    var fall = $('#eq-score-fall', root), board = $('#eq-score-board', root), result = $('#eq-score-result', root);
    var LIM = { rails: [0, 8], refusals: [0, 2], water: [0, 1] };
    $$('.eq-step', root).forEach(function (stp) {
      var key = stp.getAttribute('data-key'), out = $('output', stp);
      $$('button', stp).forEach(function (b) {
        b.addEventListener('click', function () {
          v[key] = Math.max(LIM[key][0], Math.min(LIM[key][1], v[key] + (+b.getAttribute('data-d'))));
          out.textContent = String(v[key]); update();
        });
      });
      out.textContent = String(v[key]);
    });
    function cell(k, val, hot) { return el('div', { 'class': 'eq-cell' + (hot ? ' hot' : '') }, [el('span', { 'class': 'eq-k', text: k }), el('span', { 'class': 'eq-v', text: val })]); }
    var lastTA = null;
    function update() {
      var L = +len.value, TA = timeAllowed(L, +spd.value), limit = TA * RULES.timeLimitFactor;
      if (TA !== lastTA) {
        time.min = String(Math.round(TA * 0.8)); time.max = String(Math.round(TA * 2.2));
        if (lastTA === null) time.value = String(TA - 2);
        lastTA = TA;
      }
      var T = +time.value;
      lenOut.textContent = L + ' m'; timeOut.textContent = T.toFixed(1) + ' s';
      var jf = v.rails * RULES.rail + v.water * RULES.water + Math.min(v.refusals, RULES.maxRefusals) * RULES.refusal, tf = timeFaults(T, TA);
      var out = fall.checked ? 'fall' : v.refusals > RULES.maxRefusals ? 'refusal' : T > limit ? 'limit' : '';
      board.textContent = '';
      board.appendChild(cell('Time allowed', TA + ' s'));
      board.appendChild(cell('Time limit', limit + ' s'));
      board.appendChild(cell('Jumping faults', out ? '–' : String(jf), !out && jf > 0));
      board.appendChild(cell('Time faults', out ? '–' : String(tf), !out && tf > 0));
      board.appendChild(cell(out ? 'Result' : 'Total', out ? 'Eliminated' : String(jf + tf), !!out || jf + tf > 0));
      result.textContent = '';
      var why = { fall: 'A fall of the horse or the rider ends the round.', refusal: 'A second refusal anywhere on the course ends the round.', limit: 'The round ran past the time limit, which is twice the time allowed.' };
      if (out) { result.className = 'eq-result bad'; result.appendChild(el('strong', { text: 'Eliminated. ' })); result.appendChild(D.createTextNode(why[out])); return; }
      result.className = 'eq-result' + (jf + tf === 0 ? ' ok' : '');
      var parts = [];
      if (v.rails) parts.push(plural(v.rails, 'rail') + ' × 4 = ' + v.rails * 4);
      if (v.water) parts.push('foot in the water = 4');
      if (v.refusals) parts.push('first refusal = 4');
      if (tf) parts.push((T - TA).toFixed(1) + ' seconds over = ' + tf + ' (one per second started)');
      result.appendChild(el('strong', { text: jf + tf === 0 ? 'Clear round. ' : plural(jf + tf, 'fault') + '. ' }));
      result.appendChild(D.createTextNode(jf + tf === 0 ? 'Nothing down and inside the time allowed.' : parts.join('; ') + '.'));
    }
    [len, spd, time, fall].forEach(function (n) { n.addEventListener('input', update); n.addEventListener('change', update); });
    update();
  });

  /* =====================================================================
     3. How big is that jump?
     ===================================================================== */
  guard('size', function () {
    var root = $('#eq-size');
    if (!root) return;
    var stage = $('#eq-size-stage', root), hIn = $('#eq-size-h', root), wIn = $('#eq-size-w', root), meIn = $('#eq-size-me', root);
    var hOut = $('#eq-size-h-out', root), wOut = $('#eq-size-w-out', root), meOut = $('#eq-size-me-out', root), result = $('#eq-size-result', root), chips = $('#eq-size-presets', root);
    var kind = 'fence';
    var PRESETS = [
      { id: 'gp', label: 'Grand Prix oxer', kind: 'fence', h: 1.60, w: 1.80, note: 'At five-star shows the Grand Prix must be set at 1.60 metres.' },
      { id: 'two', label: 'Two-star limit', kind: 'fence', h: 1.45, w: 1.50, note: 'The first-round height limit at a CSI2* show is 1.45 metres.' },
      { id: 'max', label: 'Tallest allowed', kind: 'fence', h: 1.70, w: 0, note: 'No fence may be taller than 1.70 metres, except in puissance and six-bar classes.' },
      { id: 'wide', label: 'Widest oxer', kind: 'fence', h: 1.50, w: 2.00, note: 'Spread fences may not be wider than 2.00 metres.' },
      { id: 'triple', label: 'Triple bar', kind: 'triple', h: 1.55, w: 2.20, note: 'A triple bar is the one fence allowed to be wider: up to 2.20 metres.' },
      { id: 'water', label: 'Open water', kind: 'water', h: 0, w: 4.00, note: 'The open water may be up to 4.00 metres across, including the low take-off element.' }
    ];
    var cur = 'gp';
    function fmtM(m) { return m.toFixed(2) + ' m (' + ftin(m) + ')'; }
    function draw() {
      var W = Math.max(280, stage.clientWidth || 640), small = W < 480, H = small ? 250 : 290;
      var h = +hIn.value, w = +wIn.value, me = +meIn.value * 0.0254;
      var span = 1.8 + Math.max(w, 0.35), labelPx = 78;    // person zone and gap + fence (metres), plus room for the height label
      var sc = Math.min((W - 24 - labelPx) / span, (H - 64) / Math.max(2.05, me + 0.2, h + 0.3));
      var ground = H - 30, x0 = Math.max(12, (W - (span * sc + labelPx)) / 2);
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'Side view, to scale, of a person ' + ftin(me) + ' tall next to ' + (kind === 'water' ? 'an open water jump ' + w.toFixed(2) + ' metres across' : 'a jump ' + h.toFixed(2) + ' metres high' + (w ? ' and ' + w.toFixed(2) + ' metres wide' : '')) + '.' });
      svg.appendChild(s('rect', { x: 0, y: ground, width: W, height: H - ground, fill: '#F4ECDC' }));
      svg.appendChild(s('line', { x1: 0, x2: W, y1: ground, y2: ground, stroke: '#D8C9A6', 'stroke-width': 1.5 }));
      // one-metre gridlines for scale
      for (var m = 1; m * sc < ground - 16; m++) {
        var gy = ground - m * sc;
        svg.appendChild(s('line', { x1: 0, x2: W, y1: gy, y2: gy, stroke: '#EDF1EE', 'stroke-width': 1 }));
        svg.appendChild(s('text', { x: W - 6, y: gy - 4, 'text-anchor': 'end', 'font-size': 11.5, fill: '#7A857E' }, m + ' m'));
      }
      // person (simple figure, scaled to the chosen height)
      var px = x0 + 0.45 * sc, ph = me * sc, head = ph * 0.068;
      var g = s('g', { fill: '#17221B' });
      g.appendChild(s('circle', { cx: px, cy: ground - ph + head, r: head }));
      g.appendChild(s('rect', { x: px - ph * 0.085, y: ground - ph + head * 2.25, width: ph * 0.17, height: ph * 0.36, rx: ph * 0.05 }));
      g.appendChild(s('rect', { x: px - ph * 0.08, y: ground - ph * 0.5, width: ph * 0.07, height: ph * 0.5, rx: ph * 0.03 }));
      g.appendChild(s('rect', { x: px + ph * 0.01, y: ground - ph * 0.5, width: ph * 0.07, height: ph * 0.5, rx: ph * 0.03 }));
      g.appendChild(s('rect', { x: px - ph * 0.135, y: ground - ph + head * 2.4, width: ph * 0.045, height: ph * 0.34, rx: ph * 0.02 }));
      g.appendChild(s('rect', { x: px + ph * 0.09, y: ground - ph + head * 2.4, width: ph * 0.045, height: ph * 0.34, rx: ph * 0.02 }));
      svg.appendChild(g);
      svg.appendChild(s('text', { x: px, y: ground + 19, 'text-anchor': 'middle', 'font-size': 12.5, fill: '#55665B' }, 'You, ' + ftin(me)));
      // fence
      var fx = x0 + 1.8 * sc, fw = w * sc;
      if (kind === 'water') {
        var bw = 0.3 * sc, bh = 0.45 * sc;
        svg.appendChild(s('rect', { x: fx, y: ground - 2, width: fw, height: 9, fill: '#A9CFEC', stroke: '#5B9ED1', 'stroke-width': 1 }));
        svg.appendChild(s('rect', { x: fx, y: ground - bh, width: bw, height: bh, rx: 4, fill: '#2F7A47' }));
        svg.appendChild(s('rect', { x: fx + fw - 4, y: ground - 3, width: 4, height: 5, fill: '#fff', stroke: '#9FB0A5', 'stroke-width': 0.8 }));
      } else {
        var cols = kind === 'triple' ? [0, 0.5, 1] : (w > 0.01 ? [0, 1] : [0]);
        if (w > 0.01) {
          var y0 = ground - (kind === 'triple' ? h * 0.55 : h) * sc, y1 = ground - h * sc;
          svg.appendChild(s('path', { d: 'M' + fx + ' ' + ground + ' V' + y0 + ' L' + (fx + fw) + ' ' + y1 + ' V' + ground + ' Z', fill: '#2F7A47', 'fill-opacity': 0.1 }));
        }
        cols.forEach(function (c, i) {
          var cx = fx + c * fw, top = kind === 'triple' ? h * (0.55 + 0.45 * c) : h, th = (top + 0.18) * sc;
          svg.appendChild(s('rect', { x: cx - 3.5, y: ground - th, width: 7, height: th, rx: 2, fill: '#fff', stroke: '#17221B', 'stroke-width': 1.3 }));
          var n = kind === 'triple' ? 1 + i : (i === 0 ? Math.max(2, Math.round(top / 0.45)) : 1);
          for (var r = 0; r < n; r++) {
            var ry = ground - (top - r * (top / n)) * sc;
            svg.appendChild(s('circle', { cx: cx, cy: ry, r: 5.2, fill: r === 0 ? '#1D5631' : '#fff', stroke: '#1D5631', 'stroke-width': 2 }));
          }
        });
        // height dimension
        var dx = fx + fw + 22;
        svg.appendChild(s('line', { x1: dx, x2: dx, y1: ground, y2: ground - h * sc, stroke: '#17221B', 'stroke-width': 1.2 }));
        svg.appendChild(s('line', { x1: dx - 5, x2: dx + 5, y1: ground - h * sc, y2: ground - h * sc, stroke: '#17221B', 'stroke-width': 1.2 }));
        svg.appendChild(s('line', { x1: dx - 5, x2: dx + 5, y1: ground, y2: ground, stroke: '#17221B', 'stroke-width': 1.2 }));
        svg.appendChild(s('text', { x: dx + 8, y: ground - h * sc / 2 + 4, 'font-size': 13, 'font-weight': 600, fill: '#17221B' }, h.toFixed(2) + ' m'));
      }
      if (w > 0.01) {
        var wy = ground + 8;
        svg.appendChild(s('line', { x1: fx, x2: fx + fw, y1: wy, y2: wy, stroke: '#17221B', 'stroke-width': 1.2 }));
        svg.appendChild(s('line', { x1: fx, x2: fx, y1: wy - 4, y2: wy + 4, stroke: '#17221B', 'stroke-width': 1.2 }));
        svg.appendChild(s('line', { x1: fx + fw, x2: fx + fw, y1: wy - 4, y2: wy + 4, stroke: '#17221B', 'stroke-width': 1.2 }));
        svg.appendChild(s('text', { x: fx + fw / 2, y: wy + 16, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: '#17221B' }, w.toFixed(2) + ' m'));
      }
      stage.appendChild(svg);
      hOut.textContent = kind === 'water' ? 'ground level' : fmtM(h);
      wOut.textContent = w > 0.01 ? fmtM(w) : 'none (a vertical)';
      meOut.textContent = ftin(me);
      result.textContent = '';
      var p = PRESETS.filter(function (x) { return x.id === cur; })[0];
      var line;
      if (kind === 'water') line = 'That is ' + w.toFixed(2) + ' metres of water, about ' + ftin(w) + '. Lying down head to toe, it would take ' + (w / me).toFixed(1) + ' of you to span it.';
      else {
        var diff = Math.round((h - me) / 0.0254);
        line = 'The top rail is ' + (diff === 0 ? 'level with the top of your head' : plural(Math.abs(diff), 'inch').replace('inchs', 'inches') + ' ' + (diff > 0 ? 'above' : 'below') + ' the top of your head') + (w > 0.01 ? ', and the horse has to clear ' + ftin(w) + ' of width at the same time.' : '.');
      }
      result.appendChild(el('strong', { text: (p ? p.label : 'Custom jump') + ': ' }));
      result.appendChild(D.createTextNode(line + (p ? ' ' + p.note : '')));
      $$('.eq-chip', chips).forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-id') === cur ? 'true' : 'false'); });
    }
    function limits() {
      wIn.min = kind === 'water' ? '2.05' : '0'; wIn.max = kind === 'water' ? '4' : kind === 'triple' ? '2.2' : '2';
      hIn.disabled = kind === 'water';
    }
    PRESETS.forEach(function (p) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-id': p.id, 'aria-pressed': 'false', text: p.label });
      b.addEventListener('click', function () { cur = p.id; kind = p.kind; limits(); if (p.kind !== 'water') hIn.value = String(p.h); wIn.value = String(p.w); draw(); });
      chips.appendChild(b);
    });
    hIn.addEventListener('input', function () { cur = ''; draw(); });
    wIn.addEventListener('input', function () { cur = ''; if (kind === 'triple' && +wIn.value < 0.6) kind = 'fence'; draw(); });
    meIn.addEventListener('input', draw);
    limits(); hIn.value = '1.6'; wIn.value = '1.8'; draw();
    onResize(stage, draw);
  });

  /* =====================================================================
     4. Stride counter
     ===================================================================== */
  guard('stride', function () {
    var root = $('#eq-stride');
    if (!root) return;
    var stage = $('#eq-stride-stage', root), dIn = $('#eq-stride-d', root), dOut = $('#eq-stride-d-out', root), result = $('#eq-stride-result', root), chips = $('#eq-stride-presets', root);
    var STRIDE = 12, STEP = 3, LAND = 6, TAKEOFF = 6; // feet: the walking rule of thumb cited in the article
    function draw() {
      var d = +dIn.value, W = Math.max(280, stage.clientWidth || 640), H = 150;
      var usable = d - LAND - TAKEOFF, n = usable / STRIDE, whole = Math.round(n), exact = Math.abs(n - whole) < 0.01;
      var sc = (W - 60) / 84, x0 = 30, y = 92;
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'Diagram of two jumps ' + d + ' feet apart, showing the landing zone, the strides and the take-off zone.' });
      svg.appendChild(s('rect', { x: 0, y: y + 14, width: W, height: H - y - 14, fill: '#F4ECDC' }));
      svg.appendChild(s('line', { x1: 0, x2: W, y1: y + 14, y2: y + 14, stroke: '#D8C9A6', 'stroke-width': 1.5 }));
      function fence(x, label) {
        svg.appendChild(s('rect', { x: x - 3.5, y: y - 44, width: 7, height: 58, rx: 2, fill: '#fff', stroke: '#17221B', 'stroke-width': 1.3 }));
        [0, 14, 28].forEach(function (o, i) { svg.appendChild(s('circle', { cx: x, cy: y - 38 + o, r: 5, fill: i === 0 ? '#1D5631' : '#fff', stroke: '#1D5631', 'stroke-width': 2 })); });
        svg.appendChild(s('text', { x: x, y: y - 52, 'text-anchor': 'middle', 'font-size': 12, fill: '#55665B' }, label));
      }
      var xa = x0, xb = x0 + d * sc;
      // landing and take-off zones
      svg.appendChild(s('rect', { x: xa, y: y + 2, width: LAND * sc, height: 10, fill: '#C6DEC8' }));
      svg.appendChild(s('rect', { x: xb - TAKEOFF * sc, y: y + 2, width: TAKEOFF * sc, height: 10, fill: '#C6DEC8' }));
      // strides as arcs
      var count = Math.max(0, exact ? whole : Math.floor(n + 1e-6));
      for (var i = 0; i < count; i++) {
        var sx = xa + (LAND + i * STRIDE) * sc, ex = sx + STRIDE * sc;
        svg.appendChild(s('path', { d: 'M' + sx + ' ' + (y + 6) + ' Q' + (sx + ex) / 2 + ' ' + (y - 34) + ' ' + ex + ' ' + (y + 6), fill: 'none', stroke: '#1D5631', 'stroke-width': 2 }));
        svg.appendChild(s('circle', { cx: ex, cy: y + 6, r: 3.5, fill: '#1D5631' }));
        svg.appendChild(s('text', { x: (sx + ex) / 2, y: y - 21, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 600, fill: '#17221B' }, String(i + 1)));
      }
      if (!exact && n > 0) {
        var lx = xa + (LAND + count * STRIDE) * sc, rx = xb - TAKEOFF * sc;
        if (rx - lx > 2) {
          svg.appendChild(s('rect', { x: lx, y: y + 2, width: rx - lx, height: 10, fill: '#F4D9A8' }));
          if (rx - lx > 34) svg.appendChild(s('text', { x: (lx + rx) / 2, y: y - 6, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, fill: '#7A4D0B' }, '+' + Math.round(usable - count * STRIDE) + ' ft'));
        }
      }
      fence(xa, 'Jump 1'); fence(xb, 'Jump 2');
      svg.appendChild(s('text', { x: (xa + xb) / 2, y: H - 12, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: '#17221B' }, d + ' ft (' + (d * 0.3048).toFixed(1) + ' m)'));
      stage.appendChild(svg);
      dOut.textContent = d + ' ft';
      result.textContent = '';
      var steps = d / STEP;
      var msg;
      if (exact) msg = plural(whole, 'stride') + '. On foot that is ' + (Math.round(steps * 10) / 10) + ' three-foot steps: the first two for the landing, four for each stride and the last two for the take-off.';
      else {
        var lo = Math.floor(n), hi = lo + 1;
        msg = 'In between. ' + d + ' feet is too long for ' + plural(lo, 'normal stride') + ' and too short for ' + hi + '. The rider has to choose: gallop on and stretch for ' + lo + ', or collect the horse and fit in ' + hi + ' short ones.';
        if (lo < 1) msg = 'In between. ' + d + ' feet is less than a normal one-stride distance of 24 feet, so the horse has to shorten its stride to fit one in.';
      }
      result.className = 'eq-result' + (exact ? ' ok' : '');
      result.appendChild(el('strong', { text: exact ? 'A true ' + whole + '-stride line: ' : 'A question for the rider: ' }));
      result.appendChild(D.createTextNode(msg));
      $$('.eq-chip', chips).forEach(function (c) { c.setAttribute('aria-pressed', +c.getAttribute('data-d') === d ? 'true' : 'false'); });
    }
    [[24, 'One stride'], [36, 'Two strides'], [48, 'Three strides'], [60, 'Four strides'], [72, 'Five strides'], [66, 'An awkward 66 ft']].forEach(function (p) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-d': String(p[0]), 'aria-pressed': 'false', text: p[1] });
      b.addEventListener('click', function () { dIn.value = String(p[0]); draw(); });
      chips.appendChild(b);
    });
    dIn.addEventListener('input', draw);
    draw();
    onResize(stage, draw);
  });
})();
