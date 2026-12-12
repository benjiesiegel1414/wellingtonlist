/* Polo explainer tools: field size, chukker clock, handicap calculator, line of the ball, penalties.
   Rule values (field size, chukker timing, handicap formula, penalty spots) come from the
   U.S. Polo Association sources cited in the article. */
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
  function guard(name, fn) { try { fn(); } catch (e) { if (window.console) console.error('eq-polo: ' + name, e); } }

  var FIELD_LEN = 300, GOAL = 8;                    // yards (USPA Outdoor Rule 12)
  var FB_LEN = 100, FB_WID = 160 / 3, FB_FULL = 120; // football: 100 yd between goal lines, 53 1/3 yd wide, 120 yd with end zones (NFL Rule 1)
  var SQYD_PER_ACRE = 4840;

  /* Field layout shared by the field-size tool and the penalty tool.
     l = yards along the field (0 to 300), w = yards across. Portrait on narrow screens. */
  function layout(W, widthYd, maxH) {
    var portrait = W < 520, sc, x0, y0;
    if (portrait) { sc = (W - 28) / Math.max(widthYd, 200); x0 = (W - widthYd * sc) / 2; y0 = 26; }
    else { sc = Math.min((W - 28) / FIELD_LEN, (maxH || 430) / 200); x0 = (W - FIELD_LEN * sc) / 2; y0 = 26 + (200 - widthYd) * sc / 2; }
    return {
      portrait: portrait, sc: sc, widthYd: widthYd,
      W: W, H: portrait ? FIELD_LEN * sc + 52 : 200 * sc + 52,
      X: function (l, w) { return portrait ? x0 + w * sc : x0 + l * sc; },
      Y: function (l, w) { return portrait ? y0 + (FIELD_LEN - l) * sc : y0 + w * sc; },
      rect: function (l0, w0, l1, w1) {
        var xa = this.X(l0, w0), xb = this.X(l1, w1), ya = this.Y(l0, w0), yb = this.Y(l1, w1);
        return { x: Math.min(xa, xb), y: Math.min(ya, yb), width: Math.abs(xb - xa), height: Math.abs(yb - ya) };
      }
    };
  }
  function drawField(svg, L, opts) {
    opts = opts || {};
    var w = L.widthYd, r = L.rect(0, 0, FIELD_LEN, w), i;
    // mowing stripes
    for (i = 0; i < 10; i++) {
      var st = L.rect(i * 30, 0, (i + 1) * 30, w);
      svg.appendChild(s('rect', { x: st.x, y: st.y, width: st.width, height: st.height, fill: i % 2 ? '#CFE3D0' : '#DDEBDD' }));
    }
    function line(l0, w0, l1, w1, cls, sw) { svg.appendChild(s('line', { x1: L.X(l0, w0), y1: L.Y(l0, w0), x2: L.X(l1, w1), y2: L.Y(l1, w1), stroke: cls, 'stroke-width': sw || 1.2 })); }
    [30, 40, 60, 150, 240, 260, 270].forEach(function (l) { line(l, 0, l, w, '#fff', l === 150 ? 1.6 : 1.1); });
    svg.appendChild(s('rect', { x: r.x, y: r.y, width: r.width, height: r.height, fill: 'none', stroke: '#fff', 'stroke-width': 2 }));
    if (opts.boards !== false) { line(0, 0, FIELD_LEN, 0, '#7A5A36', 3); line(0, w, FIELD_LEN, w, '#7A5A36', 3); }
    if (opts.labels !== false) {
      var lab = function (l, text) {
        var x = L.X(l, 0), y = L.Y(l, 0);
        svg.appendChild(s('text', L.portrait ? { x: x - 5, y: y + 4, 'text-anchor': 'end', 'font-size': 10.5, fill: '#55665B' } : { x: x, y: y - 6, 'text-anchor': 'middle', 'font-size': 11, fill: '#55665B' }, text));
      };
      if (!L.portrait || w <= 160) { lab(30, '30'); lab(60, '60'); lab(150, L.portrait ? 'Mid' : 'Center'); lab(240, '60'); lab(270, '30'); }
    }
  }

  // Goals: two posts 8 yards apart in the middle of each end line. Drawn last so they sit on top.
  function drawGoals(svg, L) {
    var w = L.widthYd;
    [0, FIELD_LEN].forEach(function (l) {
      [w / 2 - GOAL / 2, w / 2 + GOAL / 2].forEach(function (gw) {
        svg.appendChild(s('circle', { cx: L.X(l, gw), cy: L.Y(l, gw), r: 3.6, fill: '#fff', stroke: '#17221B', 'stroke-width': 1.5 }));
      });
    });
  }

  /* =====================================================================
     1. How big is a polo field?
     ===================================================================== */
  guard('field', function () {
    var root = $('#eq-field');
    if (!root) return;
    var stage = $('#eq-field-stage', root), board = $('#eq-field-board', root), result = $('#eq-field-result', root);
    var cmpBox = $('#eq-field-compare', root), widBox = $('#eq-field-width', root);
    var st = { cmp: 'play', width: 160, anim: true };
    function draw() {
      var W = Math.max(280, stage.clientWidth || 640), L = layout(W, st.width);
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + L.H, width: W, height: L.H, role: 'img' });
      drawField(svg, L, { boards: st.width === 160 });
      var fbLen = st.cmp === 'full' ? FB_FULL : FB_LEN, count = 0, tiles = [];
      if (st.cmp !== 'none') {
        var clip = s('clipPath', { id: 'eq-field-clip' }), fr = L.rect(0, 0, FIELD_LEN, st.width);
        clip.appendChild(s('rect', fr)); svg.appendChild(clip);
        var g = s('g', { 'clip-path': 'url(#eq-field-clip)' });
        var cols = Math.ceil(FIELD_LEN / fbLen - 1e-9), rows = Math.ceil(st.width / FB_WID - 1e-9), n = 0;
        for (var rI = 0; rI < rows; rI++) for (var c = 0; c < cols; c++) {
          var l0 = c * fbLen, w0 = rI * FB_WID, rr = L.rect(l0, w0, l0 + fbLen, w0 + FB_WID);
          var whole = l0 + fbLen <= FIELD_LEN + 1e-6 && w0 + FB_WID <= st.width + 1e-6;
          var t = s('g', { 'class': 'fb' });
          t.appendChild(s('rect', { x: rr.x + 1.5, y: rr.y + 1.5, width: rr.width - 3, height: rr.height - 3, rx: 3, fill: '#2F7A47', 'fill-opacity': 0.82, stroke: '#fff', 'stroke-width': 1.5 }));
          // yard lines every 10 yards between the goal lines
          var off = st.cmp === 'full' ? 10 : 0;
          for (var y = 0; y <= 100; y += 10) {
            t.appendChild(s('line', { x1: L.X(l0 + off + y, w0 + 4), y1: L.Y(l0 + off + y, w0 + 4), x2: L.X(l0 + off + y, w0 + FB_WID - 4), y2: L.Y(l0 + off + y, w0 + FB_WID - 4), stroke: '#fff', 'stroke-opacity': y % 50 === 0 ? 0.9 : 0.4, 'stroke-width': 1 }));
          }
          if (whole) {
            n++;
            var cx = L.X(l0 + fbLen / 2, w0 + FB_WID / 2), cy = L.Y(l0 + fbLen / 2, w0 + FB_WID / 2);
            t.appendChild(s('circle', { cx: cx, cy: cy, r: 11, fill: '#fff' }));
            t.appendChild(s('text', { x: cx, y: cy + 4.5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#17221B' }, String(n)));
          }
          if (st.anim && !reduceMotion) { t.style.opacity = '0'; t.style.transition = 'opacity .35s ease ' + (tiles.length * 0.09) + 's'; }
          g.appendChild(t); tiles.push(t);
        }
        svg.appendChild(g);
        count = (FIELD_LEN * st.width) / (fbLen * FB_WID);
      }
      drawGoals(svg, L);
      var area = FIELD_LEN * st.width, acres = area / SQYD_PER_ACRE;
      svg.setAttribute('aria-label', 'Plan of a polo field ' + FIELD_LEN + ' yards long and ' + st.width + ' yards wide' + (st.cmp === 'none' ? '.' : ', with ' + (Math.round(count * 100) / 100) + ' football fields drawn inside it to scale.'));
      stage.appendChild(svg);
      if (tiles.length && st.anim && !reduceMotion) requestAnimationFrame(function () { requestAnimationFrame(function () { tiles.forEach(function (t) { t.style.opacity = '1'; }); }); });
      st.anim = false;
      board.textContent = '';
      board.appendChild(cell('Length', FIELD_LEN + ' yd'));
      board.appendChild(cell('Width', st.width + ' yd'));
      board.appendChild(cell('Area', acres.toFixed(1) + ' acres'));
      if (st.cmp !== 'none') board.appendChild(cell('Football fields', String(Math.round(count * 100) / 100), true));
      result.textContent = '';
      var msg;
      if (st.cmp === 'play') msg = st.width === 160 ? 'Nine football playing fields, goal line to goal line, fit exactly: three across and three deep. Each is 100 yards by 53⅓ yards.' : 'Without sideboards a field can be up to 200 yards wide. That is room for ' + (Math.round(count * 100) / 100) + ' football playing fields.';
      else if (st.cmp === 'full') msg = 'Counting the end zones, each football field is 120 yards long, so ' + (Math.round(count * 100) / 100) + ' of them fit' + (st.width === 160 ? '.' : ' on the widest polo field allowed.');
      else msg = 'That is ' + (FIELD_LEN * 3) + ' feet from goal to goal and ' + area.toLocaleString('en-US') + ' square yards of grass. The goal posts are just 8 yards apart.';
      result.appendChild(el('strong', { text: st.width === 160 ? 'A boarded polo field: ' : 'The widest field the rules allow: ' }));
      result.appendChild(D.createTextNode(msg));
      $$('.eq-chip', cmpBox).forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-v') === st.cmp ? 'true' : 'false'); });
      $$('.eq-chip', widBox).forEach(function (c) { c.setAttribute('aria-pressed', +c.getAttribute('data-v') === st.width ? 'true' : 'false'); });
    }
    [['play', 'Football playing fields'], ['full', 'Football fields with end zones'], ['none', 'Polo field only']].forEach(function (o) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-v': o[0], 'aria-pressed': 'false', text: o[1] });
      b.addEventListener('click', function () { st.cmp = o[0]; st.anim = true; draw(); });
      cmpBox.appendChild(b);
    });
    [[160, '160 yards wide, with sideboards'], [200, '200 yards wide, no boards']].forEach(function (o) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-v': String(o[0]), 'aria-pressed': 'false', text: o[1] });
      b.addEventListener('click', function () { st.width = o[0]; st.anim = true; draw(); });
      widBox.appendChild(b);
    });
    draw();
    onResize(stage, draw);
  });

  /* =====================================================================
     2. Chukker clock
     ===================================================================== */
  guard('clock', function () {
    var root = $('#eq-clock');
    if (!root) return;
    var board = $('#eq-clock-board', root), bar = $('#eq-clock-bar', root), result = $('#eq-clock-result', root);
    var startBtn = $('#eq-clock-start', root), outBtn = $('#eq-clock-out', root), skipBtn = $('#eq-clock-skip', root), soundIn = $('#eq-clock-sound', root);
    var CHUKKERS = 6, HORN = 420, END = 450, RATE = 30; // seconds: first horn at 7:00, second horn at 7:30; plays 30x real time
    var st = { chukker: 1, t: 0, running: false, raf: 0, done: [], horned: false, over: false };
    var audio = null;
    function horn(times) {
      if (!soundIn.checked) return;
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        for (var i = 0; i < times; i++) {
          var o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.55;
          o.type = 'sawtooth'; o.frequency.value = 196;
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.18, at + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.45);
          o.connect(g); g.connect(audio.destination); o.start(at); o.stop(at + 0.5);
        }
      } catch (e) {}
    }
    function fmt(t) { var m = Math.floor(t / 60), sec = Math.floor(t % 60); return m + ':' + (sec < 10 ? '0' : '') + sec; }
    function say(strong, text, cls) {
      result.textContent = ''; result.className = 'eq-result' + (cls ? ' ' + cls : '');
      result.appendChild(el('strong', { text: strong + ' ' })); result.appendChild(D.createTextNode(text));
    }
    function paint() {
      board.textContent = '';
      board.appendChild(cell('Chukker', st.over ? 'Final' : st.chukker + ' of ' + CHUKKERS));
      board.appendChild(cell('Clock', fmt(st.t), st.t >= HORN));
      board.appendChild(cell('Phase', st.over ? 'Match over' : !st.running && st.t === 0 ? 'Ready' : st.t < HORN ? 'Regular time' : st.t < END && st.running ? 'Last 30 seconds' : 'Chukker over', st.t >= HORN));
      bar.textContent = '';
      for (var i = 1; i <= CHUKKERS; i++) {
        var seg = el('div', { 'class': 'eq-chk' + (st.done[i] ? ' done' : '') + (i === st.chukker && !st.over ? ' cur' : '') });
        var fill = el('i'); fill.style.width = (st.done[i] ? 100 : i === st.chukker ? Math.min(100, st.t / END * 100) : 0) + '%';
        seg.appendChild(fill); seg.appendChild(el('span', { text: String(i) }));
        bar.appendChild(seg);
        if (i === CHUKKERS / 2) bar.appendChild(el('div', { 'class': 'eq-half', text: 'Halftime' }));
      }
      var last = st.chukker === CHUKKERS;
      outBtn.textContent = last ? 'A goal is scored' : 'Ball goes out of play';
      outBtn.disabled = !(st.running && st.t >= HORN);
      skipBtn.disabled = !st.running || st.t >= HORN - 12;
      startBtn.disabled = st.running;
      startBtn.textContent = st.over ? 'Play the match again' : st.t > 0 && !st.running ? (st.chukker < CHUKKERS ? 'Start chukker ' + (st.chukker + 1) : 'Finish') : 'Start chukker ' + st.chukker;
    }
    function endChukker(how) {
      cancelAnimationFrame(st.raf); st.running = false; st.done[st.chukker] = true;
      var at = fmt(st.t), n = st.chukker;
      if (how === 'horn') horn(2);
      var why = how === 'horn' ? 'The second horn sounded at 7:30.' : how === 'goal' ? 'A goal in the last 30 seconds ended the match at ' + at + '.' : 'The ball went out of play at ' + at + ', after the first horn.';
      if (n === CHUKKERS) {
        st.over = true;
        say('Final horn.', why + ' Six chukkers add up to no more than 45 minutes on the clock. If the score is tied, the teams play sudden-death overtime: the next goal wins.', 'ok');
      } else if (n === CHUKKERS / 2) {
        say('Halftime.', why + ' Time for the divot stomp: spectators walk onto the field and press the kicked-up turf back into place.', 'ok');
      } else {
        say('Chukker ' + n + ' is over.', why + ' The players ride off to change horses before the next one.');
      }
      paint();
    }
    function tick(now) {
      if (!st.running) return;
      if (st.last == null) st.last = now;
      st.t = Math.min(END, st.t + (now - st.last) / 1000 * RATE); st.last = now;
      if (!st.horned && st.t >= HORN) {
        st.horned = true; horn(1);
        say('First horn at 7:00.', st.chukker === CHUKKERS ? 'In the final chukker, play goes on until the second horn at 7:30 or until a goal is scored.' : 'Up to 30 seconds remain. The chukker ends as soon as the ball goes out of play, a goal is scored or an umpire blows the whistle. Otherwise a second horn ends it at 7:30.', 'bad');
      }
      if (st.t >= END) { endChukker('horn'); return; }
      paint();
      st.raf = requestAnimationFrame(tick);
    }
    startBtn.addEventListener('click', function () {
      if (st.running) return;
      if (st.over) { st = { chukker: 1, t: 0, running: false, raf: 0, done: [], horned: false, over: false }; result.textContent = ''; result.className = 'eq-result'; paint(); return; }
      if (st.t > 0) { st.chukker++; st.t = 0; }
      st.horned = false; st.running = true; st.last = null;
      say('Chukker ' + st.chukker + ' is under way.', 'Each chukker runs seven minutes, then a horn. The clock here runs 30 times faster than real life.');
      paint(); st.raf = requestAnimationFrame(tick);
    });
    outBtn.addEventListener('click', function () { if (st.running && st.t >= HORN) endChukker(st.chukker === CHUKKERS ? 'goal' : 'out'); });
    skipBtn.addEventListener('click', function () { if (st.running && st.t < HORN - 12) { st.t = HORN - 12; paint(); } });
    paint();
  });

  /* =====================================================================
     3. Handicap calculator
     ===================================================================== */
  guard('handicap', function () {
    var root = $('#eq-hcap');
    if (!root) return;
    var board = $('#eq-hcap-board', root), result = $('#eq-hcap-result', root), chk = $('#eq-hcap-chukkers', root), presets = $('#eq-hcap-presets', root);
    var MIN = -2, MAX = 10;
    var teams = { a: [6, 5, 7, 4], b: [5, 4, 6, 5] };
    function total(t) { return teams[t].reduce(function (x, y) { return x + y; }, 0); }
    function half(x) { var w = Math.floor(x + 1e-9); return x - w > 1e-9 ? w + 0.5 : w; } // USPA: any fraction is recorded as one-half goal
    function show(x) { var w = Math.floor(x); return x - w > 0 ? (w ? w + '½' : '½') : String(w); }
    window.eqPolo = window.eqPolo || {}; window.eqPolo.handicapGoals = function (a, b, chukkers) { return half(Math.abs(a - b) * chukkers / 6); };
    function update() {
      ['a', 'b'].forEach(function (t) {
        $$('.eq-step[data-team="' + t + '"]', root).forEach(function (stp) { $('output', stp).textContent = String(teams[t][+stp.getAttribute('data-i')]); });
        $('#eq-hcap-total-' + t, root).textContent = total(t) + ' goals';
      });
      var a = total('a'), b = total('b'), n = +chk.value, raw = Math.abs(a - b) * n / 6, award = half(raw);
      var low = a < b ? 'Green' : 'White', scoreA = a < b ? award : 0, scoreB = b < a ? award : 0;
      board.textContent = '';
      board.appendChild(cell('Green team', a + ' goals'));
      board.appendChild(cell('White team', b + ' goals'));
      board.appendChild(cell('Head start', a === b ? 'None' : show(award) + (award === 1 ? ' goal' : ' goals'), a !== b));
      board.appendChild(cell('Opening score', show(scoreA) + ' – ' + show(scoreB), a !== b));
      result.textContent = ''; result.className = 'eq-result';
      if (a === b) { result.appendChild(el('strong', { text: 'Level match. ' })); result.appendChild(D.createTextNode('Both teams add up to ' + a + ' goals, so the scoreboard starts at 0 to 0.')); }
      else {
        result.appendChild(el('strong', { text: low + ' starts ' + show(award) + (award === 1 ? ' goal' : ' goals') + ' ahead. ' }));
        var frac = Math.abs(raw - Math.round(raw)) > 1e-9;
        result.appendChild(D.createTextNode('The difference is ' + Math.abs(a - b) + '. Divide by six and multiply by ' + n + ' chukkers: ' + (Math.round(raw * 100) / 100) + (frac ? ', and any fraction is recorded as half a goal.' : '.')));
      }
      $$('.eq-chip', presets).forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-on') === '1' ? 'true' : 'false'); });
    }
    $$('.eq-step', root).forEach(function (stp) {
      var t = stp.getAttribute('data-team'), i = +stp.getAttribute('data-i');
      $$('button', stp).forEach(function (b) {
        b.addEventListener('click', function () {
          teams[t][i] = Math.max(MIN, Math.min(MAX, teams[t][i] + (+b.getAttribute('data-d'))));
          $$('.eq-chip', presets).forEach(function (c) { c.setAttribute('data-on', '0'); });
          update();
        });
      });
    });
    [
      ['A 22-goal team against a 20', [6, 5, 7, 4], [5, 4, 6, 5], 6],
      ['16 goals against 12, four chukkers', [4, 4, 5, 3], [3, 2, 4, 3], 4],
      ['Two 22-goal teams', [6, 5, 7, 4], [7, 5, 6, 4], 6]
    ].forEach(function (p, idx) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-on': idx === 0 ? '1' : '0', 'aria-pressed': 'false', text: p[0] });
      b.addEventListener('click', function () {
        teams.a = p[1].slice(); teams.b = p[2].slice(); chk.value = String(p[3]);
        $$('.eq-chip', presets).forEach(function (c) { c.setAttribute('data-on', c === b ? '1' : '0'); });
        update();
      });
      presets.appendChild(b);
    });
    chk.addEventListener('change', update);
    update();
  });

  /* =====================================================================
     4. Line of the ball
     ===================================================================== */
  guard('line', function () {
    var root = $('#eq-lob');
    if (!root) return;
    var stage = $('#eq-lob-stage', root), chips = $('#eq-lob-plays', root), playBtn = $('#eq-lob-play', root), result = $('#eq-lob-result', root);
    var VW = 720, VH = 300, LINE_Y = 150, DUR = 4200;
    var SC = 1.9;               // rider size; larger on narrow screens so the horses stay readable
    var META = {
      follow: { label: 'Ride-off', verdict: 'Legal: a ride-off.', cls: 'ok',
        text: 'Blue hit the ball and is following its line, so Blue has the right of way. White comes up alongside at a narrow angle and leans in, shoulder to shoulder, to push Blue off the line. USPA rules allow a ride-off on even terms, as long as it is not a forceful blow or jolt.' },
      hook: { label: 'Hook', verdict: 'Legal: a hook.', cls: 'ok',
        text: 'As Blue swings, White reaches in with a mallet and blocks the shot. A hook is legal when the defender is on the same side of the horse as the ball, the opponent is in the act of hitting and the mallet stays below the opponent\u2019s shoulder.' },
      cross: { label: 'Crossing the line', verdict: 'Foul: crossing the right of way.', cls: 'bad',
        text: 'Blue is following the line of the ball at speed. White cuts across that line just in front of Blue. Players may only enter or cross the right of way at a speed and distance that create no risk of a collision, so the umpire blows the whistle and Blue\u2019s team is awarded a penalty hit.' }
    };
    // Keyframes [t, x, y, heading]. heading 0 = toward the right. Blue rides just left of the line so the
    // ball stays on its right side, where the mallet is. Lane spacing grows with the rider size.
    function plays() {
      var k = SC / 1.9, off = 27 * k, u = 36 * k, L = LINE_Y, bx = 350 - 44 * (k - 1);
      return {
        follow: {
          ball: [[0, 150, L], [0.25, 300, L], [1, 640, L]],
          blue: [[0, 110, L - off, 0], [0.5, 330, L - off, 0], [0.72, 432, L - off + 1, 0], [1, 562, L + off + 1, 10]],
          white: [[0, 50, L - off - 2.6 * u, 14], [0.5, 318, L - off - 1.36 * u, 8], [0.72, 430, L - off - u + 1, 3], [1, 566, L + off + 1 - u, 8]],
          contact: 0.72
        },
        hook: {
          ball: [[0, 200, L], [0.55, 394, L], [1, 424, L]],
          blue: [[0, 110, L - off, 0], [0.55, 372, L - off, 0], [1, 505, L - off, 0]],
          white: [[0, 62, L + off + 7, 0], [0.55, 348, L + off + 2, 0], [1, 482, L + off + 2, 0]],
          swing: 0.5, hook: 0.55
        },
        cross: {
          ball: [[0, 150, L], [0.3, 320, L], [1, 600, L]],
          blue: [[0, 90, L - off, 0], [0.62, bx, L - off, 0], [1, bx + 50, L - off, 0]],
          white: [[0, 322, L + 112, -64], [0.45, 394, L + 46, -66], [0.62, 430, L - off + 1, -70], [1, 470, L - 100, -70]],
          whistle: 0.62
        }
      };
    }
    var PLAYS = plays();
    var cur = 'follow', raf = 0, parts = null;
    function lerp(keys, t) {
      for (var i = 0; i < keys.length - 1; i++) {
        var a = keys[i], b = keys[i + 1];
        if (t <= b[0]) { var u = (t - a[0]) / (b[0] - a[0] || 1); return a.map(function (v, k) { return k === 0 ? t : v + (b[k] - v) * u; }); }
      }
      return keys[keys.length - 1];
    }
    function rider(color, stroke, label) {
      var g = s('g', { 'class': 'rider' });
      g.appendChild(s('path', { d: 'M-21 0 L-29 -4 L-29 4 Z', fill: stroke }));
      g.appendChild(s('ellipse', { rx: 22, ry: 9.5, fill: color, stroke: stroke, 'stroke-width': 1.3 }));
      g.appendChild(s('ellipse', { cx: 21, cy: 0, rx: 9.5, ry: 5, fill: color, stroke: stroke, 'stroke-width': 1.3 }));
      g.appendChild(s('circle', { cx: -2, cy: 0, r: 6.5, fill: '#fff', stroke: stroke, 'stroke-width': 1.3 }));
      var mallet = s('line', { x1: 2, y1: 5, x2: 20, y2: 20, stroke: '#7A5A36', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'class': 'mallet' });
      g.appendChild(mallet);
      g.appendChild(s('text', { x: -2, y: 3.4, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: '#17221B' }, label));
      return { g: g, mallet: mallet };
    }
    function build() {
      var small = (stage.clientWidth || 700) < 520;
      SC = small ? 2.7 : 1.9; PLAYS = plays();
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + VW + ' ' + VH, 'class': 'eq-lob-svg', role: 'img', 'aria-label': 'Overhead view of two polo players and the ball. The dashed line is the line of the ball.' });
      for (var i = 0; i < 8; i++) svg.appendChild(s('rect', { x: i * 90, y: 0, width: 90, height: VH, fill: i % 2 ? '#CFE3D0' : '#DDEBDD' }));
      svg.appendChild(s('line', { x1: 20, x2: VW - 20, y1: LINE_Y, y2: LINE_Y, stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '14 9', 'stroke-linecap': 'round' }));
      svg.appendChild(s('path', { d: 'M' + (VW - 34) + ' ' + (LINE_Y - 9) + ' L' + (VW - 16) + ' ' + LINE_Y + ' L' + (VW - 34) + ' ' + (LINE_Y + 9), fill: 'none', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      svg.appendChild(s('line', { x1: 18, x2: 62, y1: VH - (small ? 24 : 20), y2: VH - (small ? 24 : 20), stroke: '#fff', 'stroke-width': 3, 'stroke-dasharray': '14 9', 'stroke-linecap': 'round' }));
      svg.appendChild(s('text', { x: 72, y: VH - 14, 'font-size': small ? 30 : 17, 'font-weight': 600, fill: '#2F5E3D' }, 'Line of the ball'));
      var blue = rider('#257DE0', '#0F4A96', 'B'), white = rider('#FFFFFF', '#17221B', 'W');
      var ball = s('circle', { r: small ? 9.5 : 7, fill: '#fff', stroke: '#17221B', 'stroke-width': small ? 2.4 : 1.8 });
      var flash = s('g', { 'class': 'flash', opacity: 0 });
      flash.appendChild(s('circle', { r: 21 * SC, fill: 'none', stroke: '#B3261E', 'stroke-width': small ? 7 : 5 }));
      svg.appendChild(white.g); svg.appendChild(blue.g); svg.appendChild(ball); svg.appendChild(flash);
      stage.appendChild(svg);
      parts = { blue: blue, white: white, ball: ball, flash: flash };
      frame(0);
    }
    function place(p, k) { p.g.setAttribute('transform', 'translate(' + k[1].toFixed(1) + ' ' + k[2].toFixed(1) + ') rotate(' + k[3].toFixed(1) + ') scale(' + SC + ')'); }
    function frame(t) {
      var P = PLAYS[cur], stop = P.whistle || 1, tt = Math.min(t, stop);
      var b = lerp(P.ball, P.hook ? Math.min(tt, P.hook) : tt);
      parts.ball.setAttribute('cx', b[1].toFixed(1)); parts.ball.setAttribute('cy', b[2].toFixed(1));
      place(parts.blue, lerp(P.blue, tt)); place(parts.white, lerp(P.white, tt));
      // mallets: Blue winds up for a swing in the hook play; White reaches across to block it
      var bm = parts.blue.mallet, wm = parts.white.mallet;
      if (P.swing && tt >= P.swing * 0.7) { bm.setAttribute('x2', 2 - 14 * Math.min(1, (tt - P.swing * 0.7) / 0.15)); bm.setAttribute('y2', 24); }
      else { bm.setAttribute('x2', 20); bm.setAttribute('y2', 20); }
      if (P.hook && tt >= P.hook - 0.08) { wm.setAttribute('x1', 2); wm.setAttribute('y1', -5); wm.setAttribute('x2', 16); wm.setAttribute('y2', -21); }
      else { wm.setAttribute('x1', 2); wm.setAttribute('y1', 5); wm.setAttribute('x2', 20); wm.setAttribute('y2', 20); }
      var mark = P.whistle || P.contact || P.hook;
      if (mark && t >= mark) {
        var at = lerp(P.whistle ? P.white : P.blue, mark);
        parts.flash.setAttribute('transform', 'translate(' + at[1].toFixed(1) + ' ' + at[2].toFixed(1) + ')');
        parts.flash.setAttribute('opacity', P.whistle ? 1 : Math.max(0, 1 - (t - mark) / 0.25));
        parts.flash.firstChild.setAttribute('stroke', P.whistle ? '#B3261E' : '#1D5631');
      } else parts.flash.setAttribute('opacity', 0);
    }
    function verdict() {
      var P = META[cur];
      result.textContent = ''; result.className = 'eq-result ' + P.cls;
      result.appendChild(el('strong', { text: P.verdict + ' ' })); result.appendChild(D.createTextNode(P.text));
    }
    function play() {
      cancelAnimationFrame(raf); result.textContent = ''; result.className = 'eq-result';
      if (reduceMotion) { frame(1); verdict(); return; }
      playBtn.disabled = true;
      var t0 = null;
      function step(now) {
        if (t0 === null) t0 = now;
        var t = Math.min(1, (now - t0) / DUR);
        frame(t);
        if (t < 1) raf = requestAnimationFrame(step); else { playBtn.disabled = false; playBtn.textContent = 'Play it again'; verdict(); }
      }
      raf = requestAnimationFrame(step);
    }
    Object.keys(META).forEach(function (id) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-id': id, 'aria-pressed': id === cur ? 'true' : 'false', text: META[id].label });
      b.addEventListener('click', function () {
        cancelAnimationFrame(raf); cur = id; playBtn.disabled = false; playBtn.textContent = 'Play it';
        $$('.eq-chip', chips).forEach(function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
        result.textContent = ''; result.className = 'eq-result'; frame(0); play();
      });
      chips.appendChild(b);
    });
    playBtn.addEventListener('click', play);
    build();
    onResize(stage, function () { cancelAnimationFrame(raf); playBtn.disabled = false; build(); });
  });

  /* =====================================================================
     5. Penalty spots
     ===================================================================== */
  guard('penalties', function () {
    var root = $('#eq-pen');
    if (!root) return;
    var stage = $('#eq-pen-stage', root), chips = $('#eq-pen-list', root), result = $('#eq-pen-result', root);
    var W_YD = 160, MID = W_YD / 2;
    // The fouled team attacks the goal at l = 300. Distances are measured from that end line.
    var PENS = [
      { id: '1', label: 'Penalty 1', spot: null, zone: null, title: 'An automatic goal.', text: 'Given when a defender commits a dangerous or deliberate foul close to the goal in order to stop a score. The fouled team is simply awarded a goal.' },
      { id: '2', label: 'Penalty 2', spot: [270, MID], zone: 'back', title: 'A hit from 30 yards.', text: 'Taken from the middle of the 30-yard line or from the spot of the foul. When it is hit from the 30-yard line, the defenders must wait behind their back line and outside the goal posts, so the goal is open.' },
      { id: '3', label: 'Penalty 3', spot: [260, MID], zone: 'back', title: 'A hit from 40 yards.', text: 'Taken from the middle of the 40-yard line. The defenders again line up behind their back line and outside the goal.' },
      { id: '4', label: 'Penalty 4', spot: [240, MID], zone: 'thirty', title: 'A free hit from 60 yards.', text: 'Taken from the middle of the 60-yard line. The defenders may be on the field, but they must stay behind their 30-yard line until the ball is hit, so this shot can be defended.' },
      { id: '5a', label: 'Penalty 5a', spot: [150, 46], zone: 'circle', title: 'A hit from the spot.', text: 'Taken from where the ball was when the foul happened, shown here as an example. No defender may be within 30 yards of the ball.' },
      { id: '5b', label: 'Penalty 5b', spot: [150, MID], zone: 'circle', title: 'A hit from the center of the field.', text: 'Taken from the center spot. No defender may be within 30 yards of the ball, and each must be between the ball and the goal they defend.' },
      { id: '6', label: 'Penalty 6 (safety)', spot: [240, 118], zone: 'thirty', out: [300, 118], title: 'A safety: a hit from 60 yards.', text: 'Given when a defender knocks the ball over their own end line. The hit is taken 60 yards out, level with the point where the ball went over. The defenders must stay behind their 30-yard line.' }
    ];
    var cur = '2';
    function draw() {
      var W = Math.max(280, stage.clientWidth || 640), L = layout(W, W_YD, 380), P = PENS.filter(function (p) { return p.id === cur; })[0];
      stage.textContent = '';
      var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + L.H, width: W, height: L.H, role: 'img', 'aria-label': 'Plan of a polo field showing where ' + P.label + ' is taken from. ' + P.title });
      drawField(svg, L, {});
      var zoneColor = '#17221B';
      if (P.zone === 'back') {
        var z = L.rect(300, 0, 306, W_YD);
        svg.appendChild(s('rect', { x: z.x, y: z.y, width: Math.max(z.width, 7), height: Math.max(z.height, 7), fill: zoneColor, 'fill-opacity': 0.55 }));
      } else if (P.zone === 'thirty') {
        var z2 = L.rect(270, 0, 300, W_YD);
        svg.appendChild(s('rect', { x: z2.x, y: z2.y, width: z2.width, height: z2.height, fill: zoneColor, 'fill-opacity': 0.28 }));
      } else if (P.zone === 'circle') {
        svg.appendChild(s('circle', { cx: L.X(P.spot[0], P.spot[1]), cy: L.Y(P.spot[0], P.spot[1]), r: 30 * L.sc, fill: '#fff', 'fill-opacity': 0.35, stroke: '#17221B', 'stroke-width': 1.4, 'stroke-dasharray': '5 4' }));
      }
      // arrow toward the goal being attacked
      var gx = L.X(300, MID), gy = L.Y(300, MID);
      if (P.spot) {
        var sx = L.X(P.spot[0], P.spot[1]), sy = L.Y(P.spot[0], P.spot[1]);
        svg.appendChild(s('line', { x1: sx, y1: sy, x2: gx, y2: gy, stroke: '#17221B', 'stroke-width': 1.6, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' }));
        if (P.out) {
          var ox = L.X(P.out[0], P.out[1]), oy = L.Y(P.out[0], P.out[1]);
          svg.appendChild(s('path', { d: 'M' + (ox - 6) + ' ' + (oy - 6) + ' L' + (ox + 6) + ' ' + (oy + 6) + ' M' + (ox - 6) + ' ' + (oy + 6) + ' L' + (ox + 6) + ' ' + (oy - 6), stroke: '#B3261E', 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
        }
        svg.appendChild(s('circle', { cx: sx, cy: sy, r: 8.5, fill: '#fff', stroke: '#17221B', 'stroke-width': 2 }));
        svg.appendChild(s('circle', { cx: sx, cy: sy, r: 3, fill: '#17221B' }));
      } else {
        svg.appendChild(s('circle', { cx: gx, cy: gy, r: 15, fill: 'none', stroke: '#17221B', 'stroke-width': 2.4 }));
      }
      drawGoals(svg, L);
      var below = P.spot && P.spot[1] < MID - 1;
      var goalLab = L.portrait ? { x: L.X(300, 5), y: gy + 17, 'text-anchor': 'start' } : { x: gx - 8, y: gy + (below ? 26 : -14), 'text-anchor': 'end' };
      goalLab['font-size'] = 12; goalLab['font-weight'] = 700; goalLab.fill = '#17221B';
      svg.appendChild(s('text', goalLab, 'Goal under attack'));
      stage.appendChild(svg);
      result.textContent = ''; result.className = 'eq-result';
      result.appendChild(el('strong', { text: P.label + ': ' + P.title + ' ' })); result.appendChild(D.createTextNode(P.text));
      $$('.eq-chip', chips).forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-id') === cur ? 'true' : 'false'); });
    }
    PENS.forEach(function (p) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-id': p.id, 'aria-pressed': 'false', text: p.label });
      b.addEventListener('click', function () { cur = p.id; draw(); });
      chips.appendChild(b);
    });
    draw();
    onResize(stage, draw);
  });
})();
