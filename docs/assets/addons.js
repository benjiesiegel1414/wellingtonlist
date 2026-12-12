/* Wellington List add-ons: "open now" badges, the map, the month calendar, deal day filters and the Best of Wellington ballot.
   Loaded on every page after main.js. It only adds things; it does not change how existing pages work. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var escH = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); };
  var me = document.currentScript, V = me && me.src.indexOf("v=") > -1 ? me.src.split("v=")[1] : "1";

  // ---------- Wellington local time ----------
  var DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  function nowET() {
    try {
      var parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
      var o = {}; parts.forEach(function (p) { o[p.type] = p.value; });
      return { d: DAYS.indexOf(o.weekday.slice(0, 2)), m: (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10) };
    } catch (e) { var n = new Date(); return { d: n.getDay(), m: n.getHours() * 60 + n.getMinutes() }; }
  }
  // openingHours strings look like "Mo-Fr 09:00-17:00" or "Fr,Sa 11:00-02:00".
  function daySet(spec) {
    var out = [];
    spec.split(",").forEach(function (part) {
      var ab = part.trim().split("-"), a = DAYS.indexOf(ab[0]), b = ab.length > 1 ? DAYS.indexOf(ab[1]) : a;
      if (a < 0 || b < 0) return;
      for (var i = a; ; i = (i + 1) % 7) { out.push(i); if (i === b) break; }
    });
    return out;
  }
  // Returns {open:true, until:"9 PM"} / {open:false} / null when the hours cannot be read.
  function status(hours, now) {
    if (!hours || !hours.length) return null;
    var ok = false, res = { open: false };
    hours.forEach(function (line) {
      var m = /^([A-Za-z,\- ]+?)\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(String(line).trim());
      if (!m) return;
      ok = true;
      var days = daySet(m[1]), s = +m[2] * 60 + +m[3], e = +m[4] * 60 + +m[5];
      if (e === 0 && s === 0) e = 1440;
      var until = null;
      if (e > s) { if (days.indexOf(now.d) > -1 && now.m >= s && now.m < e) until = e; }
      else { // runs past midnight
        if (days.indexOf(now.d) > -1 && now.m >= s) until = e + 1440;
        else if (days.indexOf((now.d + 6) % 7) > -1 && now.m < e) until = e;
      }
      if (until !== null) {
        var allDay = (e - s >= 1439) || (s === 0 && e === 1440);
        var t = until % 1440, h = Math.floor(t / 60), mm = t % 60;
        res = { open: true, until: allDay ? "" : ((h % 12) || 12) + (mm ? ":" + (mm < 10 ? "0" : "") + mm : "") + (h < 12 ? " AM" : " PM"), left: until - now.m };
      }
    });
    return ok ? res : null;
  }
  function badge(st) {
    if (!st) return "";
    if (!st.open) return '<span class="ax-open ax-closed">Closed now</span>';
    return '<span class="ax-open">' + (st.until ? (st.left <= 60 ? "Closes at " + st.until : "Open until " + st.until) : "Open 24 hours") + "</span>";
  }

  var DATA = null, waiting = [];
  function load(cb) {
    if (DATA) return cb(DATA);
    waiting.push(cb);
    if (waiting.length > 1) return;
    fetch("/assets/addons-data.json?v=" + V).then(function (r) { return r.json(); }).then(function (d) {
      DATA = d; var w = waiting; waiting = []; w.forEach(function (fn) { fn(d); });
    }).catch(function () { waiting = []; });
  }
  var slugOf = function (href) { var m = /\/places\/([^\/?#]+)\/?/.exec(href || ""); return m ? m[1] : ""; };

  // ---------- Open now on listing cards ----------
  var cards = $$("article.listing");
  if (cards.length) load(function (d) {
    var now = nowET(), nOpen = 0, nKnown = 0;
    cards.forEach(function (c) {
      var a = $("h3 a, .h4 a", c), p = a && d[slugOf(a.getAttribute("href"))];
      if (!p) return;
      var st = status(p.h, now);
      if (!st) return;
      nKnown++;
      if (st.open) { nOpen++; c.classList.add("ax-is-open"); }
      var h = $("h3, .h4", c);
      if (h && !$(".ax-open", c)) h.insertAdjacentHTML("afterend", badge(st));
    });
    // An extra "Open now" switch on directory pages. It sits beside the existing filters and leaves them alone.
    var grid = $("[data-filter-grid]"), note = $("#count-note");
    if (grid && note && nKnown >= 5) {
      var lab = document.createElement("label");
      lab.className = "ax-toggle ax-opentoggle";
      lab.innerHTML = '<input type="checkbox"> Open now <span style="font-weight:500;color:var(--muted)">(' + nOpen + ")</span>";
      note.parentNode.insertBefore(lab, note);
      lab.querySelector("input").addEventListener("change", function () {
        grid.classList.toggle("ax-open-only", this.checked);
        if (window.gtag) gtag("event", "open_now_filter", { on: this.checked ? 1 : 0 });
      });
    }
  });

  // ---------- Open now on a place page ----------
  var pageSlug = /^\/places\/[^\/]+\/?$/.test(location.pathname) ? slugOf(location.pathname) : "";
  if (pageSlug) load(function (d) {
    var p = d[pageSlug]; if (!p) return;
    var h2 = $$(".pl-section h2").filter(function (h) { return /^hours$/i.test(h.textContent.trim()); })[0];
    var st = status(p.h, nowET());
    if (h2 && st) h2.insertAdjacentHTML("beforeend", badge(st));
    if (h2 && p.ll) h2.parentNode.insertAdjacentHTML("beforeend", '<p class="ax-maplink"><a href="/map/?p=' + encodeURIComponent(pageSlug) + '">See ' + escH(p.n) + " on the Wellington map</a></p>");
  });

  // ---------- Map ----------
  var mapEl = $("#ax-map");
  if (mapEl) {
    var boot = function () {
      if (!window.L) return setTimeout(boot, 120);
      load(function (d) {
        var L = window.L, now = nowET();
        var map = L.map(mapEl, { scrollWheelZoom: false }).setView([26.6585, -80.2414], 13);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
        map.on("click", function () { map.scrollWheelZoom.enable(); });
        var layer = L.layerGroup().addTo(map), list = $("#ax-maplist"), count = $("#ax-map-count");
        var items = Object.keys(d).filter(function (s) { return d[s].ll; }).map(function (s) { var p = d[s]; return { s: s, p: p, st: status(p.h, now), k: (p.n + " " + p.t + " " + (p.a || "")).toLowerCase() }; })
          .sort(function (a, b) { return a.p.n.localeCompare(b.p.n); });
        var state = { cat: "", q: "", open: false }, markers = {};
        var pop = function (it) { return '<div class="ax-pop"><b>' + escH(it.p.n) + "</b><span>" + escH(it.p.t) + (it.p.a ? " &middot; " + escH(it.p.a) : "") + "</span>" + badge(it.st) + ' <a href="/places/' + it.s + '/">View listing</a></div>'; };
        var draw = function (fit) {
          layer.clearLayers(); markers = {};
          var shown = items.filter(function (it) { return (!state.cat || it.p.c === state.cat) && (!state.q || it.k.indexOf(state.q) > -1) && (!state.open || (it.st && it.st.open)); });
          var pts = [];
          shown.forEach(function (it) {
            var icon = L.divIcon({ className: "", html: '<div class="ax-pin' + (it.st ? (it.st.open ? " ax-pin-open" : " ax-pin-closed") : "") + '"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
            markers[it.s] = L.marker(it.p.ll, { icon: icon, title: it.p.n }).bindPopup(pop(it)).addTo(layer);
            pts.push(it.p.ll);
          });
          list.innerHTML = shown.length ? shown.slice(0, 150).map(function (it) { return '<li data-s="' + it.s + '"><b>' + escH(it.p.n) + "</b><span>" + escH(it.p.t) + (it.p.a ? " &middot; " + escH(it.p.a) : "") + "</span> " + badge(it.st) + "</li>"; }).join("") + (shown.length > 150 ? '<li class="ax-empty">Showing the first 150. Search or pick a category to narrow it down.</li>' : "")
            : '<li class="ax-empty">Nothing matches. Try another category, or switch off Open now.</li>';
          count.textContent = shown.length + (shown.length === 1 ? " place" : " places") + (state.open ? " open now" : "");
          if (fit && pts.length) {
            // keep the view on Wellington: far-away providers that serve the village stay on the map but do not set the zoom
            var near = pts.filter(function (ll) { return Math.abs(ll[0] - 26.6585) < 0.085 && Math.abs(ll[1] + 80.2414) < 0.095; });
            if (!state.cat && !state.q && !state.open) map.setView([26.6585, -80.2414], 13);
            else map.fitBounds(near.length ? near : pts, { padding: [30, 30], maxZoom: 16 });
          }
        };
        var focus = function (s) { var m = markers[s]; if (!m) return; map.setView(m.getLatLng(), Math.max(map.getZoom(), 16)); m.openPopup(); $$("li", list).forEach(function (li) { li.classList.toggle("ax-on", li.dataset.s === s); }); };
        list.addEventListener("click", function (e) { var li = e.target.closest("li[data-s]"); if (li) { focus(li.dataset.s); if (window.innerWidth < 980) mapEl.scrollIntoView({ block: "center" }); } });
        $$("#ax-map-cats button").forEach(function (b) { b.addEventListener("click", function () { state.cat = b.dataset.c; $$("#ax-map-cats button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); draw(true); }); });
        $("#ax-map-q").addEventListener("input", function () { state.q = this.value.trim().toLowerCase(); draw(true); });
        $("#ax-map-open").addEventListener("change", function () { state.open = this.checked; draw(true); });
        var qs = new URLSearchParams(location.search);
        if (qs.get("cat")) { state.cat = qs.get("cat"); $$("#ax-map-cats button").forEach(function (x) { x.setAttribute("aria-pressed", x.dataset.c === state.cat); }); }
        if (qs.get("open") === "1") { state.open = true; $("#ax-map-open").checked = true; }
        draw(true);
        if (qs.get("p") && markers[qs.get("p")]) focus(qs.get("p"));
      });
    };
    boot();
  }

  // ---------- Month calendar ----------
  var cal = $("#ax-cal");
  if (cal) {
    var evs = JSON.parse($("#ax-cal-data").textContent);
    var grid = $("#ax-cal-grid"), title = $("#ax-cal-title"), dayBox = $("#ax-cal-day");
    var start = cal.dataset.start.split("-"), y0 = +start[0], m0 = +start[1] - 1, nMonths = +cal.dataset.months, cur = 0, catF = "";
    var today = (function () { try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date()); } catch (e) { return cal.dataset.today; } })();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var cls = function (c) { return "ax-c-" + c.split(" ")[0].toLowerCase(); };
    var onDay = function (iso) { return evs.filter(function (e) { return e.s <= iso && e.e >= iso && (!catF || e.c === catF); }).sort(function (a, b) { return (a.sp - b.sp) || a.t.localeCompare(b.t); }); };
    var showDay = function (iso) {
      var list = onDay(iso);
      $$(".ax-day", grid).forEach(function (b) { b.classList.toggle("ax-sel", b.dataset.d === iso); });
      if (!list.length) { dayBox.innerHTML = ""; return; }
      var d = new Date(iso + "T12:00:00Z");
      dayBox.innerHTML = "<h3>" + d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) + "</h3><ul>" + list.map(function (e) {
        return '<li><i class="ax-tag ax-t-' + e.c.split(" ")[0].toLowerCase() + '">' + escH(e.c) + '</i> <a href="' + escH(e.u) + '">' + escH(e.t) + "</a><span>" + escH(e.w) + (e.v ? " &middot; " + escH(e.v) : "") + "</span></li>";
      }).join("") + "</ul>";
    };
    var render = function () {
      var first = new Date(Date.UTC(y0, m0 + cur, 1, 12)), y = first.getUTCFullYear(), m = first.getUTCMonth();
      title.textContent = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
      var lead = first.getUTCDay(), dim = new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
      var html = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(function (d) { return '<div class="ax-dow">' + d + "</div>"; }).join("");
      for (var i = 0; i < lead; i++) html += '<div class="ax-day ax-out"></div>';
      for (var d = 1; d <= dim; d++) {
        var iso = y + "-" + pad(m + 1) + "-" + pad(d), list = onDay(iso);
        var single = list.filter(function (e) { return !e.sp; }), spans = list.length - single.length;
        var chips = single.slice(0, 3).map(function (e) { return '<span class="ax-ev ' + cls(e.c) + '">' + escH(e.t) + "</span>"; }).join("") + (single.length > 3 ? '<span class="ax-morecount">+' + (single.length - 3) + " more</span>" : "") + (spans ? '<span class="ax-morecount">' + spans + " ongoing</span>" : "");
        var dots = '<span class="ax-dots">' + (single.length ? single : list.slice(0, 1)).slice(0, 4).map(function (e) { return '<i class="' + cls(e.c) + '"></i>'; }).join("") + "</span>";
        html += "<" + (list.length ? 'button type="button"' : "div") + ' class="ax-day' + (list.length ? " ax-has" : "") + (iso === today ? " ax-today" : "") + (iso < today ? " ax-past" : "") + '" data-d="' + iso + '"' + (list.length ? ' aria-label="' + d + ", " + list.length + (list.length === 1 ? " event" : " events") + '"' : "") + '><span class="ax-dn">' + d + "</span>" + chips + dots + "</" + (list.length ? "button" : "div") + ">";
      }
      var tail = (7 - ((lead + dim) % 7)) % 7;
      for (var j = 0; j < tail; j++) html += '<div class="ax-day ax-out"></div>';
      grid.innerHTML = html;
      $("#ax-prev").disabled = cur === 0; $("#ax-next").disabled = cur === nMonths - 1;
      dayBox.innerHTML = "";
      var key = y + "-" + pad(m + 1);
      if (today.slice(0, 7) === key && onDay(today).length) showDay(today);
    };
    grid.addEventListener("click", function (e) { var b = e.target.closest(".ax-has"); if (b) showDay(b.dataset.d); });
    $("#ax-prev").addEventListener("click", function () { if (cur > 0) { cur--; render(); } });
    $("#ax-next").addEventListener("click", function () { if (cur < nMonths - 1) { cur++; render(); } });
    $$("#ax-cal-filters button").forEach(function (b) {
      b.addEventListener("click", function () {
        catF = b.dataset.c;
        $$("#ax-cal-filters button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
        render();
        $$(".ax-evlist li").forEach(function (li) { li.hidden = !!catF && li.dataset.cat !== catF; });
        $$(".ax-month").forEach(function (s) { s.hidden = !$$("li", s).some(function (li) { return !li.hidden; }); });
      });
    });
    // open on the month that holds today, when it is in range
    var diff = (+today.slice(0, 4) - y0) * 12 + (+today.slice(5, 7) - 1 - m0);
    if (diff > 0 && diff < nMonths) cur = diff;
    render();
  }

  // ---------- Deals: day filter ----------
  var dayBtns = $$("#ax-deal-days button");
  if (dayBtns.length) {
    var applyDay = function (val) {
      var day = val === "today" ? String(nowET().d) : val;
      $$(".ax-dsec").forEach(function (sec) {
        var any = false;
        $$(".ax-deal", sec).forEach(function (c) {
          var days = c.dataset.days ? c.dataset.days.split(",") : [];
          // deals with no day in their description run on unknown days: show them unless a day is picked
          var ok = day === "" || days.indexOf(day) > -1;
          c.hidden = !ok; if (ok) any = true;
          c.classList.toggle("ax-today", val === "today" && ok);
        });
        var none = $(".ax-none", sec); if (none) none.hidden = any;
      });
      dayBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.d === val); });
    };
    dayBtns.forEach(function (b) { b.addEventListener("click", function () { applyDay(b.dataset.d); if (window.gtag) gtag("event", "deals_day_filter", { day: b.dataset.d || "any" }); }); });
  }

  // ---------- Best of Wellington: one ballot per browser, at least one pick ----------
  var ballot = $("#ax-ballot");
  if (ballot) {
    var key = "wl-" + (ballot.dataset.once || "vote"), st = $(".status", ballot);
    var voted = function () { try { return localStorage.getItem(key); } catch (e) { return null; } };
    var thanks = function () {
      var box = document.createElement("div");
      box.className = "ax-voted";
      box.innerHTML = "<strong>Your ballot is in. Thank you for voting.</strong><p>One ballot per person keeps the results fair. Share this page with a neighbor so they can vote too.</p>";
      ballot.parentNode.replaceChild(box, ballot);
    };
    if (voted()) thanks();
    else document.addEventListener("submit", function (e) {
      if (e.target !== ballot) return;
      var picks = $$("input[list]", ballot).filter(function (i) { return i.value.trim(); }).length;
      if (!picks) { e.preventDefault(); e.stopPropagation(); if (st) st.textContent = "Pick a favorite in at least one category first."; return; }
      try { localStorage.setItem(key, String(Date.now())); } catch (err) {}
      if (window.gtag) gtag("event", "best_of_vote", { picks: picks });
    }, true);
    var emb = $("#ax-embed");
    if (emb) emb.addEventListener("focus", function () { emb.select(); });
  }
})();
