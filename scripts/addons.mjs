// WellingtonList.com add-ons: events calendar, map + "open now", openings and closings, Best of Wellington,
// neighborhood guides, deals and the resident guide. Everything here is additive: it reads the same data as
// scripts/build.mjs (places, events, posts) plus src/data/addons.json and src/data/geo.json, and writes extra pages.
import fs from "node:fs";
import path from "node:path";

// Links shown in the footer and the home page "Explore" block (used by build.mjs).
export const ADDON_LINKS = [
  ["/events/calendar/", "Events calendar", "Every event, polo Sunday and resident deadline by month"],
  ["/map/", "Map and open now", "See what is open right now, on a map"],
  ["/deals/", "Deals and happy hours", "Happy hours, kids-eat-free nights and weekly specials"],
  ["/openings-closings/", "Openings and closings", "What just opened, what is coming and what closed"],
  ["/neighborhoods/", "Neighborhood guides", "Olympia, Versailles, Palm Beach Polo and more"],
  ["/resident-guide/", "Resident guide", "Trash days, permits, taxes, schools and who to call"],
  ["/best-of-wellington/", "Best of Wellington", "Vote for your favorite local businesses"]
];

export function buildAddons(ctx) {
  const { places, events, posts, CATS, catLabel, layout, add, write, pageHead, crumbsLD, esc, listingCard, postCard, sponsor, newsletter, fmtDate, SITE, SRC, OUT, BUILD_DATE } = ctx;
  const read = (p) => fs.readFileSync(path.join(SRC, p), "utf8");
  const DATA = JSON.parse(read("data/addons.json"));
  let GEO = {}; try { GEO = JSON.parse(read("data/geo.json")); } catch (e) {}
  const CSS = ""; // add-on styles ship inside /assets/site.css
  const postBy = Object.fromEntries(posts.map(p => [p.slug, p]));
  const placeBy = Object.fromEntries(places.map(p => [p.slug, p]));
  const iso = (d) => d.toISOString().slice(0, 10);
  const D = (s) => new Date(s + "T12:00:00Z");
  const long = (s) => D(s).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const short = (s) => D(s).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const postLink = (slug, text) => postBy[slug] ? `<a href="/blog/${slug}/">${text || esc(postBy[slug].h1)}</a>` : "";
  const more = (title, links) => `<section class="ax-more"><h2>${title}</h2><div class="ax-cards">${links.map(([h, t, d]) => `<a class="ax-card" href="${h}"><b>${t}</b><span>${d}</span></a>`).join("")}</div></section>`;
  const others = (self) => more("More ways to use Wellington List", ADDON_LINKS.filter(l => l[0] !== self));
  const km = (a, b) => { const R = 6371, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const miles = (k) => (k * 0.621371).toFixed(1);
  const isOpenPlace = (p) => p.cat !== "coming-soon" && !/^(permanently closed|closed|coming soon|under construction|signed for|announced for|temporarily closed)/i.test(p.status || "");

  // ---------- Shared data file for the map and the "open now" badges ----------
  {
    const idx = {};
    for (const p of places) {
      if (!isOpenPlace(p)) continue;
      const o = { n: p.name, c: p.cat, t: p.type };
      if (p.area) o.a = p.area;
      if (Array.isArray(p.openingHours) && p.openingHours.length) o.h = p.openingHours;
      if (GEO[p.slug]) o.ll = GEO[p.slug];
      idx[p.slug] = o;
    }
    fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
    fs.writeFileSync(path.join(OUT, "assets/addons-data.json"), JSON.stringify(idx));
  }

  // ---------- 1. Events calendar (month view) ----------
  {
    const items = [];
    for (const e of events) items.push({ title: e.title, start: e.start, end: e.end || e.start, cat: e.cat || "Community", time: e.dateNote || "", venue: e.venue, venueSlug: e.venueSlug, desc: e.desc, url: e.url || "/events/#" + e.slug, span: !!(e.end && (D(e.end) - D(e.start)) / 864e5 > 3) });
    for (const x of DATA.calendarExtras) {
      const url = x.post && postBy[x.post] ? `/blog/${x.post}/` : "/events/";
      if (x.weekly !== undefined) {
        for (let d = D(x.from); d <= D(x.to); d = new Date(d.getTime() + 864e5)) if (d.getUTCDay() === x.weekly && iso(d) >= BUILD_DATE) items.push({ title: x.title, start: iso(d), end: iso(d), cat: x.cat, time: x.time, venue: x.venue, venueSlug: x.venueSlug, desc: x.desc, url, weekly: true });
      } else if ((x.end || x.start) >= BUILD_DATE) items.push({ title: x.title, start: x.start, end: x.end || x.start, cat: x.cat, time: x.time || "", venue: x.venue, venueSlug: x.venueSlug, desc: x.desc, url, span: !!x.span || (D(x.end || x.start) - D(x.start)) / 864e5 > 3 });
    }
    for (const x of DATA.residentDates) if ((x.end || x.start) >= BUILD_DATE) items.push({ title: x.title, start: x.start, end: x.end || x.start, cat: "Resident dates", time: "", venue: "", desc: x.desc, url: x.post && postBy[x.post] ? `/blog/${x.post}/` : "/resident-guide/", span: (D(x.end || x.start) - D(x.start)) / 864e5 > 3 });
    items.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const cats = ["Community", "Family", "Equestrian", "Resident dates", "Nearby"].filter(c => items.some(i => i.cat === c));
    const first = D(BUILD_DATE.slice(0, 8) + "01"), months = [];
    for (let i = 0; i < 6; i++) months.push(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1, 12)));
    const monthName = (d) => d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    const whenText = (i) => i.time || (i.start === i.end ? long(i.start) : `${short(i.start)} to ${short(i.end)}, ${i.end.slice(0, 4)}`);
    const upcoming = items.filter(i => !i.weekly && !i.span);
    const listByMonth = months.map(m => {
      const key = iso(m).slice(0, 7);
      const inM = items.filter(i => !i.weekly && (i.start.slice(0, 7) === key || (i.start.slice(0, 7) < key && i.end.slice(0, 7) >= key && i.span)));
      const weekly = items.filter(i => i.weekly && i.start.slice(0, 7) === key);
      if (!inM.length && !weekly.length) return "";
      const wk = Object.values(weekly.reduce((o, i) => ((o[i.title] = o[i.title] || { i, n: 0 }).n++, o), {}));
      return `<section class="ax-month" id="m-${key}"><h3>${monthName(m)}</h3><ul class="ax-evlist">${inM.map(i => `<li data-cat="${esc(i.cat)}"><div class="ax-evd"><b>${i.start.slice(0, 7) === key ? D(i.start).getUTCDate() : "All"}</b><small>${i.start.slice(0, 7) === key ? D(i.start).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }) : "month"}</small></div><div><span class="ax-tag ax-t-${esc(i.cat.split(" ")[0].toLowerCase())}">${esc(i.cat)}</span><h4><a href="${esc(i.url)}">${esc(i.title)}</a></h4><div class="ax-when">${esc(whenText(i))}${i.venue ? " &middot; " + (i.venueSlug && placeBy[i.venueSlug] ? `<a href="/places/${i.venueSlug}/">${esc(i.venue)}</a>` : esc(i.venue)) : ""}</div><p>${esc(i.desc)}</p></div></li>`).join("")}${wk.map(({ i, n }) => `<li data-cat="${esc(i.cat)}"><div class="ax-evd"><b>${n}x</b><small>${D(i.start).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}s</small></div><div><span class="ax-tag ax-t-${esc(i.cat.split(" ")[0].toLowerCase())}">${esc(i.cat)}</span><h4><a href="${esc(i.url)}">${esc(i.title)}</a></h4><div class="ax-when">Every ${D(i.start).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} this month &middot; ${esc(i.time)}</div><p>${esc(i.desc)}</p></div></li>`).join("")}</ul></section>`;
    }).join("");
    const crumbs = [["Home", "/"], ["Events", "/events/"], ["Calendar", "/events/calendar/"]];
    const body = pageHead(crumbs, "Wellington Events Calendar", "Every event we track in and around Wellington, month by month: community events, family activities, the equestrian season, nearby outings and the dates residents need to know.",
      `<div class="head-stats"><span><b>${upcoming.length}</b> dated events</span><span><b>${months.length}</b> months</span><span>Free to submit</span></div>`) + `${CSS}<div class="wrap">${sponsor()}</div>
<section class="wrap ax-page">
  <div class="prose"><p>This is the month view of the <a href="/events/">Wellington events list</a>. It adds the weekly events that repeat through the season, like Sunday polo, plus the deadlines that matter if you live here: property tax discounts, the homestead exemption, school breaks and trash holidays. Everything comes from our guides and the organizers' own announcements. Dates and times can change, so open the linked guide or check with the host before you go.</p></div>
  <div class="ax-filters" id="ax-cal-filters" role="group" aria-label="Filter events"><button aria-pressed="true" data-c="">All</button>${cats.map(c => `<button aria-pressed="false" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>
  <div class="ax-cal" id="ax-cal" data-start="${iso(months[0]).slice(0, 7)}" data-months="${months.length}" data-today="${BUILD_DATE}">
    <div class="ax-cal-bar"><button type="button" id="ax-prev" aria-label="Previous month">&larr;</button><h2 id="ax-cal-title">${monthName(months[0])}</h2><button type="button" id="ax-next" aria-label="Next month">&rarr;</button></div>
    <div class="ax-cal-grid" id="ax-cal-grid" aria-live="polite"></div>
    <div class="ax-cal-day" id="ax-cal-day"></div>
  </div>
  <script type="application/json" id="ax-cal-data">${JSON.stringify(items.map(i => ({ t: i.title, s: i.start, e: i.end, c: i.cat, w: whenText(i), v: i.venue || "", u: i.url, sp: i.span ? 1 : 0 }))).replace(/</g, "\\u003c")}</script>
  <h2 class="ax-h2">All upcoming events, by month</h2>
  ${listByMonth}
  <div class="claim" style="margin-top:32px">Hosting something in Wellington? <a href="/submit-event/">Submit your event</a> and we will add it to the calendar for free.</div>
  ${others("/events/calendar/")}
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
    add("/events/calendar/", layout({ title: "Wellington, FL Events Calendar by Month: Events, Polo Sundays and Resident Deadlines", description: `A month-by-month calendar for Wellington, Florida: ${upcoming.length} upcoming events, Sunday polo, the equestrian season, nearby outings and resident deadlines for taxes, schools and trash.`, urlPath: "/events/calendar/", body, jsonld: [crumbsLD(crumbs)] }), "0.8");
  }

  // ---------- 2. Map and open now ----------
  {
    const crumbs = [["Home", "/"], ["Directory", "/directory/"], ["Map", "/map/"]];
    const mapped = places.filter(p => isOpenPlace(p) && GEO[p.slug]).length, withHours = places.filter(p => isOpenPlace(p) && Array.isArray(p.openingHours) && p.openingHours.length).length;
    const cats = CATS.filter(c => c.id !== "coming-soon" && places.some(p => p.cat === c.id && GEO[p.slug]));
    const body = pageHead(crumbs, "Wellington Map: What's Open Now", "Every business and place in the Wellington List directory on one map. Filter by category, or switch on Open now to see what is open at this moment.",
      `<div class="head-stats"><span><b>${mapped}</b> places mapped</span><span><b>${withHours}</b> with hours</span></div>`) + `${CSS}
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<section class="wrap ax-page">
  <div class="ax-maptools">
    <input type="search" id="ax-map-q" placeholder="Search by name or type" aria-label="Search the map">
    <label class="ax-toggle"><input type="checkbox" id="ax-map-open"> Open now</label>
    <span id="ax-map-count" role="status"></span>
  </div>
  <p class="ax-legend"><span><i class="ax-pin ax-pin-open"></i>Open now</span><span><i class="ax-pin ax-pin-closed"></i>Closed now</span><span><i class="ax-pin"></i>Hours not listed</span></p>
  <div class="ax-filters" id="ax-map-cats" role="group" aria-label="Filter by category"><button aria-pressed="true" data-c="">All</button>${cats.map(c => `<button aria-pressed="false" data-c="${c.id}">${c.label}</button>`).join("")}</div>
  <div class="ax-mapwrap"><div id="ax-map" role="application" aria-label="Map of Wellington businesses and places"></div><ol class="ax-maplist" id="ax-maplist"></ol></div>
  <p class="small" style="margin-top:12px">Pin locations are approximate and based on each listing's street address. Open now uses the hours on each listing in Wellington's local time; hours can change on holidays and in season, so call ahead. Places without a street address, and mobile businesses that come to you, are not on the map but are in the <a href="/directory/">full directory</a>.</p>
  ${others("/map/")}
</section>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin="" defer></script>`;
    write("map/index.html", layout({ title: "Wellington, FL Map: Businesses, Restaurants and What's Open Now | Wellington List", description: "An interactive map of Wellington, Florida businesses, restaurants, parks and services, with an Open now filter.", urlPath: "/map/", body, jsonld: [crumbsLD(crumbs)], noindex: true }));
  }

  // ---------- 3. Deals and happy hours (built from listing details) ----------
  {
    const KINDS = [
      ["featured", "From Featured businesses", /$^/],
      ["happy", "Happy hours", /happy hour|social hour|wine o'clock/i],
      ["kids", "Kids eat free", /kids eat free/i],
      ["nights", "Weekly nights and live music", /taco tuesday|trivia|mariachi|ladies night|live music|poker night|fish and chips friday|car show/i],
      ["lunch", "Lunch specials", /lunch special/i],
      ["discount", "Local discounts", /senior citizen discount|senior discount|discounts? for (military|seniors?|senior citizens)|book a free consultation/i]
    ];
    const SHORT = { "happy hour": "Happy hour", "social hour": "Social hour", "wine o'clock": "Wine O'Clock happy hour", "kids eat free": "Kids eat free", "taco tuesday": "Taco Tuesday", trivia: "Trivia night", mariachi: "Mariachi night", "ladies night": "Ladies night", "live music": "Live music", "poker night": "Poker night", "fish and chips friday": "Fish and Chips Friday", "car show": "Car show", "lunch special": "Lunch specials", "senior citizen discount": "Senior discount", "senior discount": "Senior discount", "book a free consultation": "Free consultation for new patients" };
    const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const HAS_WHEN = /\d|daily|every day|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekday|weekend/i;
    const dayOf = (t) => { const x = t.toLowerCase(); if (/daily|every day/.test(x)) return [0, 1, 2, 3, 4, 5, 6]; if (/weekday|monday to friday|mon-fri|monday through friday/.test(x)) return [1, 2, 3, 4, 5]; if (/tuesday through saturday|tuesday to saturday|tue-sat/.test(x)) return [2, 3, 4, 5, 6]; if (/weekend/.test(x)) return [0, 6]; return DAYS.map((n, i) => new RegExp("\\b" + n + "s?\\b", "i").test(t) ? i : -1).filter(i => i >= 0); };
    const trim = (t) => /[ap]\.m\.$/.test(t) ? t : t.replace(/\.$/, "");
    const deals = [];
    for (const p of places) {
      if (!isOpenPlace(p)) continue;
      const arr = (v) => Array.isArray(v) ? v : v ? [v] : [];
      const lines = [...arr(p.tips), ...arr(p.offerings)].map(String);
      // paid Featured listings can enter their own deal text on the setup form
      if (p.premium && p.deals) { const t = String(p.deals).trim().slice(0, 240); deals.push({ id: "featured", p, label: t.length <= 90 ? trim(t) : "Current offer", detail: t.length <= 90 ? "" : t, days: dayOf(t), timed: true }); }
      const sentences = [p.desc, p.about].filter(Boolean).join(" ").split(/(?<=[.!?])\s+/);
      for (const [id, , rx] of KINDS.slice(1)) {
        const tips = lines.filter(l => rx.test(l) && l.length <= 70).sort((a, b) => (HAS_WHEN.test(b) ? 1 : 0) - (HAS_WHEN.test(a) ? 1 : 0) || a.length - b.length);
        const sent = [...new Set([...lines.filter(l => rx.test(l) && l.length > 70), ...sentences.filter(x => rx.test(x) && x.length < 280)])].sort((a, b) => (/\d/.test(b) ? 1 : 0) - (/\d/.test(a) ? 1 : 0));
        if (!tips.length && !sent.length) continue;
        const kw = ((tips[0] || sent[0]).match(rx) || [""])[0].toLowerCase();
        const label = tips[0] ? trim(tips[0]) : SHORT[kw] || (/discount/.test(kw) ? "Discounts for military, first responders and seniors" : kw.charAt(0).toUpperCase() + kw.slice(1));
        const detail = sent[0] || "";
        // days: from the short label when it names them; from the sentence only where the wording is about this offer
        let days = dayOf(label);
        if (!days.length && detail && (id === "happy" || id === "lunch")) { const clause = detail.split(/,| and (?=it |the |there )/).find(c => rx.test(c)) || detail; days = dayOf(clause); }
        deals.push({ id, p, label, detail: detail && detail !== label ? detail : "", days, timed: /\d/.test(label + detail) });
      }
    }
    const byKind = KINDS.map(([id, label]) => [id, label, deals.filter(d => d.id === id).sort((a, b) => (b.timed ? 1 : 0) - (a.timed ? 1 : 0) || a.p.name.localeCompare(b.p.name))]).filter(k => k[2].length);
    const card = (d) => `<article class="ax-deal" data-days="${d.days.join(",")}"><div class="ax-deal-top"><span>${esc(d.p.type)}</span><span>${esc(d.p.area || "Wellington")}</span></div><h3><a href="/places/${d.p.slug}/">${esc(d.p.name)}</a></h3><p class="ax-deal-l">${esc(d.label)}</p>${d.detail ? `<p>${esc(d.detail)}</p>` : ""}<div class="ax-deal-f">${d.p.phone ? `<a href="tel:${d.p.phone.replace(/[^0-9+]/g, "")}">${esc(d.p.phone)}</a>` : "<span></span>"}<a href="/places/${d.p.slug}/">Details</a></div></article>`;
    const crumbs = [["Home", "/"], ["Deals", "/deals/"]];
    const nPlaces = new Set(deals.map(d => d.p.slug)).size;
    const faq = [
      ["Where can I find happy hour in Wellington, FL?", `Wellington List tracks ${byKind.find(k => k[0] === "happy") ? byKind.find(k => k[0] === "happy")[2].length : 0} restaurants and bars with a regular happy hour, including the times each one publishes. Use the day buttons to see what is running today.`],
      ["Which Wellington restaurants have kids eat free nights?", byKind.find(k => k[0] === "kids") ? `${byKind.find(k => k[0] === "kids")[2].map(d => d.p.name).join(", ")} ${byKind.find(k => k[0] === "kids")[2].length === 1 ? "is" : "are"} listed with a kids eat free offer. Offers can change, so confirm with the restaurant.` : "We add kids eat free offers as restaurants confirm them. Use the form on this page to tell us about one."],
      ["How do I add my business's deal?", "Use the Submit a deal form on this page. It is free. We check that the business is local and the offer is current before it appears."]
    ];
    const body = pageHead(crumbs, "Wellington Deals, Happy Hours and Weekly Specials", "Happy hours, kids-eat-free nights, trivia, live music and local discounts at Wellington restaurants and businesses.",
      `<div class="head-stats"><span><b>${deals.length}</b> offers</span><span><b>${nPlaces}</b> local businesses</span><span>Free to list</span></div>`) + `${CSS}<div class="wrap">${sponsor()}</div>
<section class="wrap ax-page">
  <div class="prose"><p>Looking for a happy hour in Wellington tonight, or a place where kids eat free? This page collects the recurring offers we have confirmed on our listings, so you can see them in one place. For the full write-up of the best spots, see our guide to <a href="/blog/best-happy-hours-wellington-fl/">the best happy hours in Wellington</a> and our list of <a href="/blog/best-kid-friendly-restaurants-wellington-fl/">kid-friendly restaurants</a>. No business paid to be here. Times and offers can change, especially around holidays, so call before you go.</p></div>
  <div class="ax-filters" id="ax-deal-days" role="group" aria-label="Filter by day"><button aria-pressed="true" data-d="">Any day</button><button aria-pressed="false" data-d="today">Today</button>${DAYS.map((n, i) => `<button aria-pressed="false" data-d="${i}">${n.slice(0, 3)}</button>`).join("")}</div>
  ${byKind.map(([id, label, list]) => `<section class="ax-dsec" id="${id}"><div class="sec-head"><h2>${label}</h2><span>${list.length} ${list.length === 1 ? "place" : "places"}</span></div><div class="ax-deals">${list.map(card).join("")}</div><p class="ax-none" hidden>Nothing listed for that day yet.</p></section>`).join("")}
  <section class="ax-form" id="submit-deal"><h2>Submit a deal</h2><p>Own or manage a Wellington business? Tell us about your happy hour, weekly special or local discount and we will add it for free.</p>
    <form class="form" data-wl-form="Deals" data-success="Thanks! We will check the details and add your deal, usually within a day or two.">
      <div class="row"><label>Business name<input name="business_name" required maxlength="120"></label><label>Your email <span class="hint">Not published</span><input name="email" type="email" required maxlength="160" autocomplete="email"></label></div>
      <label>The deal <span class="hint">What it is, which days and what time</span><textarea name="deal" required maxlength="600"></textarea></label>
      <span class="hp"><label>Leave blank<input name="website_url_hp" tabindex="-1" autocomplete="off"></label></span><button class="btn btn-primary" type="submit">Send it</button><div class="status" role="status"></div></form></section>
  <section class="prose" style="margin-top:32px"><h2>Frequently asked questions</h2>${faq.map(([q, a]) => `<h3 style="font-size:17px;margin:16px 0 4px">${esc(q)}</h3><p>${esc(a)}</p>`).join("")}</section>
  ${others("/deals/")}
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
    add("/deals/", layout({ title: "Wellington, FL Deals and Happy Hours: Kids Eat Free, Trivia Nights and Specials", description: `${deals.length} recurring deals at ${nPlaces} Wellington, Florida businesses: happy hour times, kids eat free nights, trivia and live music, lunch specials and local discounts.`, urlPath: "/deals/", body,
      jsonld: [crumbsLD(crumbs), { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] }), "0.8");
  }

  // ---------- 4. Openings and closings ----------
  {
    const rows = DATA.openings.map(o => ({ ...o }));
    const seen = new Set(rows.map(r => r.place).filter(Boolean));
    for (const p of places) {
      if (seen.has(p.slug)) continue;
      const s = p.status || "";
      let status = "";
      if (/^(coming soon|signed for|announced for)/i.test(s) || (p.cat === "coming-soon" && !/under construction/i.test(s))) status = "soon";
      if (/^under construction/i.test(s)) status = "build";
      if (/^temporarily closed/i.test(s)) status = "paused";
      if (/^(permanently closed|closed)/i.test(s)) status = "closed";
      if (/^open now/i.test(s)) status = "open";
      if (!status) continue;
      if (p.slug === "wingrove-academy") continue; // replaced by the Pine Crest announcement (see addons.json)
      rows.push({ status, title: p.name.replace(/\s*\((coming soon|coming 2028|opening 2028)\)/i, ""), place: p.slug, text: s || p.desc, when: "" });
    }
    const GROUPS = [["open", "Recently opened", "New places that are open now."], ["soon", "Coming soon", "Signed, announced or getting close. Opening dates are the business's own targets and often slip."], ["build", "Planned and under construction", "Bigger projects that will change how Wellington looks over the next few years."], ["paused", "Temporarily closed", "Closed for now, with a reopening expected."], ["closed", "Closed", "Places that have shut their doors."]];
    const item = (r) => { const pl = r.place && placeBy[r.place], po = r.post && postBy[r.post]; const href = po ? `/blog/${r.post}/` : pl ? `/places/${r.place}/` : ""; return `<li class="ax-oc ax-oc-${r.status}"><div><h3>${href ? `<a href="${href}">${esc(r.title)}</a>` : esc(r.title)}</h3>${r.when ? `<span class="ax-ocw">${esc(r.when)}</span>` : ""}<p>${esc(r.text)}</p><p class="ax-ocl">${po ? `<a href="/blog/${r.post}/">Read our coverage</a>` : ""}${po && pl ? " &middot; " : ""}${pl ? `<a href="/places/${r.place}/">Listing${pl.area ? ", " + esc(pl.area) : ""}</a>` : ""}</p></div></li>`; };
    const crumbs = [["Home", "/"], ["Openings and closings", "/openings-closings/"]];
    const count = (s) => rows.filter(r => r.status === s).length;
    const dev = posts.filter(p => p.category === "Development").slice(0, 6);
    const body = pageHead(crumbs, "Wellington Openings and Closings", "A running list of what just opened in Wellington, what is coming soon, what is under construction and what has closed.",
      `<div class="head-stats"><span><b>${count("open")}</b> recently opened</span><span><b>${count("soon")}</b> coming soon</span><span><b>${count("build")}</b> in the works</span><span><b>${count("closed") + count("paused")}</b> closed</span></div>`) + `${CSS}<div class="wrap">${sponsor()}</div>
<section class="wrap ax-page">
  <div class="prose"><p>New restaurants, stores and projects are the news Wellington residents ask about most, so we keep this tracker up to date as things change. Each entry links to our coverage or to the place's listing, where you will find the address, hours and sources. Opening dates come from the businesses, permits and local reporting, and they move, so treat them as targets. Last updated ${fmtDate(BUILD_DATE)}.</p></div>
  <nav class="ax-jump" aria-label="Jump to">${GROUPS.filter(g => count(g[0])).map(g => `<a href="#${g[0]}">${g[1]} <b>${count(g[0])}</b></a>`).join("")}</nav>
  ${GROUPS.filter(g => count(g[0])).map(([id, label, sub]) => `<section class="ax-ocsec" id="${id}"><h2>${label}</h2><p class="ax-sub">${sub}</p><ul class="ax-oclist">${rows.filter(r => r.status === id).map(item).join("")}</ul></section>`).join("")}
  <div class="claim" style="margin-top:28px">Know about an opening or closing we missed? <a href="/contact/">Tell us</a>, or <a href="/add-your-business/">add a new business</a> to the directory for free.</div>
  ${dev.length ? `<section style="margin-top:36px"><div class="sec-head"><h2>Development news</h2><a href="/blog/">All news</a></div><div class="post-grid ax-postgrid">${dev.map(postCard).join("")}</div></section>` : ""}
  ${others("/openings-closings/")}
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
    add("/openings-closings/", layout({ title: "Wellington, FL Openings and Closings: New Restaurants, Stores and What's Coming", description: `What just opened, what is coming soon and what closed in Wellington, Florida: ${count("open")} new openings, ${count("soon")} coming soon and ${count("build")} projects in the works.`, urlPath: "/openings-closings/", body, jsonld: [crumbsLD(crumbs)] }), "0.8");
  }

  // ---------- 5. Neighborhood guides ----------
  {
    const N = DATA.neighborhoods;
    const near = (n, cats, k = 6, type = null) => !n.ll ? [] : places.filter(p => isOpenPlace(p) && GEO[p.slug] && cats.includes(p.cat) && (!type || type.test(p.type))).map(p => [p, km(n.ll, GEO[p.slug])]).sort((a, b) => a[1] - b[1]).slice(0, k);
    const nearList = (title, list) => list.length ? `<section class="ax-near"><h3>${title}</h3><ul>${list.map(([p, k]) => `<li><a href="/places/${p.slug}/">${esc(p.name)}</a><span>${esc(p.type)} &middot; about ${miles(k)} mi</span></li>`).join("")}</ul></section>` : "";
    const hubCrumbs = [["Home", "/"], ["Neighborhoods", "/neighborhoods/"]];
    for (const n of N) {
      const url = `/neighborhoods/${n.slug}/`, crumbs = [...hubCrumbs, [n.name, url]];
      const facts = [["Type", n.type], ["Location", n.where], ["Homes", n.homes], ["Built", n.built], ["Gated", n.gated], ["Amenities", n.amenities]].filter(f => f[1]);
      const lists = [nearList("Closest restaurants", near(n, ["restaurants"], 6)), nearList("Parks and things to do", near(n, ["parks", "things-to-do"], 5)), nearList("Schools nearby", near(n, ["schools"], 5)), nearList("Health care nearby", near(n, ["health"], 5, /hospital|urgent|pediatric|pharmac/i)), nearList("Shopping nearby", near(n, ["shopping"], 4))].join("");
      const faq = [[`Is ${n.name} a gated community?`, n.gated ? `${n.gated}.` : "Check with the community association for current access details."], n.homes ? [`How many homes are in ${n.name}?`, `${n.homes}${n.built ? ". " + n.built : ""}.`] : null, [`Where is ${n.name} in Wellington?`, `${n.where}.`]].filter(Boolean);
      const body = pageHead(crumbs, `${esc(n.name)}, Wellington FL: Neighborhood Guide`, esc(n.type) + ". " + esc(n.where) + ".") + `${CSS}<div class="wrap">${sponsor()}</div>
<section class="wrap ax-page ax-nb">
  <div class="ax-nbgrid"><div>
    <div class="prose"><p>${esc(n.blurb)}</p></div>
    <dl class="ax-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    ${/55\+/.test(n.type) ? "" : n.schools ? `<div class="prose"><h2>Schools</h2><p>${esc(n.schools)} Our <a href="/blog/schools-in-wellington-fl-guide/">Wellington schools guide</a> has state grades and choice programs for every school in the village.</p></div>` : `<div class="prose"><h2>Schools</h2><p>School zones depend on the exact address. Look up any address with the School District of Palm Beach County, and see our <a href="/blog/schools-in-wellington-fl-guide/">Wellington schools guide</a> for state grades and choice programs.</p></div>`}
    ${lists ? `<h2 class="ax-h2">What's near ${esc(n.name)}</h2><p class="ax-sub">Straight-line distances from the neighborhood to places in the Wellington List directory. Driving distances are longer.</p><div class="ax-nears">${lists}</div>` : ""}
    <div class="prose" style="margin-top:26px"><h2>Good to know before you move</h2><ul><li>Most Wellington neighborhoods have a homeowners association. Ask for the current fees, rules and any pending assessments before you buy or rent.</li><li>Check the address in our guides to <a href="/blog/wellington-fl-zip-codes/">Wellington ZIP codes</a> and <a href="/blog/wellington-flood-zones-flood-insurance-guide/">flood zones and flood insurance</a>.</li><li>Read <a href="/blog/living-in-wellington-fl-pros-cons/">the honest pros and cons of living in Wellington</a>, including winter traffic during equestrian season.</li><li>New to the village? The <a href="/resident-guide/">resident guide</a> covers trash days, water, permits and who to call.</li></ul>
    <h2>Frequently asked questions</h2>${faq.map(([q, a]) => `<h3 style="font-size:17px;margin:16px 0 4px">${esc(q)}</h3><p>${esc(a)}</p>`).join("")}
    <h2>Sources</h2><ul>${n.sources.map(([t, u]) => `<li><a href="${esc(u)}" rel="noopener nofollow" target="_blank">${esc(t)}</a></li>`).join("")}</ul><p class="small">Home counts, builders and amenities come from the sources above and can change. Wellington List is not a real estate brokerage and this is not real estate advice. Checked December 2026.</p></div>
  </div><aside><div class="ax-side"><h2>More neighborhoods</h2><ul>${N.filter(x => x !== n).map(x => `<li><a href="/neighborhoods/${x.slug}/">${esc(x.name)}</a><span>${esc(x.type)}</span></li>`).join("")}</ul><a class="ax-btn" href="/services/real-estate-agents/">Find a local real estate agent</a></div></aside></div>
  ${others("/neighborhoods/")}
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
      add(url, layout({ title: `${n.name}, Wellington FL: Neighborhood Guide, Homes, Schools and What's Nearby`, description: `${n.name} in Wellington, Florida: ${n.type.toLowerCase()}. ${n.homes ? n.homes + ". " : ""}Location, amenities, schools and the closest restaurants, parks and services.`.slice(0, 300), urlPath: url, body,
        jsonld: [crumbsLD(crumbs), { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] }), "0.7");
    }
    const areaCounts = Object.entries(places.filter(isOpenPlace).reduce((o, p) => { if (p.area && p.area !== "Wellington" && !/nearby|serves|regional|\d{5}/i.test(p.area)) o[p.area] = (o[p.area] || 0) + 1; return o; }, {})).filter(a => a[1] >= 4).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const body = pageHead(hubCrumbs, "Wellington, FL Neighborhood Guides", "Where Wellington's best-known communities are, what they are like and what is close by, from guard-gated Olympia and Versailles to the fly-in Aero Club.",
      `<div class="head-stats"><span><b>${N.length}</b> neighborhoods</span><span><b>3</b> ZIP codes</span></div>`) + `${CSS}<div class="wrap">${sponsor()}</div>
<section class="wrap ax-page">
  <div class="prose"><p>Wellington is a village of neighborhoods. Most were built around lakes, canals and golf courses, many are gated, and each has its own feel, from equestrian estates near the showgrounds to family communities next to the mall and the hospital. These guides cover the basics for the communities people ask about most: where each one is, how many homes it has, who built it, what amenities come with it and what is nearby. They are a starting point, not real estate advice. For the bigger picture, read <a href="/blog/living-in-wellington-fl-pros-cons/">the honest pros and cons of living in Wellington</a> and our guide to <a href="/blog/wellington-fl-zip-codes/">Wellington's three ZIP codes</a>.</p></div>
  <div class="ax-nbcards">${N.map(n => `<a class="ax-nbcard" href="/neighborhoods/${n.slug}/"><span>${esc(n.type)}</span><b>${esc(n.name)}</b><p>${esc(n.where)}.</p>${n.homes ? `<em>${esc(n.homes)}</em>` : ""}</a>`).join("")}</div>
  <h2 class="ax-h2">Shopping and dining districts</h2><p class="ax-sub">The parts of town where Wellington's restaurants, shops and services cluster, with the number of places we list in each.</p>
  <div class="ax-areas">${areaCounts.map(([a, c]) => `<a href="/directory/?q=${encodeURIComponent(a)}"><b>${esc(a)}</b><span>${c} places</span></a>`).join("")}</div>
  <div class="prose" style="margin-top:30px"><h2>Choosing a Wellington neighborhood</h2><ul><li><strong>Gated or not.</strong> Guard-gated communities like Olympia, Versailles, Grand Isles and Black Diamond come with amenities and higher HOA fees. Sugar Pond Manor is one of the few large neighborhoods with no HOA at all.</li><li><strong>East or west.</strong> The east side along State Road 7 is closest to the mall, the hospital and the turnpike. The west side, around Binks Forest and the Aero Club, is quieter and closer to Southern Boulevard.</li><li><strong>Horses.</strong> If you ride, the communities around South Shore Boulevard and Pierson Road put you closest to Wellington International and the polo fields. Our <a href="/equestrian/">equestrian guide</a> explains the season.</li><li><strong>Schools.</strong> Zoning is by address, not by neighborhood name. Start with the <a href="/blog/schools-in-wellington-fl-guide/">Wellington schools guide</a>.</li></ul></div>
  <div class="claim" style="margin-top:28px">Live in one of these neighborhoods and see something to fix or add? <a href="/contact/">Tell us</a>.</div>
  ${others("/neighborhoods/")}
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
    add("/neighborhoods/", layout({ title: "Wellington, FL Neighborhoods: Guides to Olympia, Versailles, Palm Beach Polo and More", description: `Guides to ${N.length} Wellington, Florida neighborhoods: where each is, how many homes, gated or not, amenities, schools and what is nearby.`, urlPath: "/neighborhoods/", body, jsonld: [crumbsLD(hubCrumbs), { "@context": "https://schema.org", "@type": "ItemList", name: "Wellington neighborhoods", itemListElement: N.map((n, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/neighborhoods/${n.slug}/`, name: n.name })) }] }), "0.8");
  }

  // ---------- 6. Resident guide ----------
  {
    const SECTIONS = [
      ["trash", "Trash, recycling and yard waste", ["wellington-trash-recycling-bulk-pickup-guide", "wellington-hazardous-waste-electronics-paint-battery-drop-off", "wellington-tree-trimming-season-rules-storm-debris", "wellington-water-trash-rate-increases-2026"]],
      ["water", "Water, utilities and flooding", ["wellington-water-utility-guide-boil-water-notice", "wellington-water-meter-replacement-water-bill-guide", "wellington-flood-zones-flood-insurance-guide", "wellington-fl-flooding-drainage-november-2026", "wellington-mosquito-control-spraying-guide"]],
      ["report", "Report a problem and who to call", ["who-to-call-in-wellington-fl-phone-numbers-report-problem", "wellington-seeclickfix-app-replaces-gowellington-report-problems", "report-animal-cruelty-wellington-palm-beach-county-hotline"]],
      ["permits", "Permits, code and home rules", ["wellington-building-permits-guide-fees-exemptions", "wellington-hedge-fence-rules-code-compliance-guide", "wellington-business-tax-receipt-home-business-guide", "home-based-business-rules-wellington-florida-law", "wellington-e-bike-rules-age-15-safety-or-overreach"]],
      ["taxes", "Property taxes and homestead", ["wellington-property-tax-bill-explained-discount-deadlines", "palm-beach-county-homestead-exemption-how-to-file", "florida-amendment-3-passed-homestead-exemption-palm-beach-county"]],
      ["schools", "Schools and kids", ["schools-in-wellington-fl-guide", "palm-beach-county-school-choice-2027-28-wellington", "private-christian-catholic-schools-wellington-fl", "wellington-school-zone-camera-hours-by-school-pay-contest", "youth-sports-leagues-wellington-fl", "wellington-holiday-break-camps-2026"]],
      ["health", "Health and emergencies", ["hospitals-urgent-care-wellington-fl", "wellington-regional-medical-center-guide", "er-at-westlake-emergency-room-guide", "24-hour-pharmacies-wellington-fl", "emergency-24-hour-dentists-wellington-fl", "24-hour-emergency-vets-wellington-fl", "fire-stations-wellington-fl-palm-beach-county-fire-rescue"]],
      ["gov", "Government and voting", ["who-represents-wellington-after-2026-election", "why-wellington-didnt-lower-tax-rate-amendment-3", "early-voting-locations-near-wellington-2026"]],
      ["rec", "Parks, programs and the library", ["best-parks-wellington-fl", "wellington-aquatics-center-hours-prices-guide", "wellington-community-center-rentals-prices", "wellington-senior-adult-classes-free-programs", "wellington-branch-library-guide", "pickleball-tennis-courts-wellington-fl"]],
      ["new", "New to Wellington", ["living-in-wellington-fl-pros-cons", "wellington-fl-zip-codes", "grocery-stores-wellington-fl-publix-trader-joes-aldi", "wellington-fl-history-flying-cow-ranch-to-village", "wellington-equestrian-preserve-explained-bridle-trails-rules"]]
    ].map(([id, label, slugs]) => [id, label, slugs.map(s => postBy[s]).filter(Boolean)]).filter(s => s[2].length);
    const quick = [["wellington-trash-recycling-bulk-pickup-guide", 0], ["who-to-call-in-wellington-fl-phone-numbers-report-problem", 0], ["who-to-call-in-wellington-fl-phone-numbers-report-problem", 1], ["wellington-water-utility-guide-boil-water-notice", 0], ["wellington-building-permits-guide-fees-exemptions", 0], ["wellington-tree-trimming-season-rules-storm-debris", 0], ["wellington-flood-zones-flood-insurance-guide", 0], ["hospitals-urgent-care-wellington-fl", 0]].map(([s, i]) => postBy[s] && postBy[s].faq && postBy[s].faq[i] ? { ...postBy[s].faq[i], slug: s } : null).filter(Boolean);
    const dates = DATA.residentDates.filter(d => (d.end || d.start) >= BUILD_DATE).slice(0, 10);
    const crumbs = [["Home", "/"], ["Resident guide", "/resident-guide/"]];
    const nGuides = new Set(SECTIONS.flatMap(s => s[2].map(p => p.slug))).size;
    const body = pageHead(crumbs, "Wellington Resident Guide", "The practical side of living in Wellington, in one place: trash days, water, permits, property taxes, schools, who to call and the dates you should not miss.",
      `<div class="head-stats"><span><b>${nGuides}</b> guides</span><span><b>${dates.length}</b> upcoming deadlines</span></div>`) + `${CSS}<div class="wrap">${sponsor()}</div>
<section class="wrap ax-page">
  <div class="prose"><p>Wellington List is independent and is not the Village of Wellington, but we spend a lot of time reading village, county and school district documents so you do not have to. This page pulls our how-to guides together by topic. Each quick answer below comes from one of those guides, where you will find the details and the official sources.</p></div>
  <nav class="ax-jump" aria-label="Jump to">${SECTIONS.map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}</nav>
  <h2 class="ax-h2">Quick answers</h2>
  <div class="ax-qa">${quick.map(q => `<details><summary>${esc(q.q)}</summary><p>${esc(q.a)} <a href="/blog/${q.slug}/">Read the full guide</a>.</p></details>`).join("")}</div>
  ${dates.length ? `<h2 class="ax-h2">Dates residents should know</h2><ul class="ax-dates">${dates.map(d => `<li><div class="ax-evd"><b>${D(d.start).getUTCDate()}</b><small>${D(d.start).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</small></div><div><h3>${postBy[d.post] ? `<a href="/blog/${d.post}/">${esc(d.title)}</a>` : esc(d.title)}</h3><div class="ax-when">${d.end && d.end !== d.start ? `${short(d.start)} to ${short(d.end)}, ${d.end.slice(0, 4)}` : long(d.start)}</div><p>${esc(d.desc)}</p></div></li>`).join("")}</ul><p class="ax-sub">See these on the <a href="/events/calendar/">month-by-month calendar</a>.</p>` : ""}
  ${SECTIONS.map(([id, label, list]) => `<section class="ax-rsec" id="${id}"><h2>${label}</h2><ul class="ax-guides">${list.map(p => `<li><a href="/blog/${p.slug}/"><b>${esc(p.h1)}</b><span>${esc(p.description)}</span></a></li>`).join("")}</ul></section>`).join("")}
  <div class="claim" style="margin-top:28px">Is there a question about living in Wellington we have not answered? <a href="/contact/">Ask us</a> and we will look into it.</div>
  ${others("/resident-guide/")}
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
    add("/resident-guide/", layout({ title: "Wellington, FL Resident Guide: Trash Days, Permits, Taxes, Schools and Who to Call", description: `A practical guide to living in Wellington, Florida: ${nGuides} how-to guides on trash pickup, water, building permits, property taxes, schools and village services, plus upcoming resident deadlines.`, urlPath: "/resident-guide/", body,
      jsonld: [crumbsLD(crumbs), { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: quick.map(q => ({ "@type": "Question", name: q.q, acceptedAnswer: { "@type": "Answer", text: q.a } })) }] }), "0.8");
  }

  // ---------- 7. Best of Wellington (reader voting) ----------
  {
    const A = DATA.awards;
    const pick = (cats, rx) => places.filter(p => isOpenPlace(p) && cats.includes(p.cat) && (!rx || rx.test(p.type + " " + (p.cuisine || "")))).map(p => p.name).sort((a, b) => a.localeCompare(b));
    const CATSV = [
      ["Eat and drink", [["Best restaurant", pick(["restaurants"])], ["Best breakfast or brunch", pick(["restaurants"], /breakfast|brunch|cafe|bakery/i)], ["Best pizza", pick(["restaurants"], /pizza|italian/i)], ["Best Mexican or Latin", pick(["restaurants"], /mexican|latin|taco|argentin|cuban|peruvian/i)], ["Best sushi or Asian", pick(["restaurants"], /sushi|asian|thai|chinese|japanese|ramen/i)], ["Best burger", pick(["restaurants"], /burger|american|pub|tavern|grill/i)], ["Best coffee shop", pick(["restaurants"], /coffee/i)], ["Best dessert or ice cream", pick(["restaurants"], /ice cream|dessert|bakery|custard|yogurt/i)], ["Best happy hour", pick(["restaurants"])]]],
      ["Home and services", [["Best plumber", pick(["home"], /plumb/i)], ["Best AC company", pick(["home"], /\bac\b|air cond/i)], ["Best pool service", pick(["home"], /pool/i)], ["Best landscaping or tree service", pick(["home"], /landscap|lawn|tree/i)], ["Best roofer", pick(["home"], /roof/i)], ["Best real estate agent", pick(["realestate"])], ["Best auto repair", pick(["services", "home"], /auto/i)]]],
      ["Health, fitness and beauty", [["Best dentist", pick(["health"], /dent|orthodont/i)], ["Best pediatrician", pick(["health"], /pediatric/i)], ["Best veterinarian", pick(["pets", "equestrian"], /veterin|animal|vet\b/i)], ["Best gym or fitness studio", pick(["fitness"])], ["Best hair salon", pick(["beauty"], /hair|salon/i)], ["Best nail salon", pick(["beauty"], /nail/i)], ["Best med spa", pick(["beauty"], /med spa|medical spa/i)]]],
      ["Around town", [["Best park", pick(["parks"])], ["Best thing to do with kids", pick(["things-to-do", "parks"])], ["Best place to shop", pick(["shopping"])]]]
    ].map(([g, list]) => [g, list.filter(c => c[1].length >= 2)]).filter(g => g[1].length);
    const nCats = CATSV.reduce((n, g) => n + g[1].length, 0);
    const crumbs = [["Home", "/"], ["Best of Wellington", "/best-of-wellington/"]];
    const closes = fmtDate(A.closes);
    const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240" role="img" aria-label="Vote for us: Best of Wellington ${A.year}"><circle cx="120" cy="120" r="116" fill="#1D5631"/><circle cx="120" cy="120" r="102" fill="none" stroke="#c9a227" stroke-width="3"/><text x="120" y="78" text-anchor="middle" font-family="Georgia,serif" font-size="20" fill="#f3e7c0" letter-spacing="3">VOTE FOR US</text><text x="120" y="122" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#fff">Best of</text><text x="120" y="158" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#fff">Wellington</text><text x="120" y="194" text-anchor="middle" font-family="Georgia,serif" font-size="22" fill="#c9a227">${A.year}</text></svg>`;
    fs.writeFileSync(path.join(OUT, "assets/best-of-wellington-badge.svg"), badge);
    const embed = `<a href="${SITE}/best-of-wellington/"><img src="${SITE}/assets/best-of-wellington-badge.svg" alt="Vote for us: Best of Wellington ${A.year}" width="160" height="160"></a>`;
    const body = pageHead(crumbs, `Best of Wellington ${A.year}`, "Vote for your favorite local restaurants, businesses and places. Winners are chosen by readers, not by advertisers.",
      `<div class="head-stats"><span><b>${nCats}</b> categories</span><span>Voting open through <b>${closes}</b></span></div>`) + `${CSS}
<section class="wrap ax-page">
  <div class="prose"><p>Who makes the best pizza in Wellington? Which dentist, plumber or coffee shop would you send a neighbor to? Best of Wellington ${A.year} is a reader vote, and it is simple: pick a favorite in any category you care about, skip the ones you do not, and send your ballot. You can choose from the businesses in our directory or write in one we have missed.</p>
  <ul><li><strong>One ballot per person.</strong> You do not have to vote in every category.</li><li><strong>Voting closes ${closes}.</strong> Winners will be announced in ${esc(A.winners)}.</li><li><strong>No one can buy a win.</strong> Advertising on Wellington List has no effect on the results.</li></ul></div>
  <form class="ax-ballot" id="ax-ballot" data-wl-form="Votes" data-once="bow${A.year}" data-success="Thank you for voting in Best of Wellington ${A.year}. Winners will be announced in ${esc(A.winners)}.">
    ${CATSV.map(([g, list]) => `<fieldset><legend>${g}</legend><div class="ax-bgrid">${list.map(([label, opts]) => { const id = "v_" + label.toLowerCase().replace(/[^a-z0-9]+/g, "_"); return `<label>${label}<input name="${id}" list="${id}_l" autocomplete="off" placeholder="Pick or type a name" maxlength="120"><datalist id="${id}_l">${opts.map(o => `<option value="${esc(o)}">`).join("")}</datalist></label>`; }).join("")}</div></fieldset>`).join("")}
    <span class="hp"><label>Leave blank<input name="website_url_hp" tabindex="-1" autocomplete="off"></label></span>
    <div class="ax-bsubmit"><button class="btn btn-primary" type="submit">Submit my ballot</button><div class="status" role="status"></div></div>
  </form>
  <section class="ax-badge"><div>${badge}</div><div><h2>Own a Wellington business? Ask your customers to vote</h2><p>Put this badge on your website or share the link with your customers. It is free, and it sends people straight to the ballot.</p><label for="ax-embed">Copy this code</label><textarea id="ax-embed" readonly rows="3">${esc(embed)}</textarea><p class="small">Not in the directory yet? <a href="/add-your-business/">Add your business for free</a> so readers can pick you from the list.</p></div></section>
  ${others("/best-of-wellington/")}
</section>
${newsletter}`;
    write("best-of-wellington/index.html", layout({ title: `Best of Wellington ${A.year}: Vote for Your Favorite Local Businesses | Wellington List`, description: `Vote in Best of Wellington ${A.year}: ${nCats} categories covering restaurants, home services, health, fitness and things to do in Wellington, Florida.`, urlPath: "/best-of-wellington/", body, jsonld: [crumbsLD(crumbs)], noindex: true }));
  }
  console.log("Add-ons built: calendar, map, deals, openings, neighborhoods, resident guide, best of Wellington.");
}
