/* Wellington horse season 2027 calendar tools.
   All event data is read from the schedule tables in the article, so editing the HTML
   tables (data-* attributes) is the only step needed to change a date. */
(function () {
  'use strict';
  var D = document;
  var SEASON_START = '2026-12-27', SEASON_END = '2027-05-02', FIRST_MONDAY = '2026-12-21', WEEKS = 19;
  var PAGE_URL = 'https://wellingtonlist.com/blog/wellington-horse-show-schedule-2027-wef-dressage-polo-calendar/';
  var VENUE = {
    jump: 'Wellington International, 3400 Equestrian Club Drive',
    dress: 'Wellington International South, 14001 Gracida St.',
    polo: 'National Polo Center, 3667 120th Ave. S.'
  };
  // End a phrase with a period unless it already has one (addresses end in "St." and "S.").
  function dot(s) { return /\.$/.test(s) ? s : s + '.'; }
  var SPORT = { jump: 'Show jumping', dress: 'Dressage', polo: 'Polo' };
  var MON = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var DOW = ['Sun.', 'Mon.', 'Tue.', 'Wed.', 'Thu.', 'Fri.', 'Sat.'];
  var DOWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parse(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12)); }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function addDays(s, n) { var d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function dow(s) { return parse(s).getUTCDay(); }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
  function fmt(s) { var d = parse(s); return DOW[d.getUTCDay()] + ', ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); }
  function fmtShort(s) { var d = parse(s); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); }
  function fmtLong(s) { var d = parse(s); return DOWL[d.getUTCDay()] + ', ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); }
  function fmtRange(a, b) {
    var da = parse(a), db = parse(b);
    if (a === b) return fmtShort(a);
    if (da.getUTCMonth() === db.getUTCMonth()) return MON[da.getUTCMonth()] + ' ' + da.getUTCDate() + '-' + db.getUTCDate();
    return fmtShort(a) + ' to ' + fmtShort(b);
  }
  function time12(t) {
    if (!t) return '';
    var p = t.split(':'), h = +p[0], m = +p[1];
    return ((h % 12) || 12) + (m ? ':' + pad(m) : '') + (h < 12 ? ' a.m.' : ' p.m.');
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function todayET() {
    var q = /[?&]eqdate=(\d{4}-\d{2}-\d{2})/.exec(location.search);
    if (q) return q[1];
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  }
  function clamp(s) { return s < SEASON_START ? SEASON_START : (s > SEASON_END ? SEASON_END : s); }
  var reduceMotion = false;
  try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ---------- Read the schedule out of the page ---------- */
  var shows = [], nights = [], polo = [], tours = [];
  $$('[data-sport][data-start][data-end]').forEach(function (n) {
    var sport = n.getAttribute('data-sport');
    if (n.hasAttribute('data-tour')) {
      tours.push({ name: n.getAttribute('data-tour'), start: n.getAttribute('data-start'), end: n.getAttribute('data-end'), gauntlet: n.hasAttribute('data-gauntlet') });
      return;
    }
    var show = {
      sport: sport, name: n.getAttribute('data-name'), start: n.getAttribute('data-start'), end: n.getAttribute('data-end'),
      level: n.getAttribute('data-level') || '', top: n.hasAttribute('data-top'), pre: n.hasAttribute('data-pre'), node: n
    };
    shows.push(show);
    $$('.eq-night', n).forEach(function (e) {
      nights.push({
        sport: sport, date: e.getAttribute('data-date'), title: e.getAttribute('data-title'), time: e.getAttribute('data-time') || '',
        gates: e.getAttribute('data-gates') || '', note: e.getAttribute('data-note') || '', show: show
      });
    });
  });
  $$('[data-sport="polo"][data-date]').forEach(function (n) {
    if (n.closest('#eq-big')) return;
    polo.push({
      date: n.getAttribute('data-date'), title: n.getAttribute('data-title'), kind: n.getAttribute('data-kind'),
      field: n.getAttribute('data-field') || 'U.S. Polo Assn. Field One', top: n.hasAttribute('data-top'), final: n.hasAttribute('data-final'), node: n
    });
  });
  if (!shows.length) return;
  var today = todayET();

  function nightTag(n) {
    if (n.sport === 'dress') return 'Friday Night Stars';
    return dow(n.date) === 6 ? 'Saturday Night Lights' : 'Night class';
  }
  function nightMeta(n, withDate) {
    var bits = [];
    var when = (withDate ? fmt(n.date) + ', ' : '') + (n.time ? time12(n.time) : 'evening');
    if (n.gates) when += ' (gates ' + n.gates + ')';
    bits.push(dot(when + ' at ' + VENUE[n.sport]));
    if (n.note) bits.push(n.note);
    bits.push(n.time || n.gates ? 'Free general admission; parking is $25.' : 'Check the venue for the start time.');
    return bits.join(' ');
  }
  function showMeta(s) {
    if (s.pre) return dot(fmtRange(s.start, s.end) + ' at ' + VENUE.jump) + ' Part of the holiday series before WEF begins.';
    return dot(fmtRange(s.start, s.end)) + ' Daytime competition, ' + (s.sport === 'jump' ? 'Wednesday' : 'Thursday') + ' to Sunday, at ' + dot(VENUE[s.sport]) + ' Free general admission.';
  }
  function poloMeta(p, withDate) {
    var pre = withDate ? dot(fmt(p.date)) + ' ' : '';
    if (p.kind === 'sunday') return pre + 'Featured match on U.S. Polo Assn. Field One at 3 p.m. or 4 p.m. Ticketed. ' + dot(VENUE.polo);
    return pre + (/^Fields/.test(p.field) ? dot(p.field) + ' ' + dot(VENUE.polo) : dot(p.field + ' at the ' + VENUE.polo)) + ' Free to watch. Call the polo hotline at 561-282-5290 that morning for the time.';
  }

  /* Everything scheduled on one date, most time-specific first. */
  function eventsOn(d) {
    var out = [];
    nights.filter(function (n) { return n.date === d; }).sort(function (a, b) { return a.time < b.time ? -1 : 1; }).forEach(function (n) {
      out.push({ sport: n.sport, title: n.title, tag: nightTag(n), meta: nightMeta(n, false), cal: { date: n.date, time: n.time, title: n.title, where: VENUE[n.sport] + ', Wellington, FL 33414' } });
    });
    var poloToday = polo.filter(function (p) { return p.date === d; });
    poloToday.forEach(function (p) {
      out.push({ sport: 'polo', title: (p.kind === 'sunday' ? 'Sunday polo: ' : '') + p.title, tag: p.kind === 'sunday' ? 'Ticketed' : 'Free', meta: poloMeta(p, false), cal: { date: p.date, time: '', title: 'Polo: ' + p.title, where: VENUE.polo + ', Wellington, FL 33414' } });
    });
    shows.filter(function (s) { return s.start <= d && d <= s.end; }).forEach(function (s) {
      out.push({ sport: s.sport, title: s.name, tag: s.pre ? 'Holiday series' : s.level, meta: showMeta(s) });
    });
    if (!poloToday.length) {
      tours.filter(function (t) { return t.start <= d && d <= t.end; }).forEach(function (t) {
        out.push({ sport: 'polo', title: t.name + ' is under way', tag: 'Tournament play', meta: 'Tournament dates: ' + fmtRange(t.start, t.end) + '. Games other than the Sunday feature are free to watch at the National Polo Center. Call the polo hotline at 561-282-5290 that morning for times and fields.' });
      });
    }
    return out;
  }

  function itemNode(it, withCal) {
    var title = el('div', { 'class': 'eq-item-title' }, [it.title]);
    if (it.tag) title.appendChild(el('span', { 'class': 'eq-tag', text: it.tag }));
    var li = el('li', { 'class': 'eq-item' }, [
      el('span', { 'class': 'eq-dot ' + it.sport, title: SPORT[it.sport] }),
      title,
      el('div', { 'class': 'eq-item-meta', text: it.meta })
    ]);
    if (withCal && it.cal) li.appendChild(calLinks(it.cal, 'eq-item-links'));
    return li;
  }

  /* ---------- Calendar export (Google link + .ics file) ---------- */
  function utcStamp(date, time) {
    // Eastern time: UTC-5 until daylight saving time starts on March 14, 2027, then UTC-4.
    var p = time.split(':'), off = date >= '2027-03-14' && date < '2027-11-07' ? 4 : 5;
    var d = parse(date); d.setUTCHours(+p[0] + off, +p[1], 0, 0);
    return d;
  }
  function stamp(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function calTimes(c) {
    if (!c.time) return { start: c.date.replace(/-/g, ''), end: addDays(c.date, 1).replace(/-/g, ''), allDay: true };
    var s = utcStamp(c.date, c.time), e = new Date(s.getTime() + 3 * 3600e3);
    return { start: stamp(s), end: stamp(e), allDay: false };
  }
  function calDetails(c) {
    return (c.time ? 'Start time ' + time12(c.time) + ' Eastern. The end time is an estimate. ' : 'Featured Sunday matches start at 3 p.m. or 4 p.m. Check the ticket page for the time. ') +
      'Schedules can change, so confirm with the venue. Full season calendar: ' + PAGE_URL;
  }
  function googleUrl(c) {
    var t = calTimes(c);
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(c.title) +
      '&dates=' + t.start + '/' + t.end + '&location=' + encodeURIComponent(c.where) + '&details=' + encodeURIComponent(calDetails(c));
  }
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(line) {
    var out = [];
    while (line.length > 73) {
      var cut = 73;
      if (line.charAt(cut - 1) === '\\') cut--; // never split an escape such as "\," across lines
      out.push(line.slice(0, cut)); line = ' ' + line.slice(cut);
    }
    out.push(line);
    return out.join('\r\n');
  }
  function icsEvent(c) {
    var t = calTimes(c);
    var uid = c.date + '-' + c.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '@wellingtonlist.com';
    return [
      'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp(new Date()),
      t.allDay ? 'DTSTART;VALUE=DATE:' + t.start : 'DTSTART:' + t.start,
      t.allDay ? 'DTEND;VALUE=DATE:' + t.end : 'DTEND:' + t.end,
      fold('SUMMARY:' + icsEscape(c.title)), fold('LOCATION:' + icsEscape(c.where)), fold('DESCRIPTION:' + icsEscape(calDetails(c))),
      fold('URL:' + PAGE_URL), 'END:VEVENT'
    ].join('\r\n');
  }
  function icsFile(list) {
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wellington List//Horse Season 2027//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
      .concat(list.map(icsEvent)).concat(['END:VCALENDAR']).join('\r\n') + '\r\n';
  }
  function download(name, text) {
    try {
      var blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
      var url = URL.createObjectURL(blob), a = el('a', { href: url, download: name });
      D.body.appendChild(a); a.click(); D.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    } catch (e) {
      location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(text);
    }
  }
  function calLinks(c, cls) {
    var wrap = el('div', { 'class': cls || 'eq-cal' });
    wrap.appendChild(el('a', { href: googleUrl(c), target: '_blank', rel: 'noopener', text: 'Add to Google Calendar' }));
    var b = el('button', { type: 'button', text: 'Apple or Outlook (.ics)' });
    b.addEventListener('click', function () { download(c.date + '-wellington-horse-season.ics', icsFile([c])); });
    wrap.appendChild(b);
    return wrap;
  }
  // Exposed for automated checks of the calendar file format.
  window.eqCalendar = { eventsOn: eventsOn, icsFile: icsFile, googleUrl: googleUrl, calTimes: calTimes };

  /* ---------- 1. Date finder ---------- */
  (function finder() {
    var input = $('#eq-date'), day = $('#eq-day'), quick = $('#eq-quick'), now = $('#eq-now');
    if (!input || !day) return;

    function nextDow(from, target) { var d = from; while (dow(d) !== target) d = addDays(d, 1); return d; }
    var base = clamp(today);
    var picks = [];
    if (today >= SEASON_START && today <= SEASON_END) picks.push(['Today', today]);
    picks.push([today < SEASON_START ? 'Opening Sunday' : 'This Sunday', nextDow(base, 0)]);
    if (nextDow(base, 6) <= SEASON_END && nextDow(base, 6) >= '2027-01-09') picks.push(['This Saturday', nextDow(base, 6)]);
    if (today < '2027-01-06') picks.push(['WEF opening day', '2027-01-06']);
    if (today <= '2027-04-03') picks.push(['Rolex Grand Prix', '2027-04-03']);
    if (today <= '2027-04-18') picks.push(['U.S. Open polo final', '2027-04-18']);
    if (today > SEASON_END) picks = [['Opening Sunday', SEASON_START], ['Rolex Grand Prix', '2027-04-03'], ['U.S. Open polo final', '2027-04-18']];
    var seen = {};
    picks = picks.filter(function (p) { if (seen[p[1]]) return false; seen[p[1]] = 1; return true; });
    picks.sort(function (a, b) { return a[0] === 'Today' ? -1 : b[0] === 'Today' ? 1 : (a[1] < b[1] ? -1 : 1); });

    function render(d) {
      d = clamp(d);
      input.value = d;
      $$('.eq-chip', quick).forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-d') === d ? 'true' : 'false'); });
      var list = eventsOn(d);
      day.textContent = '';
      day.appendChild(el('div', { 'class': 'eq-weekhead' }, [
        el('h4', { text: fmtLong(d) }),
        el('span', { 'class': 'eq-item-meta', text: list.length ? plural(list.length, 'listing') : '' })
      ]));
      if (!list.length) {
        var wd = dow(d), msg = 'Nothing is listed for this date.';
        if (d >= '2027-01-06' && d <= '2027-04-04' && (wd === 1 || wd === 2)) msg = 'Nothing is listed. The festivals rest on Mondays and Tuesdays: show jumping runs Wednesday to Sunday and dressage runs Thursday to Sunday.';
        else if (d > '2027-04-04') msg = 'No horse shows are listed for this date. Polo continues with a featured match every Sunday through May 2.';
        else if (d < '2027-01-06') msg = 'Nothing is listed for this date. Polo\u2019s featured matches are on Sundays, and the Winter Equestrian Festival opens Jan. 6.';
        day.appendChild(el('div', { 'class': 'eq-empty', text: msg }));
        return;
      }
      var ul = el('ul', { 'class': 'eq-list' });
      list.forEach(function (it) { ul.appendChild(itemNode(it, true)); });
      day.appendChild(ul);
    }

    picks.forEach(function (p) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-d': p[1], 'aria-pressed': 'false', text: p[0] });
      b.addEventListener('click', function () { render(p[1]); });
      quick.appendChild(b);
    });
    input.addEventListener('change', function () { if (/^\d{4}-\d{2}-\d{2}$/.test(input.value)) render(input.value); });

    // Banner: where we are in the season right now.
    var big = '', sub = '';
    if (today < SEASON_START) {
      big = plural(daysBetween(today, SEASON_START), 'day') + ' until polo season opens';
      sub = 'First Sunday match: Dec. 27. The Winter Equestrian Festival opens Jan. 6, in ' + plural(daysBetween(today, '2027-01-06'), 'day') + '.';
    } else if (today < '2027-01-06') {
      big = plural(daysBetween(today, '2027-01-06'), 'day') + ' until WEF opens';
      sub = 'Polo season is under way, with a featured match every Sunday. The Winter Equestrian Festival opens Wednesday, Jan. 6.';
    } else if (today <= SEASON_END) {
      var mon = addDays(today, -((dow(today) + 6) % 7)), sun = addDays(mon, 6);
      var on = shows.filter(function (s) { return !s.pre && s.start <= sun && s.end >= mon; }).map(function (s) { return s.name; });
      big = on.length ? 'This week: ' + on.join(' and ') : 'This week: Sunday polo';
      var next = nights.filter(function (n) { return n.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
      var np = polo.filter(function (p) { return p.kind === 'sunday' && p.date >= today; })[0];
      sub = (next ? 'Next night class: ' + fmt(next.date) + (next.time ? ', ' + time12(next.time) : '') + ', ' + next.title + '. ' : '') +
        (np ? 'Next Sunday polo: ' + fmtShort(np.date) + ', ' + np.title + '.' : '');
    } else {
      big = 'The 2027 season has wrapped';
      sub = 'This page shows the 2027 schedule. Check back for 2028 dates.';
    }
    now.appendChild(el('span', { 'class': 'eq-now-big', text: big }));
    now.appendChild(el('span', { 'class': 'eq-now-sub', text: sub }));
    now.hidden = false;

    render(picks[0][1]);
  })();

  /* ---------- 2. Season grid ---------- */
  (function season() {
    var wrap = $('#eq-strip-wrap'), panel = $('#eq-week'), filt = $('#eq-filter');
    if (!wrap || !panel) return;
    var weeks = [];
    for (var i = 0; i < WEEKS; i++) { var m = addDays(FIRST_MONDAY, i * 7); weeks.push({ mon: m, sun: addDays(m, 6) }); }
    function overlaps(w, a, b) { return a <= w.sun && b >= w.mon; }
    var rows = ['jump', 'dress', 'polo'];
    var active = { jump: true, dress: true, polo: true };
    var sel = 0;
    weeks.forEach(function (w, i) { if (today >= w.mon && today <= w.sun) sel = i; });

    var grid = el('div', { 'class': 'eq-sg', 'aria-hidden': 'true' });
    // Month labels sit on the week that contains the first day of the month.
    var months = [];
    weeks.forEach(function (w, i) {
      var mo = parse(w.sun).getUTCMonth(), last = months[months.length - 1];
      if (last && last.mo === mo) last.span++; else months.push({ mo: mo, col: i + 2, span: 1 });
    });
    months.forEach(function (m) {
      // A one-week month (December, May) gets a label only where the columns are wide enough to hold it.
      var lab = el('div', { 'class': 'm' + (m.span === 1 ? ' solo' : ''), text: MON[m.mo].replace('.', '') });
      lab.style.gridColumn = m.col + ' / span ' + m.span;
      grid.appendChild(lab);
    });
    var cells = [];
    rows.forEach(function (sp, r) {
      var lab = el('div', { 'class': 'lab' }, [el('span', { 'class': 'eq-dot ' + sp }), sp === 'jump' ? 'Jumping' : SPORT[sp]]);
      lab.style.gridRow = String(r + 2); lab.style.gridColumn = '1';
      grid.appendChild(lab);
      weeks.forEach(function (w, i) {
        var has = false, top = false;
        if (sp === 'polo') {
          polo.forEach(function (p) { if (p.date >= w.mon && p.date <= w.sun) has = true; });
          tours.forEach(function (t) { if (t.gauntlet && overlaps(w, t.start, t.end)) top = true; });
        } else {
          shows.forEach(function (s) { if (s.sport === sp && !s.pre && overlaps(w, s.start, s.end)) { has = true; if (s.top) top = true; } });
        }
        var c = el('div', { 'class': 'c' + (has ? ' ' + sp : '') + (top ? ' top' : ''), 'data-w': String(i), 'data-s': sp });
        c.style.gridRow = String(r + 2); c.style.gridColumn = String(i + 2);
        grid.appendChild(c); cells.push(c);
      });
    });
    weeks.forEach(function (w, i) {
      var t = el('div', { 'class': 't' + (today >= w.mon && today <= w.sun ? ' now' : ''), 'data-w': String(i) });
      t.style.gridColumn = String(i + 2);
      grid.appendChild(t);
    });
    grid.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-w]') : null;
      if (t) select(+t.getAttribute('data-w'), true);
    });
    wrap.appendChild(grid);

    var prev = el('button', { type: 'button', 'class': 'eq-btn ghost small', text: 'Previous' });
    var next = el('button', { type: 'button', 'class': 'eq-btn ghost small', text: 'Next' });
    var slider = el('input', { type: 'range', min: '0', max: String(WEEKS - 1), step: '1', value: String(sel), 'aria-label': 'Week of the season' });
    prev.addEventListener('click', function () { select(sel - 1, true); });
    next.addEventListener('click', function () { select(sel + 1, true); });
    slider.addEventListener('input', function () { select(+slider.value, false); });
    wrap.appendChild(el('div', { 'class': 'eq-scrub' }, [prev, slider, next]));
    wrap.appendChild(el('ul', { 'class': 'eq-sgkey' }, [
      el('li', null, [el('i'), 'Regular week']),
      el('li', null, [el('i', { 'class': 'top' }), 'Headline week: five-star jumping, CDI5* or World Cup dressage, Gauntlet of Polo'])
    ]));

    [['all', 'All sports'], ['jump', 'Show jumping'], ['dress', 'Dressage'], ['polo', 'Polo']].forEach(function (f) {
      var b = el('button', { type: 'button', 'class': 'eq-chip', 'data-f': f[0], 'aria-pressed': f[0] === 'all' ? 'true' : 'false' },
        [f[0] === 'all' ? null : el('span', { 'class': 'eq-dot ' + f[0] }), f[1]]);
      b.addEventListener('click', function () {
        rows.forEach(function (sp) { active[sp] = f[0] === 'all' || f[0] === sp; });
        $$('.eq-chip', filt).forEach(function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
        cells.forEach(function (c) { c.classList.toggle('off', !active[c.getAttribute('data-s')]); });
        select(sel, false);
      });
      filt.appendChild(b);
    });

    function weekItems(w) {
      var items = [];
      shows.forEach(function (s) {
        if (!active[s.sport] || !overlaps(w, s.start, s.end)) return;
        items.push({ key: s.start + '1', it: { sport: s.sport, title: s.name, tag: s.pre ? 'Holiday series' : s.level, meta: showMeta(s) } });
      });
      nights.forEach(function (n) {
        if (!active[n.sport] || n.date < w.mon || n.date > w.sun) return;
        items.push({ key: n.date + '2', it: { sport: n.sport, title: n.title, tag: nightTag(n), meta: nightMeta(n, true) } });
      });
      polo.forEach(function (p) {
        if (!active.polo || p.date < w.mon || p.date > w.sun) return;
        items.push({ key: p.date + '3', it: { sport: 'polo', title: (p.kind === 'sunday' ? 'Sunday polo: ' : '') + p.title, tag: p.kind === 'sunday' ? 'Ticketed' : 'Free', meta: poloMeta(p, true) } });
      });
      items.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
      return items.map(function (x) { return x.it; });
    }
    function select(i, moveSlider) {
      sel = Math.max(0, Math.min(WEEKS - 1, i));
      var w = weeks[sel];
      if (moveSlider !== false || +slider.value !== sel) slider.value = String(sel);
      slider.setAttribute('aria-valuetext', 'Week of ' + fmtRange(w.mon, w.sun));
      prev.disabled = sel === 0; next.disabled = sel === WEEKS - 1;
      cells.forEach(function (c) { c.classList.toggle('sel', +c.getAttribute('data-w') === sel); });
      panel.textContent = '';
      var head = el('div', { 'class': 'eq-weekhead' }, [el('h4', { text: 'Week of ' + fmtRange(w.mon, w.sun) + ', ' + parse(w.sun).getUTCFullYear() })]);
      if (today >= w.mon && today <= w.sun) head.appendChild(el('span', { 'class': 'eq-tag', text: 'This week' }));
      panel.appendChild(head);
      var items = weekItems(w);
      if (!items.length) { panel.appendChild(el('div', { 'class': 'eq-empty', text: 'Nothing is listed this week for the sports you have selected.' })); return; }
      var ul = el('ul', { 'class': 'eq-list' });
      items.forEach(function (it) { ul.appendChild(itemNode(it, false)); });
      panel.appendChild(ul);
    }
    select(sel, true);
  })();

  /* ---------- 3. Calendar links on the big-dates list ---------- */
  (function bigDates() {
    var list = $('#eq-big');
    if (!list) return;
    var all = [];
    $$('li[data-date]', list).forEach(function (li) {
      var c = { date: li.getAttribute('data-date'), time: li.getAttribute('data-time') || '', title: li.getAttribute('data-title'), where: li.getAttribute('data-where') };
      all.push(c);
      li.appendChild(calLinks(c, 'eq-cal'));
    });
    var box = el('p', { 'class': 'eq-calall' });
    var b = el('button', { type: 'button', text: 'Add all ' + all.length + ' dates to my calendar (.ics)' });
    b.addEventListener('click', function () { download('wellington-horse-season-2027.ics', icsFile(all)); });
    box.appendChild(b);
    list.parentNode.insertBefore(box, list);
  })();

  /* ---------- 4. Highlight this week in the schedule tables ---------- */
  (function mark() {
    if (today < FIRST_MONDAY || today > SEASON_END) return;
    var mon = addDays(today, -((dow(today) + 6) % 7)), sun = addDays(mon, 6);
    shows.forEach(function (s) { if (s.node.tagName === 'TR' && s.start <= sun && s.end >= mon) s.node.classList.add('eq-thisweek'); });
    polo.forEach(function (p) { if (p.date >= mon && p.date <= sun) p.node.classList.add('eq-thisweek'); });
  })();

  /* ---------- 5. Economic impact chart ---------- */
  (function impact() {
    var host = $('#eq-impact-chart'), table = $('#eq-impact-data');
    if (!host || !table) return;
    var data = $$('tr[data-year]', table).map(function (r) { return { year: r.getAttribute('data-year'), v: +r.getAttribute('data-value') }; });
    if (!data.length) return;
    var NS = 'http://www.w3.org/2000/svg';
    function s(tag, attrs, text) { var n = D.createElementNS(NS, tag), k; for (k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; return n; }
    var tip = el('div', { 'class': 'eq-tip', hidden: '' });
    var grown = reduceMotion;
    function money(v) { return '$' + v + ' million'; }
    function draw() {
      var W = Math.max(280, host.clientWidth || 640), H = 250, padL = 54, padR = 14, padT = 26, padB = 30;
      var max = 700, plotW = W - padL - padR, plotH = H - padT - padB, band = plotW / data.length, bw = Math.min(24, band * 0.5);
      host.textContent = '';
      var svg = s('svg', { 'class': 'eq-chart', viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'Bar chart of the Winter Equestrian Festival\u2019s reported economic impact by year, from $279 million in 2022 to $607.3 million in 2026.' });
      [0, 200, 400, 600].forEach(function (t) {
        var y = padT + plotH - (t / max) * plotH;
        svg.appendChild(s('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: t === 0 ? '#9FB0A5' : '#E3EAE5', 'stroke-width': 1 }));
        svg.appendChild(s('text', { x: padL - 8, y: y + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#55665B' }, t === 0 ? '0' : '$' + t + 'M'));
      });
      data.forEach(function (d, i) {
        var cx = padL + band * i + band / 2, h = (d.v / max) * plotH, y = padT + plotH - h, r = 4;
        var g = s('g', { 'class': 'col', tabindex: '0', role: 'img', 'aria-label': d.year + ': ' + money(d.v) });
        var path = s('path', { 'class': 'bar', d: 'M' + (cx - bw / 2) + ' ' + (y + h) + ' V' + (y + r) + ' Q' + (cx - bw / 2) + ' ' + y + ' ' + (cx - bw / 2 + r) + ' ' + y + ' H' + (cx + bw / 2 - r) + ' Q' + (cx + bw / 2) + ' ' + y + ' ' + (cx + bw / 2) + ' ' + (y + r) + ' V' + (y + h) + ' Z' });
        if (!grown) {
          path.style.transformBox = 'fill-box'; path.style.transformOrigin = '50% 100%'; path.style.transform = 'scaleY(0)';
          path.style.transition = 'transform .7s cubic-bezier(.2,.7,.2,1) ' + (i * 0.08) + 's';
        }
        g.appendChild(path);
        g.appendChild(s('rect', { 'class': 'barhit', x: cx - band / 2, y: padT, width: band, height: plotH }));
        if (i === 0 || i === data.length - 1) g.appendChild(s('text', { x: cx, y: y - 8, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: '#17221B' }, '$' + d.v + 'M'));
        svg.appendChild(g);
        svg.appendChild(s('text', { x: cx, y: H - 9, 'text-anchor': 'middle', 'font-size': 13, fill: '#55665B' }, d.year));
        function show() {
          tip.textContent = '';
          tip.appendChild(el('b', { text: money(d.v) }));
          tip.appendChild(D.createTextNode(d.year));
          tip.style.left = cx + 'px'; tip.style.top = (y - 10) + 'px'; tip.hidden = false; g.classList.add('on');
        }
        function hide() { tip.hidden = true; g.classList.remove('on'); }
        g.addEventListener('pointerenter', show); g.addEventListener('pointerleave', hide);
        g.addEventListener('focus', show); g.addEventListener('blur', hide);
      });
      host.appendChild(svg); host.appendChild(tip);
      if (!grown) grow();
    }
    function grow() {
      var start = function () { grown = true; $$('.bar', host).forEach(function (p) { p.style.transform = 'scaleY(1)'; }); };
      if (!('IntersectionObserver' in window)) { start(); return; }
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); requestAnimationFrame(function () { requestAnimationFrame(start); }); } }); }, { threshold: 0.35 });
      io.observe(host);
    }
    draw();
    var det = table.closest('details'); if (det) det.open = false;
    var lastW = host.clientWidth, timer;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { if (host.clientWidth !== lastW) { lastW = host.clientWidth; draw(); } }, 150); });
  })();
})();
