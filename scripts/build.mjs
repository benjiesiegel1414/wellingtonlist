// WellingtonList.com static site generator. No dependencies.
// Usage: node scripts/build.mjs
// Optional env: SHEET_BUSINESSES_CSV, SHEET_EVENTS_CSV (published Google Sheet CSV URLs; only rows with Approved = yes are published)
import fs from "node:fs";
import path from "node:path";
import { buildAddons, ADDON_LINKS } from "./addons.mjs"; // add-on pages: calendar, map, deals, openings, neighborhoods, resident guide, Best of Wellington

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SRC = path.join(ROOT, "src");
const OUT = path.join(ROOT, "docs");
// Safety check: refuse to build if the live settings were blanked (this once switched off analytics and forms).
{ const cfgText = fs.readFileSync(path.join(SRC, "assets/config.js"), "utf8");
  if (!/ga4:\s*"G-[A-Z0-9]+"/.test(cfgText) || !/formEndpoint:\s*"https:\/\/script\.google\.com/.test(cfgText)) { throw new Error("src/assets/config.js is missing the GA4 ID or form endpoint. Restore them before building."); } }
const SITE = "https://wellingtonlist.com";
const BUILD_DATE = new Date().toISOString().slice(0, 10);
// Cache-busting version for CSS/JS: changes whenever their source changes.
const ASSET_V = (() => { const h = (str) => { let x = 5381; for (let i = 0; i < str.length; i++) x = ((x * 33) ^ str.charCodeAt(i)) >>> 0; return x.toString(36); };
  return h(["assets/base.css", "assets/extra.css", "assets/sponsors.css", "assets/featured.css", "assets/main.js", "assets/config.js", "assets/addons.css", "assets/addons.js"].map(f => fs.readFileSync(path.join(SRC, f), "utf8")).join("")); })();

const read = (p) => fs.readFileSync(path.join(SRC, p), "utf8");
const json = (p) => JSON.parse(read(p));
const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const write = (rel, html) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  return rel;
};

// ---------- Data ----------
let places = json("data/places.json");
let events = json("data/events.json");
// Newest first: sort by published date, and for posts published the same day, the one added to posts.json last comes first.
const posts = json("data/posts.json").map((p, i) => [p, i]).sort((x, y) => (y[0].published || "").localeCompare(x[0].published || "") || y[1] - x[1]).map(x => x[0]);
// Internal linking: which places each post links to, and which posts mention each place.
const postPlaceLinks = {};
const postsByPlace = {};
for (const p of posts) {
  let html = "";
  try { html = fs.readFileSync(path.join(SRC, "content/blog", p.slug + ".html"), "utf8"); } catch (e) {}
  const slugs = [...new Set([...html.matchAll(/href="\/places\/([^"\/]+)\/"/g)].map(m => m[1]))];
  postPlaceLinks[p.slug] = slugs;
  for (const sl of slugs) (postsByPlace[sl] = postsByPlace[sl] || []).push(p);
}
function relatedPosts(p, n = 6) {
  const mine = new Set(postPlaceLinks[p.slug] || []);
  return posts.filter(x => x.slug !== p.slug).map((x, i) => {
    const shared = (postPlaceLinks[x.slug] || []).filter(sl => mine.has(sl)).length;
    return [x, shared * 3 + (x.category === p.category ? 4 : 0) + Math.max(0, 3 - i / 5)];
  }).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}

function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.some(Boolean)).map(r => Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), (r[i] || "").trim()])));
}
async function sheet(url) {
  if (!url) return [];
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    return parseCSV(await res.text()).filter(r => /^(y|yes|true|1)$/i.test(r.approved || ""));
  } catch (e) { console.warn("Sheet fetch failed:", url, e.message); return []; }
}
const CAT_MAP = { "pets and vets": "pets", pets: "pets", restaurant: "restaurants", restaurants: "restaurants", "home services": "home", health: "health", "health and medical": "health", equestrian: "equestrian", "real estate": "realestate", shopping: "shopping", pets: "pets", "kids and schools": "kids", "fitness": "fitness", "things to do": "things-to-do", "professional services": "services", "beauty and wellness": "beauty" };
const CATS_IDS = ["restaurants", "things-to-do", "parks", "equestrian", "shopping", "nearby", "home", "health", "realestate", "pets", "fitness", "beauty", "schools", "services", "coming-soon"];
const CAT_LABEL_IDS = { "parks and nature": "parks", "shopping": "shopping", "nearby day trips": "nearby", "home services": "home", "health and medical": "health", "real estate": "realestate", "pets and vets": "pets", "fitness and gyms": "fitness", "beauty and spas": "beauty", "schools": "schools", "local services": "services" };
// Accepts a category id, its label or an older alias, and falls back to Local services.
const catOf = (v) => { const k = String(v || "").toLowerCase().trim(); return CATS_IDS.includes(k) ? k : CAT_LABEL_IDS[k] || CAT_MAP[k] || "services"; };
const sheetBiz = await sheet(process.env.SHEET_BUSINESSES_CSV);
for (const r of sheetBiz) {
  const name = r.business_name || r.name; if (!name) continue;
  const slug = slugify(name);
  if (places.some(p => p.slug === slug)) continue;
  places.push({ slug, name, cat: catOf(r.category), type: r.subcategory || r.category || "Local business", schema: "LocalBusiness",
    address: r.address || "", area: r.area || "Wellington", desc: r.description || "", website: r.website || "", phone: r.phone || "", hours: r.hours || "", featured: /yes/i.test(r.featured || ""), sponsored: /yes/i.test(r.sponsored || ""), verified: true });
}
// Paid Featured listings (from the "Featured Public" tab of the submissions sheet): upgrade an existing listing or create a new one.
// Published "Featured Public" tab of the WellingtonList Submissions sheet (approved rows only, no contact info).
const sheetFeatured = await sheet(process.env.SHEET_FEATURED_CSV || "https://docs.google.com/spreadsheets/d/e/2PACX-1vSVSfVBKjMO5lsjKySaqc9ERRBZ8mLLTOckDurHsypIdDkb8W-ZJkCQTl3uYyizTCLYrO3iyHYObGAl/pub?gid=1074886340&single=true&output=csv");
const PREMIUM_DIR = path.join(SRC, "premium");
const paras = (t) => String(t || "").split(/\n\s*\n|\r?\n/).map(x => x.trim()).filter(Boolean);
for (const r of sheetFeatured) {
  const name = r.business_name; if (!name) continue;
  const fromLink = (String(r.existing_listing || "").match(/\/places\/([a-z0-9-]+)/) || [])[1];
  let p = places.find(x => x.slug === fromLink) || places.find(x => x.slug === slugify(name));
  if (!p) { p = { slug: slugify(name), name, schema: "LocalBusiness", area: "Wellington" }; places.push(p); }
  const about = paras(r.description);
  Object.assign(p, {
    name, cat: r.category ? catOf(r.category) : p.cat || "services",
    type: r.subcategory || p.type || "Local business",
    address: r.address || p.address || "", phone: r.phone || p.phone || "", website: r.website || p.website || "", hours: r.hours || p.hours || "",
    ...(about.length ? (() => { const full = about.join("\n\n"), d = about[0].split(/(?<=[.!?])\s/)[0].slice(0, 220); return { desc: d, about: full.startsWith(d) ? full.slice(d.length).trim() : full }; })() : {}),
    premium: true, deals: r.deals || "", booking: r.booking_url || "", facebook: r.facebook || "", instagram: r.instagram || "",
    mentions: String(r.mention_in || "").split(/\s*,\s*/).filter(Boolean), checked: BUILD_DATE, logo: "", pphotos: [], verified: true
  });
  // Photos uploaded on the setup page live in Google Drive; cache them in src/premium/ so they're committed once.
  fs.mkdirSync(PREMIUM_DIR, { recursive: true });
  const grab = async (id) => {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return "";
    const file = path.join(PREMIUM_DIR, id + ".jpg");
    if (!fs.existsSync(file)) {
      try {
        const res = await fetch(`https://drive.google.com/uc?export=download&id=${id}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (!res.ok || buf.length < 2000 || !/^image\//.test(res.headers.get("content-type") || "")) throw new Error("not an image");
        fs.writeFileSync(file, buf);
      } catch (e) { console.warn("Featured photo download failed", id, e.message); return ""; }
    }
    return `/assets/premium/${id}.jpg`;
  };
  if (r.logo_id) p.logo = await grab(r.logo_id.trim());
  for (const id of String(r.photo_ids || "").split(",").map(x => x.trim()).filter(Boolean).slice(0, 10)) { const u = await grab(id); if (u) p.pphotos.push(u); }
}
const sheetEvents = await sheet(process.env.SHEET_EVENTS_CSV);
for (const r of sheetEvents) {
  if (!r.event_name || !r.start_date) continue;
  events.push({ slug: slugify(r.event_name + "-" + r.start_date), title: r.event_name, start: r.start_date, end: r.end_date || r.start_date, venue: r.venue || "", address: r.address || "", desc: r.description || "", url: r.link || "" });
}
const todayISO = BUILD_DATE;
// Drop duplicate event submissions (same title and start date, or same slug).
{
  const seen = new Set();
  events = events.filter(e => {
    const key = (e.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "") + "|" + e.start;
    if (seen.has(key) || seen.has(e.slug)) return false;
    seen.add(key); seen.add(e.slug); return true;
  });
}
events = events.filter(e => (e.end || e.start) >= todayISO).sort((a, b) => a.start.localeCompare(b.start));

const CATS = [
  { id: "restaurants", label: "Restaurants", blurb: "Dining, cafes, takeout" },
  { id: "things-to-do", label: "Things to do", blurb: "Venues, Town Center, fun" },
  { id: "parks", label: "Parks and nature", blurb: "Preserves, trails, fields" },
  { id: "equestrian", label: "Equestrian", blurb: "Showgrounds, polo, dressage" },
  { id: "shopping", label: "Shopping", blurb: "Malls and plazas" },
  { id: "nearby", label: "Nearby day trips", blurb: "Within a short drive" },
  { id: "coming-soon", label: "Coming soon", blurb: "New developments" },
  { id: "home", label: "Home services", blurb: "Pool, HVAC, roofing, lawn" },
  { id: "health", label: "Health and medical", blurb: "Doctors, dentists, urgent care" },
  { id: "realestate", label: "Real estate", blurb: "Agents, lenders, title" },
  { id: "pets", label: "Pets and vets", blurb: "Veterinarians and pet care" },
  { id: "fitness", label: "Fitness and gyms", blurb: "Gyms, Pilates, studios" },
  { id: "beauty", label: "Beauty and spas", blurb: "Salons, nails, med spas" },
  { id: "schools", label: "Schools", blurb: "Public, charter and private" },
  { id: "services", label: "Local services", blurb: "Everything else" }
];
const catLabel = (id) => (CATS.find(c => c.id === id) || { label: "Local" }).label;
const fmtDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const fmtShort = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dateChip = (e, yr) => { const d = new Date(e.start + "T12:00:00"); const mon = d.toLocaleDateString("en-US", { month: "short" }); return e.dateNote && /\bTBA\b|to be announced/i.test(e.dateNote) ? `<b style="font-size:17px">${mon}</b><small>TBA</small>` : `<b>${d.getDate()}</b><small>${mon}${yr ? " " + d.getFullYear() : ""}</small>`; };
const mapsLink = (p) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.name + " " + (p.address || "Wellington, FL"));

// ---------- Shared chrome ----------
const logoSymbol = read("assets/logo-symbol.svg");
const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${logoSymbol}<symbol id="roseW" viewBox="0 0 100 120"><path d="M41 70 L30 116 L39 109 L46 117 L50 74 Z" fill="#2F7A47" stroke="#C9A45C" stroke-width="1.2"/><path d="M59 70 L70 116 L61 109 L54 117 L50 74 Z" fill="#1D5631" stroke="#C9A45C" stroke-width="1.2"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(0.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(15.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(30.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(45.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(60.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(75.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(90.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(105.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(120.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(135.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(150.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(165.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(180.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(195.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(210.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(225.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(240.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(255.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(270.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(285.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(300.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(315.0 50 46)" fill="#B8924C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(330.0 50 46)" fill="#D9BC7C"/><path d="M50 46 L45.5 9 Q50 5 54.5 9 Z" transform="rotate(345.0 50 46)" fill="#B8924C"/><circle cx="50" cy="46" r="29" fill="#C9A45C"/><circle cx="50" cy="46" r="29" fill="none" stroke="#A9833F" stroke-width="1.4" stroke-dasharray="2.4 2.6"/><circle cx="50" cy="46" r="21" fill="#123B23"/><circle cx="50" cy="46" r="18" fill="none" stroke="#E4CF9F" stroke-width="1"/><text x="50" y="55.5" text-anchor="middle" font-family="Newsreader, Georgia, serif" font-weight="600" font-size="27" fill="#F6F1E6">W</text></symbol></svg>`;
const logo = (light) => `<a class="brand" href="/" aria-label="Wellington List home"><span class="logo-rosette"><svg width="40" height="48" viewBox="0 0 100 120" aria-hidden="true"><use href="#roseW"/></svg></span><span class="brand-name">Wellington List<span>Wellington, Florida</span></span></a>`;

const NAV = [["/blog/", "News"], ["/directory/", "Directory"], ["/restaurants/", "Eat and Drink"], ["/services/", "Services"], ["/things-to-do/", "Things to Do"], ["/events/", "Events"], ["/jobs/", "Jobs"], ["/equestrian/", "Equestrian"], ["/advertise/", "Advertise"]];

// ---------- Local sponsor spots (9 paid + 1 Advertise card, data in src/data/sponsors.json) ----------
const SP = json("data/sponsors.json");
const SP_PRICE = SP.price || 49;
const SP_CHECKOUT = SP.checkout || "/advertise/#claim";
const SP_SLOTS = SP.slots.slice(0, 9);
const SP_TOTAL = SP_SLOTS.length;
const SP_OPEN = SP_SLOTS.filter(s => !s.name).length;
const spInitial = (n) => esc(String(n).trim().charAt(0).toUpperCase());
const spLeft = SP_OPEN ? `${SP_OPEN} of ${SP_TOTAL} spots left` : "Join the waitlist";
const spCard = (s) => s.name
  ? `<a class="sp-card" href="${esc(s.url || "/advertise/")}" target="_blank" rel="sponsored noopener" data-sp="${s.slot}"><span class="sp-logo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : spInitial(s.name)}</span>${s.category ? `<span class="sp-cat">${esc(s.category)}</span>` : ""}<span class="sp-name">${esc(s.name)}</span>${s.tagline ? `<span class="sp-tag">${esc(s.tagline)}</span>` : ""}</a>`
  : `<a class="sp-card open" href="/advertise/" data-sp="${s.slot}"><span class="sp-logo" aria-hidden="true">+</span><span class="sp-name">Your business here</span><span class="sp-tag">Sponsor spot ${s.slot}</span></a>`;
const spAdCard = `<a class="sp-card sp-ad" href="/advertise/"><span class="sp-ad-ring" aria-hidden="true"></span><span class="sp-ad-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-8-8 18-2-8-8-2z"/></svg></span><span class="sp-name">Advertise here</span><span class="sp-ad-left">${spLeft}</span><span class="sp-ad-price">$${SP_PRICE}/month</span></a>`;
const sponsorRails = `
<aside class="sp-rail left" aria-label="Local sponsors"><div class="sp-rail-label">Local sponsors</div>${SP_SLOTS.slice(0, 5).map(spCard).join("")}</aside>
<aside class="sp-rail right" aria-label="Local sponsors"><div class="sp-rail-label">Local sponsors</div>${SP_SLOTS.slice(5, 9).map(spCard).join("")}${spAdCard}</aside>`;
const spBarItems = (() => {
  const items = SP_SLOTS.filter(s => s.name).map(s => `<a class="sp-bar-item" href="${esc(s.url || "/advertise/")}" target="_blank" rel="sponsored noopener"><span class="sp-logo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : spInitial(s.name)}</span><b>${esc(s.name)}</b>${s.tagline ? `<span class="t">${esc(s.tagline)}</span>` : ""}</a>`);
  items.push(`<a class="sp-bar-item sp-bar-ad" href="/advertise/"><span class="sp-bar-dot" aria-hidden="true"></span><b>Advertise here</b><span class="t">${spLeft}</span><span class="sp-ad-price">$${SP_PRICE}/mo</span></a>`);
  items[0] = items[0].replace("sp-bar-item", "sp-bar-item on");
  return items.join("");
})();
const sponsorBar = `<div class="sp-bar"><div class="wrap"><span class="sp-bar-label">Local sponsor</span>${spBarItems}</div></div>`;
const sponsorShowcase = `
<section class="sp-show" aria-labelledby="sp-show-h"><div class="wrap">
  <div class="sp-show-head"><div><h2 id="sp-show-h">Wellington's local sponsors</h2><p>The local businesses that help keep Wellington List free.</p></div><a class="sp-count" href="/advertise/">${spLeft} &middot; $${SP_PRICE}/month &rarr;</a></div>
  <div class="sp-grid">${SP_SLOTS.map(spCard).join("")}${spAdCard}</div>
</div></section>`;
// Display ad spaces: one banner near the bottom of each page and one sidebar box. Each links to /advertise/.
const adBanner = `<a class="ad-space ad-banner" href="/advertise/"><span class="ad-label">Advertisement</span><span class="ad-main"><b>Your business here</b><span>Reach Wellington residents on Wellington List.</span></span><span class="ad-cta">Advertise here &rarr;</span></a>`;
const adBox = `<a class="ad-space ad-box" href="/advertise/"><span class="ad-label">Advertisement</span><b>Your business here</b><span>Put your Wellington business in front of local readers.</span><span class="ad-cta">Advertise here &rarr;</span></a>`;
// Ad placeholders are switched off while the site is under AdSense review (set SHOW_AD_SPACES = true to bring them back).
const SHOW_AD_SPACES = false;
const sponsor = (variant = "top") => !SHOW_AD_SPACES ? "" : variant === "rect" ? `<div class="sp-side">${adBox}</div>` : variant === "bottom" ? adBanner : "";
const newsletter = ""; // email signup removed for now

const footer = `
<footer>
  <div class="wrap">
    <div class="foot">
      <div class="foot-brand">${logo(true)}<p>An independent local guide to Wellington, Florida, serving 33414, 33449 and 33467.</p></div>
      <div><h2 class="foot-h">Read</h2><ul><li><a href="/blog/">News and guides</a></li><li><a href="/events/">Events</a></li><li><a href="/equestrian/">Equestrian</a></li><li><a href="/things-to-do/">Things to do</a></li></ul></div>
      <div><h2 class="foot-h">Find</h2><ul><li><a href="/restaurants/">Restaurants</a></li><li><a href="/directory/?cat=parks">Parks</a></li><li><a href="/directory/?cat=shopping">Shopping</a></li><li><a href="/directory/">Full directory</a></li></ul></div>
      <div><h2 class="foot-h">Popular guides</h2><ul><li><a href="/blog/best-dentists-wellington-fl/">Best dentists</a></li><li><a href="/blog/schools-in-wellington-fl-guide/">Schools and grades</a></li><li><a href="/blog/hospitals-urgent-care-wellington-fl/">ER and urgent care</a></li><li><a href="/blog/best-coffee-shops-wellington-fl/">Coffee shops</a></li><li><a href="/blog/lotis-wellington-restaurants-guide/">Lotis restaurants</a></li><li><a href="/blog/winter-equestrian-festival-2027-guide/">WEF 2027 dates</a></li></ul></div>
      <div><h2 class="foot-h">Work with us</h2><ul><li><a href="/add-your-business/">Add your business</a></li><li><a href="/advertise/">Advertise</a></li><li><a href="/submit-event/">Submit an event</a></li><li><a href="/jobs/post/">Post a job</a></li><li><a href="/about/">About</a></li><li><a href="/contact/">Contact</a></li></ul></div>
    </div>
    <div class="ax-foot"><b>Explore</b>${ADDON_LINKS.map(([h, t]) => `<a href="${h}">${t}</a>`).join("")}</div>
    <div class="legal"><span>&copy; <span id="yr">${new Date().getFullYear()}</span> Wellington List. Independent and not affiliated with the Village of Wellington.</span><span><a href="mailto:hello@wellingtonlist.com">hello@wellingtonlist.com</a> &nbsp; <a href="/about/">About</a> &nbsp; <a href="/contact/">Contact</a> &nbsp; <a href="/privacy/">Privacy</a> &nbsp; <a href="/terms/">Terms</a></span></div>
  </div>
</footer>`;

function layout({ title, description, urlPath, body, jsonld = [], ogType = "website", noindex = false, article = null, image = "", sponsors = true, bodyClass = "", ads = false }) {
  const ogImg = image ? SITE + image : SITE + "/assets/og.jpg";
  const canonical = SITE + urlPath;
  const org = { "@context": "https://schema.org", "@type": "Organization", "@id": SITE + "/#org", name: "Wellington List", url: SITE + "/", logo: SITE + "/assets/icon-512.png", areaServed: { "@type": "City", name: "Wellington, Florida" } };
  const ld = [org, ...jsonld].map(o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
${noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta property="og:site_name" content="Wellington List">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImg}">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${ogImg}">
${article ? `<meta property="article:published_time" content="${article.published}">\n<meta property="article:modified_time" content="${article.updated}">` : ""}
<meta name="theme-color" content="#1D5631">
<meta name="geo.region" content="US-FL">
<meta name="geo.placename" content="Wellington">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="Wellington List" href="/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&family=Public+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=${ASSET_V}">
${ld}
${ads ? '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9929351005136304" crossorigin="anonymous"></script>' : ""}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
${sprite}
<a class="sr" href="#main">Skip to content</a>
<header class="site"><div class="wrap">
  ${logo(false)}
  <nav class="main" id="mainnav" aria-label="Main">${NAV.map(([h, l]) => `<a href="${h}"${h === "/advertise/" ? ' class="nav-ad"' : ""}${urlPath.startsWith(h) ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>
  <a class="btn btn-primary header-cta" href="/add-your-business/">Add your business</a>
  <button class="menu-toggle" aria-expanded="false" aria-controls="mainnav">Menu</button>
</div>
<div class="topsearch"><div class="wrap">
  <form class="ts-form" role="search" action="/directory/" method="get" autocomplete="off">
    <svg class="ts-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    <label class="sr" for="ts-q">Search Wellington List</label>
    <input id="ts-q" name="q" type="search" data-v="${ASSET_V}-${posts.length}-${places.length}" placeholder="Search businesses, restaurants, news and guides..." role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ts-list">
    <button class="ts-btn" type="submit">Search</button>
    <ul id="ts-list" class="ts-list" role="listbox" hidden></ul>
  </form>
</div></div>
</header>
<main id="main">
${body}
</main>
${footer}
<script src="/assets/config.js?v=${ASSET_V}"></script>
<script src="/assets/main.js?v=${ASSET_V}" defer></script>
<script src="/assets/addons.js?v=${ASSET_V}" defer></script>
</body>
</html>`;
}

const crumbsHTML = (items) => `<nav class="crumbs" aria-label="Breadcrumb">${items.map((it, i) => (i < items.length - 1 ? `<a href="${it[1]}">${esc(it[0])}</a><span aria-hidden="true">/</span>` : `<span aria-current="page">${esc(it[0])}</span>`)).join("")}</nav>`;
const crumbsLD = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it[0], item: SITE + it[1] })) });
const pageHead = (crumbs, h1, sub, extra = "") => `
<section class="page-head"><svg class="hero-mark" viewBox="0 0 64 64" aria-hidden="true"><use href="#logo"/></svg>
  <div class="wrap">${crumbsHTML(crumbs)}<h1>${h1}</h1>${sub ? `<p>${sub}</p>` : ""}${extra}</div>
</section>`;

const listingCard = (p) => `
<article class="listing${p.sponsored ? " sponsored" : ""}${p.premium ? " premium" : ""}" data-cat="${p.cat}" data-search="${esc((p.name + " " + p.type + " " + (p.cuisine || "") + " " + p.desc + " " + (p.area || "") + " " + catLabel(p.cat)).toLowerCase())}">
  <div class="listing-top"><span>${esc(p.type)}</span>${p.premium ? '<span class="pill feat">Featured</span>' : p.sponsored ? '<span class="pill spons">Sponsored</span>' : p.verified ? '<span class="pill ver">Verified</span>' : ""}</div>${p.premium && p.pphotos && p.pphotos[0] ? `<img class="listing-photo" src="${p.pphotos[0]}" alt="${esc(p.name)}" loading="lazy">` : ""}
  <h3 class="h4"><a href="/places/${p.slug}/">${esc(p.name)}</a></h3>
  <p>${esc(p.desc)}</p>
  <div class="meta"><span>${esc(p.area || "Wellington")}</span><a href="/places/${p.slug}/">Details</a></div>
</article>`;

const postCard = (p) => `
<article class="post-card">
  <a class="thumb" href="/blog/${p.slug}/" aria-label="${esc(p.h1)}">${coverImg(p) || '<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#logo"/></svg>'}</a>
  <div class="pad"><div class="tag">${esc(p.category)}</div><h3><a href="/blog/${p.slug}/">${esc(p.h1)}</a></h3><p>${esc(p.description)}</p><div class="byline">${fmtDate(p.published)} &middot; ${p.readMins} min read</div></div>
</article>`;

const coverFile = (p) => fs.existsSync(path.join(SRC, "covers", p.slug + ".jpg")) ? `/assets/covers/${p.slug}.jpg` : "";
const coverImg = (p, eager) => coverFile(p) ? `<img src="${coverFile(p)}" alt="${esc(p.coverAlt || p.h1)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} width="1600" height="900">` : "";
const pages = []; // for sitemap: [path, lastmod, priority]
const add = (urlPath, html, priority = "0.7", lastmod = BUILD_DATE) => { write(urlPath === "/" ? "index.html" : urlPath.replace(/^\//, "") + "index.html", html); pages.push([urlPath, lastmod, priority]); };

// ---------- Home ----------
const HOOD_SLUGS = Object.fromEntries(json("data/addons.json").neighborhoods.map(n => [n.name, n.slug]));
{
  const featured = places.filter(p => p.featured).slice(0, 9);
  const counts = Object.fromEntries(CATS.map(c => [c.id, places.filter(p => p.cat === c.id).length]));
  const lead = posts[0], rest = posts.slice(1, 11);
  const body = `
<section class="hero hero-gold"><div class="hg-bg" aria-hidden="true"></div><div class="hg-shade" aria-hidden="true"></div><div class="hg-glint" aria-hidden="true"></div><svg class="hg-badge" viewBox="0 0 100 120" aria-hidden="true"><use href="#roseW"/></svg>
  <div class="wrap">
    <h1 class="hg-rise">Everything happening in Wellington, in one place.</h1>
    <p class="lede hg-rise hg-d2">Local news, trusted businesses, restaurants, events and the equestrian season, covered by people who live here.</p>
    <form class="search hg-rise hg-d3" role="search" action="/directory/" method="get">
      <label><span class="sr">Search</span><input name="q" type="search" placeholder="Search restaurants, parks, polo, sushi..."></label>
      <select name="cat" aria-label="Category"><option value="all">All categories</option>${CATS.filter(c => counts[c.id]).map(c => `<option value="${c.id}">${c.label}</option>`).join("")}</select>
      <button class="btn btn-primary" type="submit">Search Wellington</button>
    </form>
    <div class="quick hg-rise hg-d4"><span>Popular:</span><a href="/restaurants/">Restaurants</a><a href="/things-to-do/">Things to do</a><a href="/equestrian/">WEF 2027</a><a href="/blog/village-landing-wellington-k-park/">Village Landing</a><a href="/events/">Events</a></div>
  </div>
</section>
<div class="wrap">${sponsor()}</div>

<section class="block" id="news"><div class="wrap">
  <div class="sec-head"><h2>Wellington news</h2><a href="/blog/">All news</a></div>
  <div class="hn-top">
    <article class="lead-story">
      <a class="img" href="/blog/${lead.slug}/" style="display:grid;place-items:center" aria-label="${esc(lead.h1)}">${coverImg(lead, true) || '<svg viewBox="0 0 64 64" width="34%" style="color:#fff" aria-hidden="true"><use href="#logo"/></svg>'}</a>
      <div class="tag">${esc(lead.category)}</div>
      <h3><a href="/blog/${lead.slug}/">${esc(lead.h1)}</a></h3>
      <p>${esc(lead.description)}</p><div class="byline">${fmtDate(lead.published)} &middot; ${lead.readMins} min read</div>
    </article>
    <ul class="hn-side">
      ${rest.slice(0, 4).map(p => `<li><a class="hn-thumb" href="/blog/${p.slug}/" tabindex="-1" aria-hidden="true">${coverImg(p) || '<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#logo"/></svg>'}</a><div><div class="tag">${esc(p.category)}</div><h4><a href="/blog/${p.slug}/">${esc(p.h1)}</a></h4><div class="byline">${fmtDate(p.published)}</div></div></li>`).join("")}
    </ul>
  </div>
  <div class="hn-more">
    ${rest.slice(4, 10).map(p => `<article class="hn-card"><a class="hn-thumb" href="/blog/${p.slug}/" tabindex="-1" aria-hidden="true">${coverImg(p) || '<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#logo"/></svg>'}</a><div class="tag">${esc(p.category)}</div><h4><a href="/blog/${p.slug}/">${esc(p.h1)}</a></h4><div class="byline">${fmtDate(p.published)}</div></article>`).join("")}
  </div>
  <div class="hn-guides"><a href="/things-to-do/"><span>Guide</span>The best things to do in Wellington, FL</a><a href="/restaurants/"><span>Eat and Drink</span>Wellington's most popular restaurants</a><a href="/equestrian/"><span>Equestrian</span>A local's guide to Wellington's equestrian season</a></div>
</div></section>

<section class="block block-tint" id="events"><div class="wrap">
  <div class="sec-head"><h2>Coming up</h2><a href="/events/">All events</a></div>
  <ul class="events hn-events">${events.slice(0, 4).map(e => `<li><div class="date">${dateChip(e)}</div><div><strong><a href="/events/#${e.slug}">${esc(e.title)}</a></strong><span>${esc(e.venue)}</span></div></li>`).join("")}</ul>
  <p class="hn-submit">Hosting something in Wellington? <a href="/submit-event/">Submit an event</a></p>
  ${sponsor("rect")}
</div></section>

<section class="block hn-jobs" id="jobs"><div class="wrap">
  <div class="sec-head"><h2>Jobs in Wellington</h2><a href="/jobs/">See all jobs</a></div>
  <div class="hj-row"><a class="hj-card" href="/jobs/"><strong>Looking for work?</strong><span>Browse local employers hiring now, from the Village and schools to the hospital and restaurants. Free for job seekers.</span><em>Find a job</em></a><a class="hj-card hj-post" href="/jobs/post/"><strong>Hiring?</strong><span>Post your job where Wellington locals look. $19 a month, live within one business day.</span><em>Post a job</em></a></div>
</div></section>

<section class="block fl-sec" id="featured"><div class="wrap">
  <div class="sec-head"><h2>Featured local businesses</h2><a href="/advertise/#featured-spots">Get Featured</a></div>
  <div class="fl-row">${places.filter(p => p.premium).slice(0, 4).map(p => `<a class="m-fc" href="/places/${p.slug}/">${p.logo ? `<img class="m-fc-logo" src="${p.logo}" alt="" loading="lazy" width="44" height="44">` : ""}<span class="bd">Featured</span><strong>${esc(p.name)}</strong><span>${esc(p.type)} &middot; ${esc(p.area || "Wellington")}</span></a>`).join("")}${Array.from({ length: Math.max(0, 4 - places.filter(p => p.premium).length) }, () => `<a class="m-fc you" href="/advertise/#featured-spots"><span class="bd">Open spot</span><strong>Your business here</strong><span>Top of your category, with photos.</span><em>$19/month</em></a>`).join("")}</div>
</div></section>

<section class="block" id="directory"><div class="wrap">
  <div class="sec-head"><h2>The Wellington directory</h2><a href="/directory/">Browse everything</a></div>
  <div class="cats">${CATS.filter(c => counts[c.id]).slice(0, 7).map(c => `<a class="cat" href="/directory/?cat=${c.id}"><svg viewBox="0 0 64 64"><use href="#logo"/></svg><div><strong>${c.label}</strong><span>${counts[c.id]} places</span></div></a>`).join("")}<a class="cat" href="/add-your-business/"><svg viewBox="0 0 64 64"><use href="#logo"/></svg><div><strong>Add your business</strong><span>Free listing</span></div></a></div>
  <div class="sec-head" style="margin-top:48px"><h2 style="font-size:26px">Local favorites</h2><a href="/add-your-business/">Add your business</a></div>
  <div class="listings">${featured.map(listingCard).join("")}</div>
</div></section>

<section class="block ax-explore" id="explore"><div class="wrap">
  <div class="sec-head"><h2>More ways to explore Wellington</h2></div>
  <div class="ax-cards">${ADDON_LINKS.map(([h, t, d]) => `<a class="ax-card" href="${h}"><b>${t}</b><span>${d}</span></a>`).join("")}</div>
</div></section>

<section class="block equine" id="equestrian"><div class="wrap">
  <div class="sec-head"><h2>Equestrian Wellington</h2><a href="/equestrian/">Season guide</a></div>
  <div class="eq-grid">
    <div class="countdown"><h3>Winter Equestrian Festival 2027</h3><p>January 6 to April 4 at Wellington International, 3400 Equestrian Club Drive.</p>
      <div class="clock" aria-live="off"><div><b id="cd-d">--</b><small>days</small></div><div><b id="cd-h">--</b><small>hours</small></div><div><b id="cd-m">--</b><small>minutes</small></div><div><b id="cd-s">--</b><small>seconds</small></div></div></div>
    <ul class="eq-links">
      <li><a href="/places/wellington-international/">Wellington International <span>Show jumping</span></a></li>
      <li><a href="/places/national-polo-center/">National Polo Center <span>Polo</span></a></li>
      <li><a href="/places/global-dressage-festival/">Global Dressage Festival <span>Dressage</span></a></li>
      <li><a href="/events/">Season calendar <span>Events</span></a></li>
      <li><a href="/equestrian/">Spectator guide <span>Guide</span></a></li>
    </ul>
  </div>
</div></section>

<section class="block" id="realestate"><div class="wrap">
  <div class="sec-head"><h2>Living in Wellington</h2><a href="/neighborhoods/">Neighborhood guides</a></div>
  <div class="re-grid">
    <ul class="hoods">${["Olympia", "Palm Beach Polo", "Grand Isles", "Village Walk", "Equestrian Preserve", "Saddle Trail", "Wellington Shores", "Black Diamond"].map(h => HOOD_SLUGS[h] ? `<li><a class="ax-hood" href="/neighborhoods/${HOOD_SLUGS[h]}/">${h}</a></li>` : `<li>${h}</li>`).join("")}</ul>
    <div>
      <p>Wellington is a village of about 60,000 people in western Palm Beach County, known for its equestrian season, parks and highly rated public schools. Our guides cover <a href="/blog/schools-in-wellington-fl-guide/">schools</a>, <a href="/blog/best-parks-wellington-fl/">parks</a>, new development and the decisions shaping the village.</p>
      <p class="advert-note">Local business? <a href="/advertise/">Advertise on Wellington List</a></p>
    </div>
  </div>
</div></section>
<div class="wrap">${sponsor("bottom")}</div>
${newsletter}`;
  add("/", layout({ ads: true,
    title: "Wellington List | Wellington, FL News, Restaurants, Events and Local Directory",
    description: "Wellington List is the local guide to Wellington, Florida: news, restaurants, things to do, equestrian events, Village Landing updates and a directory of local businesses.",
    urlPath: "/", body,
    jsonld: [{ "@context": "https://schema.org", "@type": "WebSite", "@id": SITE + "/#website", name: "Wellington List", url: SITE + "/", publisher: { "@id": SITE + "/#org" },
      potentialAction: { "@type": "SearchAction", target: SITE + "/directory/?q={search_term_string}", "query-input": "required name=search_term_string" } }]
  }), "1.0");
}

// ---------- Directory (all) ----------
function directoryPage({ urlPath, crumbs, h1, sub, title, description, list, showFilters = true, intro = "", noindex = false }) {
  list = [...list.filter(p => p.premium), ...list.filter(p => !p.premium)]; // paid Featured listings are pinned to the top
  const cats = CATS.filter(c => list.some(p => p.cat === c.id));
  const heroExtra = `<div class="search page-search"><label for="dir-q" style="flex:1;display:flex"><span class="sr">Search the directory</span><input id="dir-q" type="search" placeholder="Search by name, cuisine or type"></label><span class="page-search-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span></div>
  <div class="head-stats"><span><b>${list.length}</b> places</span>${cats.length > 1 ? `<span><b>${cats.length}</b> categories</span>` : ""}<span>Free to list</span></div>`;
  const body = pageHead(crumbs, h1, sub, heroExtra) + `<div class="wrap">${sponsor()}</div>
<section class="wrap dir-body">
  ${intro}
  ${showFilters && cats.length > 1 ? `<div class="dir-tools">
  <div class="filters" role="group" aria-label="Filter by category"><button aria-pressed="true" data-f="all">All</button>${cats.map(c => `<button aria-pressed="false" data-f="${c.id}">${c.label}</button>`).join("")}</div></div>` : ""}
  <p class="count-note" id="count-note" role="status">${list.length} places</p>
  <div class="listings" data-filter-grid>${list.map(listingCard).join("")}</div>
  <div class="claim" style="margin-top:36px">Own a Wellington business that should be here? <a href="/add-your-business/">Add it to Wellington List for free</a>.</div>
</section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
  const ld = [crumbsLD(crumbs), { "@context": "https://schema.org", "@type": "ItemList", name: h1, itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/places/${p.slug}/`, name: p.name })) }];
  if (noindex) { write(urlPath.slice(1) + "index.html", layout({ title, description, urlPath, body, jsonld: ld, noindex: true })); return; }
  add(urlPath, layout({ title, description, urlPath, body, jsonld: ld }), "0.9");
}

directoryPage({
  urlPath: "/directory/", crumbs: [["Home", "/"], ["Directory", "/directory/"]],
  h1: "The Wellington, FL directory", sub: "Restaurants, parks, equestrian venues, shopping and local businesses across Wellington, Florida.",
  title: "Wellington, FL Local Directory: Restaurants, Parks, Shopping and Businesses",
  description: "Browse Wellington, Florida's local directory: restaurants, parks, equestrian venues, shopping, things to do and local businesses in 33414, 33449 and 33467.",
  list: places
});

const listIntro = (html) => `<div class="prose prose-narrow" style="margin-bottom:28px">${html}</div>`;
directoryPage({
  urlPath: "/restaurants/", crumbs: [["Home", "/"], ["Restaurants", "/restaurants/"]],
  h1: "The best restaurants in Wellington, FL", sub: "Where Wellington eats, from date night favorites to breakfast spots and late night tacos.",
  title: "Best Restaurants in Wellington, FL (2026 Local Guide)",
  description: "A local guide to the best restaurants in Wellington, Florida: Italian, Argentine, sushi, Greek, burgers, breakfast spots and dessert, updated for 2026.",
  list: places.filter(p => p.cat === "restaurants"),
  intro: listIntro(`<p>Wellington's dining scene stretches from the Wellington Green area near State Road 7 to the plazas along Wellington Trace and the restaurants near the showgrounds on South Shore Boulevard. Below are the spots locals talk about most, and you can search by cuisine or type above. With <a href="/blog/village-landing-wellington-k-park/">Village Landing</a> adding about 100,000 square feet of restaurant space by 2028, expect this list to grow.</p>`)
});
directoryPage({
  urlPath: "/things-to-do/", crumbs: [["Home", "/"], ["Things to do", "/things-to-do/"]],
  h1: "Things to do in Wellington, FL", sub: "Parks, preserves, world class equestrian venues, shopping and easy day trips.",
  title: "Things to Do in Wellington, FL: Parks, Polo, Horse Shows and Day Trips",
  description: "The best things to do in Wellington, Florida: Peaceful Waters Sanctuary, the Environmental Preserve, Sunday polo, the Winter Equestrian Festival, the amphitheater, shopping and nearby day trips.",
  list: places.filter(p => p.cat !== "restaurants"),
  intro: listIntro(`<p>Wellington is best known as the winter equestrian capital of the world, but there is a lot more here for families and visitors. Start with the free boardwalk at <a href="/places/peaceful-waters-sanctuary/">Peaceful Waters Sanctuary</a>, catch a free show at the <a href="/places/wellington-amphitheater/">Wellington Amphitheater</a>, spend a winter Sunday at the <a href="/places/national-polo-center/">National Polo Center</a>, or climb the observation tower at the <a href="/places/wellington-environmental-preserve/">Wellington Environmental Preserve</a>. For more ideas, see our <a href="/events/">events calendar</a>.</p>`)
});


const SERVICE_PAGES = [
  { slug: "plumbers", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Plumbing in Wellington: what to know</h2><p>Most Wellington homes sit on concrete slabs with water lines underneath, so slab leaks, water heater failures in the garage and main line clogs are the calls local plumbers get most. For a leak, shut off the main water valve first, then call. If the problem is at the meter or in the street, call Wellington Utilities at (561) 791-4010, or (561) 791-4037 after hours.</p><p>Need help right now? See our guide to <a href=\"/blog/24-hour-emergency-plumbers-wellington-fl/\">24-hour emergency plumbers in Wellington</a>. Before hiring, look up the plumber's license on myfloridalicense.com; state-certified plumbing contractor licenses start with CFC.</p>", faqs: [{"q": "Is there a 24-hour plumber in Wellington, FL?", "a": "Yes. Good Boy Plumbing on Forest Hill Blvd offers 24/7 emergency dispatch, and Roto-Rooter Wellington, Benjamin Franklin Plumbing and Copperhead Plumbing also advertise 24/7 service. See our emergency plumbers guide for phone numbers."}, {"q": "Who do I call for a water main break in Wellington?", "a": "Call Wellington Utilities at (561) 791-4010 on weekdays or (561) 791-4037 after hours. Buena Vida, Olympia and Villagewalk are served by Palm Beach County Water Utilities at (561) 740-4600, option 1."}, {"q": "Do I need a permit to replace a water heater in Wellington?", "a": "Yes. Wellington lists water heater replacement on its permit fee schedule, and a licensed plumber normally pulls the permit."}], noun: "Plumbers", re: /plumb|rooter/i, blurb: "drain cleaning, leaks, water heaters, backflow testing and emergency repairs", tips: ["Confirm the plumber is licensed in Florida and carries insurance", "Ask whether they charge a trip fee and whether emergency or after-hours rates apply", "For older Wellington homes, ask about repiping and water heater replacement options"] },
  { slug: "ac-repair", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">AC service in Wellington: what to know</h2><p>In Wellington, air conditioning runs almost year round, and a breakdown in August is an emergency. Regular maintenance, including filter changes, coil cleaning and drain line flushing, helps prevent the most common summer failures, especially clogged condensate lines.</p><p>Most systems last about 10 to 15 years in South Florida's climate. When replacing, ask contractors about SEER2 efficiency ratings, proper sizing for your home and any available utility rebates, and get at least two written quotes.</p>", faqs: [{"q": "How often should AC be serviced in Wellington?", "a": "Most HVAC companies recommend a professional tune-up at least once a year, ideally in spring before peak heat, plus regular filter changes and drain line flushing."}, {"q": "How long does an AC system last in South Florida?", "a": "Systems typically last about 10 to 15 years in South Florida's climate. Frequent repairs, rising energy bills or uneven cooling are signs it may be time to replace."}], noun: "AC Repair Companies", re: /\bac\b|air condition|hvac|duct/i, blurb: "AC repair, new system installation, duct cleaning and maintenance plans", tips: ["Book maintenance in spring before the summer rush", "Ask about maintenance plans, which often include priority service", "Get a written quote and ask about SEER ratings and FPL rebates on new systems"] },
  { slug: "locksmiths", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Locksmiths in Wellington: what to know</h2><p>Florida has no state locksmith license, and many \"Wellington locksmith\" search results are out-of-area call centers. Save a vetted local number before you need it, ask for the legal business name and the full price before anyone is dispatched, and expect a real locksmith to ask for proof that you live there or own the car.</p><p>Locked out right now? See our guide to <a href=\"/blog/24-hour-emergency-locksmiths-wellington-fl/\">24-hour emergency locksmiths in Wellington</a>. If a child or pet is locked in a car, call 911 first.</p>", faqs: [{"q": "Is there a 24-hour locksmith in Wellington, FL?", "a": "Yes. Pop-A-Lock of Palm Beach, A Local Locksmith and South Shore Locksmiths advertise 24/7 service for home and car lockouts in Wellington. See our emergency locksmith guide for phone numbers."}, {"q": "Do locksmiths need a license in Florida?", "a": "No. Florida has no professional licensing for locksmiths, so check reviews, ask for ID and the legal business name, and get the full price in writing before work starts."}], noun: "Locksmiths", re: /locksmith|key cutting/i, blurb: "home and car lockouts, rekeying, lock changes, car keys and safes", tips: ["Save a vetted locksmith number before you need one", "Get the total price, including the service call and after-hours fees, before anyone is dispatched", "Rekey your locks when you move into a new home"] },
  { slug: "tree-service", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Tree service in Wellington: what to know</h2><p>Schedule storm pruning in spring, before hurricane season starts June 1, and ask for structural pruning rather than topping. For palms, UF/IFAS advises removing only fully brown fronds; skip the \"hurricane cut.\" Wellington does not pick up debris from tree companies, stumps or trunks, so make sure your quote includes haul-away.</p><p>Read our full guide to <a href=\"/blog/tree-trimming-tree-removal-wellington-fl/\">tree trimming and tree removal in Wellington</a>, including Florida's dangerous tree law and FPL power line rules.</p>", faqs: [{"q": "Do I need a permit to remove a tree in Wellington?", "a": "Check with the Village of Wellington and your HOA first. Under Florida Statute 163.045, single-family homeowners with signed documentation from an ISA certified arborist or Florida licensed landscape architect that a tree poses an unacceptable risk cannot be required to get a permit or replant."}, {"q": "Will Wellington pick up tree debris?", "a": "Wellington collects vegetation weekly in pieces under 6 feet and 50 lbs, but not limbs over 10 inches thick or debris from tree companies, removals, stumps or trunks."}], noun: "Tree Services", re: /tree serv|stump|arborist/i, blurb: "tree trimming, palm trimming, tree removal, stump grinding and storm cleanup", tips: ["Look for an ISA Certified Arborist and ask for proof of liability and workers comp insurance", "Get the scope in writing, including debris haul-away and stump grinding", "Avoid anyone who recommends topping trees or hurricane-cutting palms"] },
  { slug: "roofers", noun: "Roofers", re: /roof/i, blurb: "tile, shingle and metal roofs, repairs, replacements and storm damage", tips: ["Check the contractor's Florida roofing license and insurance", "Ask who handles the permit and your HOA approval", "Get photos of any damage and a written scope before work starts, especially for insurance claims"] },
  { slug: "pest-control", noun: "Pest Control Companies", re: /pest|critter|wildlife/i, blurb: "ants, termites, roaches, rodents, mosquitoes and wildlife removal", tips: ["Ask whether treatments are pet and child friendly", "Compare one-time treatments with quarterly plans", "Termite inspections are worth scheduling before buying a home"] },
  { slug: "electricians", noun: "Electricians", re: /electric/i, blurb: "electrical repairs, panel upgrades, lighting, generators and EV chargers", tips: ["Hire a licensed Florida electrical contractor for anything beyond basic fixtures", "Ask about whole-home generators and surge protection before hurricane season", "Get permits pulled for panel upgrades and new circuits"] },
  { slug: "pool-service", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Pool service in Wellington: what to know</h2><p>Wellington's heat, summer storms and heavy rain mean pools need steady care year round. Most homeowners use a weekly service that balances chemicals, skims and brushes, empties baskets and checks equipment. Bigger jobs, such as pump and heater replacement, leak detection, acid washing and full resurfacing, usually go to a renovation contractor.</p><p>Pool resurfacing (plaster, quartz or pebble finishes) is typically needed every 10 to 15 years, or sooner if you see rough patches, stains or chipping. It's a good time to update tile and coping too. Wellington pools in HOA communities may need approval before changes to decks, screens or enclosures.</p>", faqs: [{"q": "How often should a pool be resurfaced in Wellington?", "a": "Most plaster, quartz and pebble pool finishes last about 10 to 15 years. Rough surfaces, staining, chipping or frequent algae are signs it's time to call a renovation contractor for a resurfacing quote."}, {"q": "What does weekly pool service include?", "a": "Weekly service usually covers chemical testing and balancing, skimming, brushing, vacuuming, emptying baskets and a quick equipment check. Confirm whether chemicals and filter cleaning are included in the price."}], noun: "Pool Service Companies", re: /pool/i, blurb: "weekly pool cleaning, equipment repair, pool resurfacing, supplies and renovations", tips: ["Ask what weekly service includes, such as chemicals and filter cleaning", "Get equipment checked before summer", "Ask about storm prep for pools during hurricane season", "Pool resurfacing (plaster, pebble or quartz finishes) is typically needed every 10 to 15 years; get at least two quotes and ask about tile and coping work at the same time"] },
  { slug: "landscaping", noun: "Landscaping and Lawn Care Companies", re: /landscap|lawn/i, blurb: "lawn mowing, landscape design, tree and palm trimming and irrigation", tips: ["Check your HOA's landscaping rules before major changes", "Ask about irrigation checks, especially during the dry season", "Schedule tree and palm trimming before hurricane season"] },
  { slug: "dentists", noun: "Dentists", re: /dent|orthodont|endodont|oral surg/i, cats: ["health"], blurb: "family, pediatric and cosmetic dentistry, orthodontics and root canals", tips: ["Call ahead to confirm your dental insurance is accepted", "Ask about new patient specials and emergency appointments", "Pediatric dentists are a good first stop for young kids"] },
  { slug: "doctors-urgent-care", noun: "Doctors, Hospitals and Urgent Care", re: /hospital|urgent|pediatrician|pediatric care|pediatrics|imaging|medical center/i, cats: ["health"], blurb: "hospitals, urgent care, pediatricians and diagnostic imaging", tips: ["For emergencies, call 911 or go to the nearest emergency room", "Urgent care is a good option for minor injuries and illnesses after hours", "Confirm insurance acceptance before your visit"] },
  { slug: "pediatricians", noun: "Pediatricians", re: /pediatrician/i, cats: ["health"], blurb: "well-child visits, vaccines, sick visits and sports physicals for babies, kids and teens", tips: ["Call ahead to confirm the practice is accepting new patients and takes your insurance", "Ask about same-day sick visits and after-hours phone lines", "Schedule back-to-school and sports physicals early in the summer", "For after-hours illness, Wellington has several urgent care centers; for emergencies call 911"] },
  { slug: "pharmacies", noun: "Pharmacies", re: /pharmac/i, cats: ["health"], blurb: "CVS, Walgreens and Publix pharmacies, late-night hours and the nearest 24-hour pharmacy", tips: ["Pharmacy counters usually close earlier than the store and many close 1:30 to 2 p.m. for lunch", "No Wellington pharmacy is currently open 24 hours; the Walgreens on Forest Hill Blvd stays open latest", "Ask your pharmacist about an emergency supply if you run out of a maintenance medication"] },
  { slug: "veterinarians", noun: "Veterinarians", re: /veterin|vet\b|animal/i, cats: ["pets", "equestrian"], blurb: "vets, animal hospitals and equine care", tips: ["Ask about after-hours and emergency options", "Bring vaccination and medical records to your first visit", "Wellington horse owners should keep an equine vet's number handy"] },
  { slug: "real-estate-agents", noun: "Real Estate Agents", re: /real estate|realty/i, blurb: "agents and brokerages who know Wellington neighborhoods, equestrian properties and seasonal rentals", tips: ["Ask which Wellington communities the agent knows best", "Equestrian and seasonal rental properties often need a specialist", "Ask for recent comparable sales before pricing or making an offer"] },
  { slug: "insurance-agents", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Insurance in Wellington: what to know</h2><p>Florida home insurance has changed a lot in recent years, so it pays to shop around. Captive agents represent one company, such as State Farm, Allstate or Florida Farm Bureau, while independent agencies can quote several carriers at once. Many Wellington homeowners also need separate flood coverage, since standard homeowners policies don't cover flood damage.</p><p>A wind mitigation inspection can lower Florida home premiums by documenting your roof, shutters and other storm features. Equestrian property owners should ask about farm, horse mortality and equine liability coverage, which not every agent writes.</p>", faqs: [{"q": "Do I need flood insurance in Wellington, FL?", "a": "Standard homeowners policies don't cover flood damage, so many Wellington homeowners buy separate flood insurance through the NFIP or a private carrier. Your lender may require it depending on your flood zone."}, {"q": "What is a wind mitigation inspection?", "a": "It's an inspection that documents storm-resistant features like roof straps, shutters and impact windows. Florida insurers offer premium discounts based on the report, so ask your agent whether one could lower your rate."}], noun: "Insurance Agents", re: /insurance/i, blurb: "home, auto, flood, life and business insurance agents", tips: ["Compare quotes from more than one agent, since Florida home insurance rates vary widely", "Ask about wind mitigation inspections, which can lower premiums", "Review your flood and hurricane coverage before June 1"] },
  { slug: "auto-repair", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Auto repair in Wellington: what to know</h2><p>Most of Wellington's independent repair shops sit in the light-industrial areas off Fortune Way and Fairlane Farms Road, just south of Forest Hill Boulevard. Several specialize in European and luxury vehicles, which is useful in a town full of them. Quick-lube and chain shops are a few minutes north on State Road 7 in Royal Palm Beach.</p><p>South Florida heat is hard on batteries, tires and air conditioning, so many drivers have AC systems checked before summer. Ask for a written estimate before work begins, and ask whether the shop uses OEM or aftermarket parts.</p>", faqs: [{"q": "Where are auto repair shops in Wellington?", "a": "Most independent shops are in the Fortune Way and Fairlane Farms Road business areas off Forest Hill Blvd. Chain quick-lube and brake shops are nearby on State Road 7 in Royal Palm Beach."}, {"q": "Are there shops in Wellington that work on European cars?", "a": "Yes. Several Wellington shops, including WBA Performance and Wellington Auto Service, service European and specialty vehicles. Call ahead to confirm they work on your make."}], noun: "Auto Repair Shops and Tire Stores", re: /auto|tire|car dealer/i, blurb: "auto repair, tires, maintenance and dealer service", tips: ["Ask for a written estimate before repairs begin", "Ask whether the shop works on your make, including classic or European cars", "Horse trailer owners should ask about trailer repair and maintenance"] },
  { slug: "gyms", noun: "Gyms and Fitness Studios", re: /gym|fitness|pilates|kickbox|wellness/i, blurb: "gyms, Pilates, kickboxing and boutique fitness studios", tips: ["Most gyms offer a free trial class or day pass", "Ask about contract length and cancellation terms", "Season brings more crowds, so check off-peak hours"] },
  { slug: "hair-salons", noun: "Hair Salons", re: /hair|salon suites|beauty salon/i, blurb: "haircuts, color, styling and blowouts", tips: ["Book color and big appointments a few weeks ahead in season", "Ask for a consultation before major color changes", "Salon suites are a good way to find independent stylists"] },
  { slug: "nail-salons", noun: "Nail Salons", re: /nail/i, blurb: "manicures, pedicures, gel and lashes", tips: ["Walk-ins are easier on weekday mornings", "Ask about sanitation practices and tool sterilization", "Book ahead before holidays and events"] },
  { slug: "med-spas", guide: "<h2 style=\"font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px\">Choosing a med spa in Wellington</h2><p>Wellington's med spas cluster along Forest Hill Boulevard, South Shore Boulevard and State Road 7. Common treatments include neurotoxins like Botox and Dysport, dermal fillers, laser hair removal, IPL and BBL photofacials, microneedling, HydraFacials and body contouring. Many also offer wellness services such as IV therapy and medical weight loss.</p><p>In Florida, injectables should be performed by or under the supervision of a licensed physician, physician assistant or nurse. Ask who will perform your treatment, what training they have and which devices they use, and book a consultation before committing to a package.</p>", faqs: [{"q": "What treatments do Wellington med spas offer?", "a": "Wellington med spas commonly offer Botox and Dysport, dermal fillers, laser hair removal, IPL and BBL photofacials, microneedling, Morpheus8, HydraFacials, CoolSculpting and wellness services like IV therapy."}, {"q": "How do I choose a safe med spa?", "a": "Ask who performs injectables and lasers and what their medical license and training are, confirm a physician oversees treatments, and start with a consultation before buying a package."}], noun: "Med Spas and Beauty Spas", re: /med spa|beauty spa/i, blurb: "facials, injectables, laser treatments and skin care", tips: ["Ask who performs injectables and their credentials", "Book a consultation before committing to a treatment plan", "Ask about package pricing for laser treatments"] },
  { slug: "water-damage-restoration", noun: "Water Damage and Mold Restoration Companies", re: /water damage|restoration|mold/i, cats: ["home"], blurb: "water extraction, drying, mold remediation and storm and fire damage cleanup", tips: ["Stop the water at the main shutoff and take photos before cleanup starts, for your insurance claim", "Ask whether the company is IICRC certified and whether it bills your insurer directly", "Drying should start within 24 to 48 hours to limit mold growth"] },
  { slug: "contractors-handyman", noun: "Contractors and Handyman Services", re: /handyman|general contractor|remodel/i, cats: ["home"], blurb: "handyman repairs, remodeling, additions and general contracting", tips: ["Check the contractor's Florida license on myfloridalicense.com before hiring", "Ask who pulls permits and handles HOA approval", "Get a written scope, price and payment schedule before work starts"] },
  { slug: "painters", noun: "House Painters", re: /paint/i, cats: ["home"], blurb: "interior and exterior house painting, cabinet painting and pressure washing", tips: ["Check your HOA's approved exterior color list before choosing paint", "Ask whether pressure washing and surface repairs are included in the quote", "Exterior painting is easiest to schedule in the drier winter months"] },
  { slug: "flooring", noun: "Flooring Stores and Installers", re: /floor|carpet & tile/i, cats: ["home"], blurb: "tile, hardwood, luxury vinyl and carpet sales and installation", tips: ["Ask for in-home samples so you can see colors in your own light", "Confirm whether removal of old flooring and furniture moving is included", "Many Wellington condos and HOAs require sound underlayment for upper floors"] },
  { slug: "carpet-cleaning", noun: "Carpet Cleaning Companies", re: /carpet clean/i, cats: ["home"], blurb: "carpet, upholstery, tile and grout cleaning", tips: ["Ask how long carpets take to dry before you can walk on them", "Ask whether pet stain and odor treatment costs extra", "Get a price per room or per square foot in writing"] },
  { slug: "movers", noun: "Moving Companies", re: /moving|movers/i, cats: ["home"], blurb: "local and long-distance moves, packing and storage", tips: ["Book early for summer and the end of season in spring, when Wellington moves peak", "Get an in-home or video estimate rather than a phone quote", "Check the mover's Florida registration with FDACS and its USDOT number for interstate moves"] },
  { slug: "dermatologists", noun: "Dermatologists", re: /dermatolog/i, cats: ["health"], blurb: "skin checks, skin cancer treatment, Mohs surgery and cosmetic dermatology", tips: ["Schedule a yearly skin check, especially with Florida sun exposure", "Call ahead to confirm your insurance and whether a referral is needed", "Ask whether cosmetic treatments are done by the doctor or another provider"] },
  { slug: "physical-therapy", noun: "Physical Therapy Clinics", re: /physical therap/i, cats: ["health"], blurb: "physical therapy, sports rehab and injury recovery", tips: ["Florida allows direct access to physical therapy for a limited time without a referral, but your insurance may still require one", "Ask how long each visit lasts and how much one-on-one time you get", "Bring imaging reports and a list of medications to your first visit"] },
  { slug: "swim-lessons", noun: "Swim Schools and Swim Lessons", re: /swim/i, cats: ["fitness"], blurb: "year-round swim lessons for babies, kids and adults", tips: ["Ask about class size and instructor-to-student ratios", "Ask whether the pool is heated for winter lessons", "Water safety skills matter in a town full of lakes, canals and backyard pools"] },
  { slug: "tutoring", noun: "Tutoring Centers", re: /tutor|kumon|mathnasium/i, cats: ["services"], blurb: "math and reading tutoring, homework help and test prep", tips: ["Ask whether the center gives a free assessment before enrolling", "Ask how progress is tracked and shared with parents", "Ask about summer programs to keep skills sharp between school years"] },
  { slug: "self-storage", noun: "Self Storage Facilities", re: /storage/i, cats: ["services", "home"], blurb: "climate-controlled storage units, vehicle storage and moving storage", tips: ["Choose climate-controlled units for furniture, electronics and papers in Florida's humidity", "Ask about access hours, gate security and move-in specials", "Check whether your homeowners or renters insurance covers stored items"] },
  { slug: "accountants", noun: "CPAs and Accountants", re: /cpa|accounting/i, cats: ["services"], blurb: "tax preparation, bookkeeping and business accounting", tips: ["Book tax appointments early, since CPAs fill up from February through April", "Look up a CPA's license on myfloridalicense.com", "Ask whether the firm handles both personal and business returns"] },
  { slug: "tack-shops", noun: "Tack Shops and Equestrian Supply", re: /tack|feed and supply/i, cats: ["equestrian"], blurb: "saddles, riding apparel, horse care products, feed and show supplies", tips: ["Shops are busiest during the Winter Equestrian Festival, January through March", "Ask about saddle fitting and consignment programs", "Many shops offer delivery to show grounds and barns"] }
];
const SVC_CATS = ["home", "health", "pets", "realestate", "fitness", "beauty", "services", "equestrian"];
const servicePagesBuilt = [];
for (const sp of SERVICE_PAGES) {
  const list = places.filter(p => (sp.cats || SVC_CATS).includes(p.cat) && sp.re.test(p.type + " " + p.name));
  if (list.length < 2) continue;
  servicePagesBuilt.push({ ...sp, count: list.length });
  const url = `/services/${sp.slug}/`;
  const faqs = [
    { q: `How do I find the best ${sp.noun.toLowerCase()} in Wellington, FL?`, a: `Start with providers based in or regularly serving Wellington, check licensing and reviews, and get more than one quote for bigger jobs. This page lists ${list.length} options for ${sp.blurb}.` },
    ...(sp.faqs || []),
    { q: `Do these ${sp.noun.toLowerCase()} serve all of Wellington?`, a: `Most serve all Wellington ZIP codes, including 33414, 33449 and 33467, plus nearby Royal Palm Beach, Loxahatchee and Lake Worth. Call to confirm they cover your address.` }
  ];
  const intro = listIntro(`<p>Looking for the best ${sp.noun.toLowerCase()} in Wellington, Florida? Here are ${list.length} local providers for ${sp.blurb} in and around Wellington, with addresses and phone numbers where available.</p>${sp.guide || ""}<h2 style="font-family:var(--serif);font-weight:500;font-size:24px;margin:22px 0 8px">Tips for hiring ${sp.noun.toLowerCase()} in Wellington</h2><ul>${sp.tips.map(t => `<li>${t}</li>`).join("")}</ul><p>Own one of these businesses? <a href="/add-your-business/">Claim or add your listing</a> for free. Want to be the featured provider on this page? <a href="/advertise/">See sponsorship options</a>.</p>`)
    + `<div class="prose prose-narrow" style="margin:28px 0"><h2 style="font-family:var(--serif);font-weight:500;font-size:24px">Frequently asked questions</h2>${faqs.map(f => `<h3 style="font-size:17px;margin:16px 0 4px">${f.q}</h3><p>${f.a}</p>`).join("")}</div>`;
  directoryPage({
    urlPath: url, crumbs: [["Home", "/"], ["Local services", "/services/"], [sp.noun, url]],
    h1: `Best ${sp.noun} in Wellington, FL`, sub: `Local ${sp.noun.toLowerCase()} serving Wellington and the western communities: ${sp.blurb}.`,
    title: `Best ${sp.noun} in Wellington, FL (${new Date(BUILD_DATE).getFullYear()} Guide)`,
    description: `Find the best ${sp.noun.toLowerCase()} in Wellington, Florida: ${list.length} local options for ${sp.blurb}, with addresses, phone numbers and hiring tips.`,
    list, showFilters: false, intro,
    // AdSense quality: small service pages (under 5 listings) stay live for visitors but are kept out of Google's index.
    noindex: list.length < 5
  });
}
const serviceLinks = `<div class="prose prose-narrow" style="margin-bottom:24px"><h2 style="font-family:var(--serif);font-weight:500;font-size:24px">Browse by service</h2><p>${SERVICE_PAGES.filter(sp => places.filter(p => (sp.cats || SVC_CATS).includes(p.cat) && sp.re.test(p.type + " " + p.name)).length >= 2).map(sp => `<a href="/services/${sp.slug}/">${sp.noun}</a>`).join(" &middot; ")}</p></div>`;
directoryPage({
  urlPath: "/services/", crumbs: [["Home", "/"], ["Local services", "/services/"]],
  h1: "Local services in Wellington, FL", sub: "AC and plumbing, pool service, dentists, doctors, veterinarians and real estate, serving Wellington and the western communities.",
  title: "Wellington, FL Local Services: AC, Plumbers, Pool Service, Dentists, Vets and More",
  description: "Find local services in Wellington, Florida: air conditioning repair, plumbers, pool service, dentists, pediatricians, urgent care, veterinarians and real estate offices.",
  list: places.filter(p => ["home", "health", "pets", "realestate", "fitness", "beauty", "schools", "services"].includes(p.cat)),
  intro: listIntro(`<p>From AC repair in the middle of August to a pediatrician on a Saturday morning, these are local providers in and around Wellington. Listings include the business address and phone where available. Own a Wellington business? <a href="/add-your-business/">Add it free</a>, and providers can claim their listing to add hours, photos and services.</p>`) + serviceLinks
});

// ---------- Equestrian guide ----------
{
  const eq = places.filter(p => p.cat === "equestrian");
  const crumbs = [["Home", "/"], ["Equestrian", "/equestrian/"]];
  const body = pageHead(crumbs, "Wellington's equestrian season: a local's guide", "When the shows run, where to watch, and how to enjoy the winter season like a local.") + `<div class="wrap">${sponsor()}</div>
<div class="wrap body-grid"><article class="prose">
  <p class="lede">Every winter, Wellington becomes the center of the horse world. Here is how the season works and where to go.</p>
  <h2>The big three venues</h2>
  <p><a href="/places/wellington-international/">Wellington International</a> hosts the Winter Equestrian Festival, which runs January 6 to April 4, 2027. The <a href="/places/national-polo-center/">National Polo Center</a> hosts the Palm Beach polo season from December 27, 2026 to May 2, 2027. The Adequan Global Dressage Festival runs January 14 to April 4, 2027. For 2027, Wellington International lists it at Wellington International South, 14001 Gracida Street, the new section of the showgrounds, rather than at <a href="/places/global-dressage-festival/">Equestrian Village</a> on South Shore Boulevard.</p>
  <h2>Plan your season</h2>
  <ul><li><a href="/blog/wellington-horse-show-schedule-2027-wef-dressage-polo-calendar/">2027 horse show calendar</a>: every week of WEF, dressage and polo, with a date finder</li><li><a href="/blog/show-jumping-explained-scoring-faults-jump-offs-wef-wellington/">Show jumping explained</a>: scoring, faults and jump-offs, with a course you can ride</li><li><a href="/blog/dressage-explained-scoring-movements-freestyle-wellington/">Dressage explained</a>: the arena letters, the movements and how the scores work</li><li><a href="/blog/polo-rules-explained-beginners-guide-wellington/">Polo rules explained</a>: chukkers, handicaps and the line of the ball</li></ul>
  <h2>Tips for first-time spectators</h2>
  <ul><li>Weekend evening grand prix classes and Sunday polo are the most social and the most crowded.</li><li>Many daytime classes are free or low cost to watch, so weekday visits are a great way to start.</li><li>Expect heavier traffic on South Shore Boulevard, Pierson Road and 120th Avenue South during the season.</li><li>Dress for sun, and bring cash or a card for food vendors.</li></ul>
  <h2>Season calendar</h2>
  <ul>${events.map(e => `<li><a href="/events/#${e.slug}">${esc(e.title)}</a>: ${e.dateNote ? esc(e.dateNote) : fmtDate(e.start) + (e.end && e.end !== e.start ? " to " + fmtDate(e.end) : "")}</li>`).join("")}</ul>
  <h2>Equestrian venues in the directory</h2>
</article><aside><div class="sticky-rail">${sponsor("rect")}</div></aside></div>
<section class="wrap" style="padding-bottom:48px"><div class="listings">${eq.map(listingCard).join("")}</div></section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
  add("/equestrian/", layout({ title: "Wellington Equestrian Season Guide 2026 to 2027: WEF, Polo and Dressage", description: "When and where to watch the Winter Equestrian Festival, Sunday polo and the Global Dressage Festival in Wellington, FL, plus spectator tips from locals.", urlPath: "/equestrian/", body, jsonld: [crumbsLD(crumbs)] }), "0.9");
}

// ---------- Place pages ----------
const AREA_TEXT = {
  "Wellington Trace": "in the Wellington Trace shopping area, a cluster of local restaurants and shops in central Wellington near the Courtyard Shops",
  "Forest Hill Blvd": "on Forest Hill Boulevard, Wellington's main east-west corridor lined with the village's busiest plazas",
  "State Road 7": "along the State Road 7 corridor on Wellington's eastern edge, near The Mall at Wellington Green",
  "Wellington Green": "in the Wellington Green area beside The Mall at Wellington Green on State Road 7",
  "South Shore Blvd": "on South Shore Boulevard, close to the equestrian district and the Wellington International showgrounds",
  "Polo Club Rd": "near Polo Club Road in the heart of Wellington's equestrian and polo community",
  "Fairlane Farms": "on Fairlane Farms Road near Wellington's commerce and business park area",
  "Town Center": "at Wellington Town Center on Forest Hill Boulevard, next to Lake Wellington",
  "Equestrian Preserve": "in Wellington's Equestrian Preserve, the heart of the village's horse country",
  "Pierson Road": "on Pierson Road in the western part of the village",
  "K-Park": "on the K-Park site at State Road 7 and Stribling Way",
  "National Polo Center": "at the National Polo Center on 120th Avenue South"
};
const CAT_TIPS = {
  restaurants: ["Hours and menus change, so check the restaurant's website or call ahead before you go", "Weekend evenings and the winter equestrian season are the busiest times", "Many Wellington restaurants offer takeout and delivery through their own sites"],
  home: ["Ask whether the company is licensed and insured in Florida before work begins", "Get a written estimate, and compare at least two quotes for bigger jobs", "Ask about maintenance plans, which can lower costs over time"],
  health: ["Call ahead to confirm they accept your insurance", "Ask about new patient availability and wait times", "For emergencies, call 911 or go to the nearest emergency room"],
  pets: ["Call ahead to confirm new patient availability", "Bring your pet's vaccination and medical records to the first visit", "Ask about after-hours and emergency options"],
  realestate: ["Ask which Wellington neighborhoods the agent knows best", "Equestrian and seasonal rental properties often need a specialist", "Ask for recent comparable sales before pricing or making an offer"]
};
const listJoin = (a) => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
for (const p of places) {
  const listUrl = p.cat === "restaurants" ? "/restaurants/" : `/directory/?cat=${p.cat}`;
  const crumbs = [["Home", "/"], [catLabel(p.cat), listUrl], [p.name, `/places/${p.slug}/`]];
  const sameType = places.filter(x => x.slug !== p.slug && x.cat === p.cat && (p.cuisine ? x.cuisine === p.cuisine : x.type === p.type)).slice(0, 4);
  const nearby = places.filter(x => x.slug !== p.slug && p.area && x.area === p.area && !sameType.includes(x)).slice(0, 4);
  const more = sameType.length + nearby.length < 4 ? places.filter(x => x.slug !== p.slug && x.cat === p.cat && !sameType.includes(x) && !nearby.includes(x)).slice(0, 4 - sameType.length - nearby.length) : [];
  const street = p.address && /^\d/.test(p.address) ? p.address : "";
  const addrParts = street.match(/^(.*),\s*([^,]+),\s*FL\s*(\d{5})$/);
  const isNearby = (p.area || "").includes("nearby");
  const city = isNearby && p.address ? p.address.split(",").slice(-2, -1)[0].trim() : "Wellington";
  const areaText = AREA_TEXT[p.area] || (isNearby ? `a short drive from Wellington in ${city}` : "in Wellington, Florida");
  const kind = p.cat === "restaurants" ? (p.cuisine ? p.cuisine.toLowerCase() + " " : "") + (/(bar|tavern|saloon|lounge)/i.test(p.type) ? "spot" : "restaurant") : p.type.toLowerCase();
  const tips = (p.tips && p.tips.length ? p.tips : CAT_TIPS[p.cat] || []);
  const faq = [
    { q: `Where is ${p.name} located?`, a: p.address ? `${p.name} is located at ${p.address}, ${areaText}.` : `${p.name} is ${areaText}. Use the directions button for the exact location.` },
    ...(p.cat === "restaurants" ? [{ q: `What kind of food does ${p.name} serve?`, a: `${p.name} is a ${p.type.toLowerCase()} spot in ${city}. ${p.desc}${p.offerings && p.offerings.length ? " Highlights include " + listJoin(p.offerings.slice(0, 5).map(o => o.toLowerCase())) + "." : ""}` }] : [{ q: `What does ${p.name} offer?`, a: p.offerings && p.offerings.length ? `${p.name} offers ${listJoin(p.offerings.slice(0, 6).map(o => o.toLowerCase()))}. ${p.desc}` : `${p.name} is listed under ${catLabel(p.cat).toLowerCase()} (${p.type.toLowerCase()}). ${p.desc}` }]),
    ...(p.website ? [{ q: `Does ${p.name} have a website?`, a: `Yes. The official website for ${p.name} is ${hostOf(p.website)}.` }] : []),
    { q: `What are ${p.name}'s hours?`, a: p.hours ? `${p.name} hours: ${p.hours}. Hours can change on holidays and during season, so ${p.phone ? "call " + p.phone : "check ahead"} to confirm.` : p.website ? `Hours can change seasonally, so check ${hostOf(p.website)} or call ahead before visiting.` : `Hours can change seasonally, so call ahead or check the business's official listing before visiting.` },
    ...(p.phone ? [{ q: `What is the phone number for ${p.name}?`, a: `You can reach ${p.name} at ${p.phone}.` }] : [])
  ];
  const ldPlace = {
    "@context": "https://schema.org", "@type": p.schema || "LocalBusiness", name: p.name, description: p.desc, url: `${SITE}/places/${p.slug}/`, ...(p.photos && p.photos.length ? { image: p.photos.map(ph => `${SITE}/assets/photos/${p.slug}/${ph.file}`) } : p.pphotos && p.pphotos.length ? { image: p.pphotos.map(u => SITE + u) } : {}),
    ...(addrParts ? { address: { "@type": "PostalAddress", streetAddress: addrParts[1], addressLocality: addrParts[2], addressRegion: "FL", postalCode: addrParts[3], addressCountry: "US" } } : { address: { "@type": "PostalAddress", addressLocality: isNearby ? city : "Wellington", addressRegion: "FL", addressCountry: "US" } }),
    ...(p.phone ? { telephone: p.phone } : {}), ...(p.openingHours ? { openingHours: p.openingHours } : {}), ...(p.priceRange ? { priceRange: p.priceRange } : {}), ...(p.cuisine ? { servesCuisine: p.cuisine } : {}), ...(p.website ? { sameAs: [p.website] } : {})
  };
  const ldFaq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
  const telHref = p.phone ? "tel:+1" + p.phone.replace(/\D/g, "").replace(/^1/, "") : "";
  const actions = `<div class="pl-actions"><a class="btn btn-primary" href="${mapsLink(p)}" rel="noopener" target="_blank">Get directions</a>${p.phone ? `<a class="btn btn-ghost" href="${telHref}">Call ${esc(p.phone)}</a>` : ""}${p.website ? `<a class="btn btn-ghost" href="${esc(p.website)}" rel="noopener nofollow" target="_blank">Visit website</a>` : ""}${p.premium && p.booking ? `<a class="btn btn-gold" href="${esc(p.booking)}" rel="noopener" target="_blank">Book now</a>` : ""}</div>`;
  const facts = `<dl class="pl-facts">
      <div><dt>Category</dt><dd><a href="${listUrl}">${esc(catLabel(p.cat))}</a></dd></div>
      <div><dt>Type</dt><dd>${esc(p.type)}</dd></div>
      <div><dt>${p.address ? "Address" : "Area"}</dt><dd>${esc(p.address || p.area || "Wellington, FL")}</dd></div>
      ${p.hours ? `<div><dt>Hours</dt><dd>${esc(p.hours)}</dd></div>` : ""}
      ${p.phone ? `<div><dt>Phone</dt><dd><a href="${telHref}">${esc(p.phone)}</a></dd></div>` : ""}
      ${p.website ? `<div><dt>Website</dt><dd><a href="${esc(p.website)}" rel="noopener nofollow" target="_blank">${esc(hostOf(p.website))}</a></dd></div>` : ""}
    </dl>`;
  const miniList = (title, list) => list.length ? `<section class="pl-section"><h2>${title}</h2><ul class="pl-mini">${list.map(x => `<li><a href="/places/${x.slug}/"><strong>${esc(x.name)}</strong><span>${esc(x.type)}${x.area ? " &middot; " + esc(x.area) : ""}</span></a></li>`).join("")}</ul></section>` : "";
  const extras = [p.hours ? "Hours" : "", p.phone ? "Phone" : "", p.cat === "restaurants" ? "Menu" : "", street ? "Address" : ""].filter(Boolean).slice(0, 3);
  const nameHasCity = new RegExp(city, "i").test(p.name);
  const lead = nameHasCity ? `${p.name} in ${city}, FL` : `${p.name} ${city}, FL`;
  const title = p.title || ((p.hours || p.phone) && p.cat !== "coming-soon" ? `${lead}: ${extras.join(", ").replace(/, ([^,]*)$/, " & $1")}` : `${p.name}, ${city} FL: ${p.type}${p.cat === "restaurants" && street ? ", " + street.split(",")[0] : ""}`);
  const body = `
<section class="pl-head"><div class="wrap">
  ${crumbsHTML(crumbs)}
  <div class="pl-title">${p.premium && p.logo ? `<img class="pl-logo" src="${p.logo}" alt="${esc(p.name)} logo" width="88" height="88">` : ""}<div>${p.premium ? '<span class="pill feat">Featured</span> ' : ""}<span class="pill ver" style="background:rgba(255,255,255,.14);color:#fff">${esc(catLabel(p.cat))}</span><h1>${esc(p.name)}</h1><p>${esc(p.type)}${p.area ? " &middot; " + esc(p.area) : ""}</p></div></div>
  ${actions}
</div></section>
<div class="wrap">${sponsor()}</div>
<div class="wrap pl-grid">
  <article class="pl-main">
    <section class="pl-section"><h2>About ${esc(p.name)}</h2>
      ${p.status ? `<p class="pl-lede" style="border-left:4px solid #c9a227;padding-left:12px"><strong>Status:</strong> ${esc(p.status)}</p>` : ""}
      <p class="pl-lede">${esc(p.desc)}</p>
      ${p.about ? String(p.about).split(/\n\s*\n/).map(x => `<p>${esc(x)}</p>`).join("") : ""}
      <p>${esc(p.name)} is ${areaText}. ${p.cat === "restaurants" ? `It is one of ${places.filter(x => x.cat === "restaurants").length} places to eat and drink in our <a href="/restaurants/">Wellington restaurant guide</a>${p.cuisine ? `, and part of the village's ${esc(p.cuisine)} dining scene` : ""}.` : `Browse more ${esc(catLabel(p.cat).toLowerCase())} in our <a href="${listUrl}">Wellington directory</a>.`}</p>
      ${p.link ? `<p><a href="${p.link}">Read our full guide</a></p>` : ""}
    </section>
    ${p.premium && p.deals ? `<section class="pl-section pl-deal"><h2>Current special</h2><p>${esc(p.deals)}</p>${p.booking ? `<a class="btn btn-primary" href="${esc(p.booking)}" rel="noopener" target="_blank">Book now</a>` : ""}</section>` : ""}
    ${p.premium && p.pphotos && p.pphotos.length ? `<section class="pl-section"><h2>Photos of ${esc(p.name)}</h2><div class="pl-gallery">${p.pphotos.map((u, i) => `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(p.name)} photo ${i + 1}" loading="lazy" decoding="async"></a>`).join("")}</div><p class="small">Photos provided by ${esc(p.name)}.</p></section>` : ""}
    ${p.premium && (p.facebook || p.instagram) ? `<section class="pl-section"><h2>Follow ${esc(p.name)}</h2><p class="pl-social">${p.facebook ? `<a href="${esc(p.facebook)}" rel="noopener nofollow" target="_blank">Facebook</a>` : ""}${p.instagram ? `<a href="${esc(p.instagram)}" rel="noopener nofollow" target="_blank">Instagram</a>` : ""}</p></section>` : ""}
    ${p.photos && p.photos.length ? `<section class="pl-section"><h2>Photos of ${esc(p.name)}</h2><div class="pl-photos">${p.photos.map(ph => `<figure><a href="/assets/photos/${p.slug}/${ph.file}" target="_blank" rel="noopener"><img src="/assets/photos/${p.slug}/${ph.file}" alt="${esc(ph.alt)}" width="${ph.w}" height="${ph.h}" loading="lazy" decoding="async"></a><figcaption>${esc(ph.caption)}</figcaption></figure>`).join("")}</div><p class="small">Photos by WellingtonList${p.photoDate ? ", " + esc(p.photoDate) : ""}.${p.cat === "restaurants" ? " Menus and prices can change." : ""}</p></section>` : ""}
    ${p.offerings && p.offerings.length ? `<section class="pl-section"><h2>${p.cat === "restaurants" ? "What to try" : "Services and highlights"}</h2><ul class="tips">${p.offerings.map(o => `<li>${esc(o)}</li>`).join("")}</ul></section>` : ""}
    ${p.hours ? `<section class="pl-section"><h2>Hours</h2><p>${esc(p.hours)}</p><p class="small">Hours can change on holidays and during the winter season. ${p.phone ? `Call <a href="${telHref}">${esc(p.phone)}</a> to confirm before you go.` : "Confirm with the business before you go."}</p></section>` : ""}
    ${(postsByPlace[p.slug] || []).length ? `<section class="pl-section"><h2>Featured in our Wellington guides</h2><ul class="tips">${postsByPlace[p.slug].slice(0, 6).map(x => `<li><a href="/blog/${x.slug}/">${esc(x.h1)}</a></li>`).join("")}</ul></section>` : ""}
    ${tips.length ? `<section class="pl-section"><h2>Good to know</h2><ul class="tips">${tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul></section>` : ""}
    <section class="pl-section"><h2>Frequently asked questions</h2><div class="faq" style="margin-top:0">${faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div></section>
    ${miniList(p.cuisine ? `More ${esc(p.cuisine)} spots in Wellington` : `Similar ${esc(catLabel(p.cat).toLowerCase())}`, sameType.concat(more))}
    ${miniList(`Also ${p.area && !isNearby ? "on " + esc(p.area) : "nearby"}`, nearby)}
    ${p.checked ? `<p class="small">Listing details last checked ${esc(p.checked)}${p.sources && p.sources.length ? ` using ${p.sources.slice(0, 2).map(u => esc(hostOf(u))).join(" and ")}` : ""}. Spot something out of date? Let us know below.</p>` : ""}
    <div class="claim">Own or manage ${esc(p.name)}? <a href="/add-your-business/?claim=${p.slug}">Claim this listing</a> to add photos, hours and your menu or services, or <a href="/add-your-business/?claim=${p.slug}">suggest an edit</a>.</div>
  </article>
  <aside><div class="sticky-rail">
    <div class="pl-card">
      <h2>At a glance</h2>
      ${facts}
      <a class="btn btn-primary" style="width:100%" href="${mapsLink(p)}" rel="noopener" target="_blank">Get directions</a>
    </div>
  </div></aside>
</div>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
  const firstSentence = p.desc.split(/(?<=[a-z]{3}\.)\s/)[0];
  const cut = (t, n) => t.length <= n ? t : t.slice(0, n - 3).replace(/[\s,;:]+\S*$/, "") + "...";
  let tail = [street ? `${street.split(",")[0]}, ${city}.` : "", p.phone ? `Call ${p.phone}.` : ""].filter(Boolean).join(" ");
  if (p.hours && (tail + p.hours).length < 75) tail = `${tail} Hours: ${p.hours.replace(/\.$/, "")}.`.trim();
  const budget = Math.max(80, 158 - tail.length - 1);
  let desc = cut(firstSentence, budget);
  if ((desc + " " + tail).length <= 160) desc = (desc + " " + tail).trim();
  if (p.meta) desc = p.meta;
  // AdSense quality (Nov 2026): individual listing pages are templated directory pages, so they stay live for visitors
  // but are kept out of Google's index and the sitemap. Set INDEX_PLACE_PAGES = true to index them again.
  const INDEX_PLACE_PAGES = false;
  const placeholder = !INDEX_PLACE_PAGES || p.cat === "coming-soon" || /^(permanently closed|closed|coming soon|under construction|signed for|announced for)/i.test(p.status || "");
  const html = layout({ title, description: desc, urlPath: `/places/${p.slug}/`, body, jsonld: [crumbsLD(crumbs), ldPlace, ldFaq], noindex: placeholder });
  if (placeholder) write(`places/${p.slug}/index.html`, html); else add(`/places/${p.slug}/`, html, "0.6");
}

// ---------- Events ----------
{
  const crumbs = [["Home", "/"], ["Events", "/events/"]];
  const evLD = events.map(e => ({ "@context": "https://schema.org", "@type": "Event", name: e.title, startDate: e.start, endDate: e.end || e.start, eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", description: e.desc,
    location: { "@type": "Place", name: e.venue, address: e.address || "Wellington, FL" }, ...(e.url ? { url: e.url } : {}),
    image: [e.image ? SITE + e.image : SITE + "/assets/og.jpg"],
    organizer: { "@type": "Organization", name: e.organizer || e.venue, url: e.organizerUrl || e.url || SITE + "/events/" },
    performer: { "@type": "PerformingGroup", name: e.performer || e.title },
    offers: { "@type": "Offer", url: e.url || SITE + "/events/#" + e.slug, availability: "https://schema.org/InStock", validFrom: e.start, ...(e.price !== undefined ? { price: String(e.price), priceCurrency: "USD" } : {}) } }));
  const body = pageHead(crumbs, "Events in Wellington, FL", "Horse shows, polo, festivals and community events happening in and around Wellington.") + `<div class="wrap">${sponsor()}</div>
<div class="wrap body-grid"><div>
  <div class="prose" style="margin:28px 0 8px"><p>Wellington's calendar is busiest from January through April, when the <a href="/blog/winter-equestrian-festival-2027-guide/">Winter Equestrian Festival</a>, polo at the National Polo Center and the Global Dressage Festival bring riders and visitors from around the world. The rest of the year, free concerts and movie nights at the <a href="/blog/wellington-amphitheater-events-guide/">Wellington Amphitheater</a>, holiday events and village festivals fill the schedule. Below are upcoming events we've confirmed with organizers; dates can change, so check the event link before you go.</p><p class="ax-callink"><a href="/events/calendar/">See the month-by-month calendar</a>, with Sunday polo, nearby outings and resident deadlines.</p></div>
  <ul class="event-list">${events.map(e => `<li class="event-item" id="${e.slug}"><div class="date">${dateChip(e, true)}</div>
    <div><h3>${esc(e.title)}</h3><div class="when">${e.dateNote ? esc(e.dateNote) : fmtDate(e.start) + (e.end && e.end !== e.start ? " to " + fmtDate(e.end) : "")}</div>
    <p>${esc(e.desc)}</p><p><strong>${e.venueSlug ? `<a href="/places/${e.venueSlug}/">${esc(e.venue)}</a>` : esc(e.venue)}</strong>${e.address ? ", " + esc(e.address) : ""}</p>${e.url ? `<p><a href="${esc(e.url)}" rel="noopener" target="_blank">Event details</a></p>` : ""}</div></li>`).join("")}</ul>
  <div class="prose" style="margin-top:28px"><h2>More ways to plan your weekend</h2><ul>
    <li><a href="/blog/wellington-amphitheater-events-guide/">Wellington Amphitheater schedule</a>: free concerts, movies and food trucks</li>
    <li><a href="/blog/winter-equestrian-festival-2027-guide/">Winter Equestrian Festival 2027 guide</a>: dates, tickets, parking and Saturday Night Lights</li>
    <li><a href="/blog/mall-at-wellington-green-directory-stores-hours/#holidays">Holiday events at The Mall at Wellington Green</a>: Santa photos and seasonal events</li>
    <li><a href="/blog/things-to-do-with-kids-wellington-fl/">Things to do with kids in Wellington</a></li>
    <li><a href="/things-to-do/">Parks, attractions and things to do</a></li>
  </ul></div>
  <div class="claim" style="margin-top:32px">Hosting something in Wellington? <a href="/submit-event/">Submit your event</a> and we will add it to the calendar for free.</div>
</div><aside><div class="sticky-rail">${sponsor("rect")}</div></aside></div>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
  add("/events/", layout({ title: "Wellington, FL Events Calendar 2026 to 2027: Horse Shows, Polo and Festivals", description: "Upcoming events in Wellington, Florida: the 2027 Winter Equestrian Festival, Palm Beach polo season, Global Dressage Festival and community events.", urlPath: "/events/", body, jsonld: [crumbsLD(crumbs), ...evLD] }), "0.9");
}

// ---------- Featured mentions in related guides ----------
// Featured businesses pick the guides they want to appear in on the setup page; each option maps to a set of articles.
const MENTION_OPTIONS = [
  ["Restaurant and food guides", (p) => p.category === "Food and Drink"],
  ["Holiday and seasonal guides", (p) => /holiday|christmas|thanksgiving|halloween|easter|fourth-of-july|new-year|valentine|winterfest|black-friday|lights/.test(p.slug)],
  ["Kids and family guides", (p) => p.category === "Family" || /kids|family|camp|birthday|playground/.test(p.slug)],
  ["Pet and dog-friendly guides", (p) => p.category === "Pets" || /dog|pet/.test(p.slug)],
  ["Equestrian and polo guides", (p) => p.category === "Equestrian" || /polo|equestrian|horse/.test(p.slug)],
  ["Home and homeowner guides", (p) => p.category === "Home"],
  ["Health and wellness guides", (p) => p.category === "Health"],
  ["Things to do guides", (p) => p.category === "Things to Do"],
  ["Events roundups", (p) => /events/.test(p.slug)],
  ["Our related services page", () => false]
];
const featuredForPost = (post) => {
  const picks = places.filter(pl => pl.premium && (pl.mentions || []).some(m => { const o = MENTION_OPTIONS.find(x => x[0] === m); return o && o[1](post); })).slice(0, 3);
  if (!picks.length) return "";
  return `<aside class="fl-post" aria-label="Featured local businesses"><div class="fl-post-h">Featured local businesses <span>Paid placements</span></div><div class="fl-row fl-row-${picks.length}">${picks.map(pl => `<a class="m-fc" href="/places/${pl.slug}/">${pl.logo ? `<img class="m-fc-logo" src="${pl.logo}" alt="" loading="lazy" width="44" height="44">` : ""}<span class="bd">Featured</span><strong>${esc(pl.name)}</strong><span>${esc(pl.type)}${pl.deals ? " &middot; " + esc(pl.deals.slice(0, 60)) : ""}</span></a>`).join("")}</div></aside>`;
};

// ---------- Blog ----------
{
  const crumbs = [["Home", "/"], ["News", "/blog/"]];
  const body = pageHead(crumbs, "Wellington news and guides", "Development updates, new openings, schools, events and everything happening in Wellington, Florida.") + `<div class="wrap">${sponsor()}</div>
<section class="wrap" style="padding:20px 0 48px"><div class="post-grid">${posts.map(postCard).join("")}</div></section>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
  add("/blog/", layout({ title: "Wellington, FL News and Local Guides | Wellington List", description: "Local news and guides for Wellington, Florida: Village Landing at K-Park, Wingrove Academy, new restaurants, events and more.", urlPath: "/blog/", body, jsonld: [crumbsLD(crumbs)] }), "0.9");

  for (const p of posts) {
    const urlPath = `/blog/${p.slug}/`;
    const crumbsP = [["Home", "/"], ["News", "/blog/"], [p.h1, urlPath]];
    const content = read(`content/blog/${p.slug}.html`);
    const toc = [...content.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)];
    const others = relatedPosts(p, 6);
    const body = pageHead(crumbsP, esc(p.h1), "", `<div class="article-meta"><span>By <a href="/about/#ben" style="color:inherit;text-decoration:underline">Ben Siegel</a></span><span>Published <time datetime="${p.published}">${fmtDate(p.published)}</time></span>${p.updated !== p.published ? `<span>Updated <time datetime="${p.updated}">${fmtDate(p.updated)}</time></span>` : ""}<span>${p.readMins} min read</span></div>`) + `<div class="wrap">${sponsor()}</div>
<div class="wrap body-grid">
  <article class="prose">
    ${coverFile(p) ? `<figure class="cover">${coverImg(p, true)}</figure>` : ""}
    ${content}
    ${featuredForPost(p)}
    <section class="faq" id="faq"><h2>Frequently asked questions</h2>${p.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</section>
    <section class="sources"><h2 style="font-size:20px">Sources</h2><ul>${p.sources.map(s => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a></li>`).join("")}</ul>
    <p>Details on developments and schools can change. We update this guide as new information is announced. Spot something out of date? <a href="/submit-event/">Send us a tip</a>.</p></section>
    <div class="author-box"><span class="logo-tile"><svg width="36" height="36" viewBox="0 0 64 64"><use href="#logo"/></svg></span><span><strong>By Ben Siegel.</strong> Ben is a Wellington resident and entrepreneur who founded Wellington List to bring local news, guides and businesses together in one place. <a href="/about/#ben">More about Ben</a> &middot; <a href="/about/#standards">Our editorial standards</a></span></div>
    ${others.length ? `<div class="related"><h2>Keep reading</h2><div class="post-grid">${others.map(postCard).join("")}</div></div>` : ""}
  </article>
  <aside><div class="sticky-rail">
    ${toc.length ? `<nav class="toc" aria-label="In this article"><h2>In this article</h2><ol>${toc.map(m => `<li><a href="#${m[1]}">${m[2].replace(/^\d+\.\s+/, "")}</a></li>`).join("")}<li><a href="#faq">FAQ</a></li></ol></nav>` : ""}
    <div style="margin-top:24px">${sponsor("rect")}</div>
  </div></aside>
</div>
<div class="wrap">${sponsor("bottom")}</div>${newsletter}`;
    const ld = [crumbsLD(crumbsP),
      { "@context": "https://schema.org", "@type": "NewsArticle", headline: p.title.slice(0, 110), description: p.description, datePublished: p.published, dateModified: p.updated, mainEntityOfPage: SITE + urlPath, image: [SITE + (coverFile(p) || "/assets/og.jpg")],
        author: { "@type": "Person", name: "Ben Siegel", url: SITE + "/about/#ben" }, publisher: { "@id": SITE + "/#org" }, about: { "@type": "Place", name: "Wellington, Florida" } },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }];
    add(urlPath, layout({ title: p.seoTitle, description: p.description, urlPath, body, jsonld: ld, ogType: "article", article: p, image: coverFile(p), ads: true }), "0.8", p.updated);
  }
}

// ---------- Forms ----------
const formPage = ({ urlPath, crumb, h1, sub, title, description, form, side }) => {
  const crumbs = [["Home", "/"], [crumb, urlPath]];
  const body = pageHead(crumbs, h1, sub) + `<div class="wrap body-grid"><div>${form}</div><aside><div class="sticky-rail">${side || sponsor("rect")}</div></aside></div>${newsletter}`;
  write(urlPath.slice(1) + "index.html", layout({ title, description, urlPath, body, jsonld: [crumbsLD(crumbs)], noindex: true }));
};
const hp = `<span class="hp"><label>Leave blank<input name="website_url_hp" tabindex="-1" autocomplete="off"></label></span>`;
const catOptions = CATS.filter(c => c.id !== "coming-soon" && c.id !== "nearby").map(c => `<option>${c.label}</option>`).join("");

// Hero animation for /add-your-business/: people with arrows pointing at "Your business" (CSS in featured.css).
const BIZ_ANIM = `<svg class="biz-anim" viewBox="0 0 440 352" role="img" aria-label="Your business card with many local people looking at it"><g class="ba-card"><rect class="ba-ring" x="140" y="124" width="160" height="82" rx="14"/><rect x="140" y="124" width="160" height="82" rx="14" fill="#fff"/><rect x="182.0" y="136" width="76" height="18" rx="9" fill="#C9A24A"/><text x="220.0" y="149" text-anchor="middle" class="ba-pill">FEATURED</text><text x="220.0" y="176" text-anchor="middle" class="ba-name">Your business</text><text x="220.0" y="194" text-anchor="middle" class="ba-stars">&#9733;&#9733;&#9733;&#9733;&#9733;</text></g><g class="ba-fig" style="animation-delay:0.00s"><circle cx="52" cy="44" r="7" fill="#fff"/><path d="M52 51v16M43 57h18M52 67l-7 11M52 67l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="72.2" y1="70.9" x2="139.9" y2="114.0" style="--l:80;animation-delay:0.00s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(139.9 114.0) rotate(32.5)" style="animation-delay:0.00s"/><g class="ba-fig" style="animation-delay:0.32s"><circle cx="388" cy="44" r="7" fill="#fff"/><path d="M388 51v16M379 57h18M388 67l-7 11M388 67l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="367.8" y1="70.9" x2="300.1" y2="114.0" style="--l:80;animation-delay:0.32s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(300.1 114.0) rotate(147.5)" style="animation-delay:0.32s"/><g class="ba-fig" style="animation-delay:0.64s"><circle cx="410" cy="154" r="7" fill="#fff"/><path d="M410 161v16M401 167h18M410 177l-7 11M410 177l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="386.0" y1="167.6" x2="310.0" y2="166.4" style="--l:76;animation-delay:0.64s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(310.0 166.4) rotate(-179.1)" style="animation-delay:0.64s"/><g class="ba-fig" style="animation-delay:0.96s"><circle cx="378" cy="270" r="7" fill="#fff"/><path d="M378 277v16M369 283h18M378 293l-7 11M378 293l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="358.8" y1="269.6" x2="287.7" y2="216.0" style="--l:89;animation-delay:0.96s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(287.7 216.0) rotate(-143.0)" style="animation-delay:0.96s"/><g class="ba-fig" style="animation-delay:1.28s"><circle cx="62" cy="270" r="7" fill="#fff"/><path d="M62 277v16M53 283h18M62 293l-7 11M62 293l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="81.2" y1="269.6" x2="152.3" y2="216.0" style="--l:89;animation-delay:1.28s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(152.3 216.0) rotate(-37.0)" style="animation-delay:1.28s"/><g class="ba-fig" style="animation-delay:1.60s"><circle cx="30" cy="154" r="7" fill="#fff"/><path d="M30 161v16M21 167h18M30 177l-7 11M30 177l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="54.0" y1="167.6" x2="130.0" y2="166.4" style="--l:76;animation-delay:1.60s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(130.0 166.4) rotate(-0.9)" style="animation-delay:1.60s"/><g class="ba-fig" style="animation-delay:1.92s"><circle cx="220" cy="20" r="7" fill="#fff"/><path d="M220 27v16M211 33h18M220 43l-7 11M220 43l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="220.0" y1="58.0" x2="220.0" y2="114.0" style="--l:56;animation-delay:1.92s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(220.0 114.0) rotate(90.0)" style="animation-delay:1.92s"/><g class="ba-fig" style="animation-delay:2.24s"><circle cx="220" cy="286" r="7" fill="#fff"/><path d="M220 293v16M211 299h18M220 309l-7 11M220 309l7 11" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></g><line class="ba-arr" x1="220.0" y1="276.0" x2="220.0" y2="216.0" style="--l:60;animation-delay:2.24s"/><polygon class="ba-head" points="0,0 -10,-5.5 -10,5.5" transform="translate(220.0 216.0) rotate(-90.0)" style="animation-delay:2.24s"/><text x="220.0" y="348" text-anchor="middle" class="ba-cap">Locals searching Wellington, every day</text></svg>`;
// ---------- Add your business: Free vs Featured, free self-serve form, Stripe checkout ----------
const MAIL = "hello@wellingtonlist.com";
const STRIPE_MONTHLY = "https://buy.stripe.com/14A00k5wpe4S2vJ9kQ1Fe0p";
const STRIPE_LIFETIME = "https://buy.stripe.com/00w5kEcYR7Gu5HVfJe1Fe0q";
const hoursInputs = () => `<fieldset class="hours-fields"><legend>Hours <span class="hint">Use a format like 9am-5pm, or type closed</span></legend><div class="hours-grid">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<label><span>${d}</span><input name="h_${d}" placeholder="${d === "Sun" ? "closed" : "9am-5pm"}" autocomplete="off"></label>`).join("")}</div><input type="hidden" name="hours"></fieldset>`;
const bizCoreFields = (descHint, minWords) => `
  <div class="row"><label>Business name *<input name="business_name" required maxlength="80"></label>
  <label>Category *<select name="category" required><option value="">Choose one</option>${CATS.filter(c => !["coming-soon", "nearby"].includes(c.id)).map(c => `<option value="${c.id}">${c.label}</option>`).join("")}</select></label></div>
  <div class="row"><label>Type of business *<input name="subcategory" required maxlength="60" placeholder="e.g. Sushi restaurant, Pool service, Pediatric dentist"></label>
  <label>Phone *<input name="phone" type="tel" required placeholder="(561) 555-0123"></label></div>
  <label>Street address *<input name="address" required placeholder="12345 Forest Hill Blvd, Wellington, FL 33414"><span class="hint">In Wellington or nearby in Palm Beach County. Include the ZIP code.</span></label>
  <label>Website<input name="website" type="url" placeholder="https://"></label>
  ${hoursInputs()}
  <label>Description * <span class="hint">${descHint} <span class="wc" data-min="${minWords}">0 words</span></span><textarea name="description" required data-minwords="${minWords}"></textarea></label>`;
const tick = '<svg class="ck" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.6 13.6 4.3 10.3l-1.2 1.2 4.5 4.5 9.4-9.4-1.2-1.2z"/></svg>';

{
  const urlPath = "/add-your-business/";
  const crumbs = [["Home", "/"], ["Add your business", urlPath]];
  const nPlaces = places.length;
  const nGuides = posts.length;
  const no = '<span class="nx" aria-hidden="true">&ndash;</span>';
  const rows = [
    ["Your own listing page", tick, tick],
    ["Name, address, phone and hours", tick, tick],
    ["Description of your business", "Up to 150 words", "Up to 600 words"],
    ["Placement in your category and service pages", "Standard order", "<strong>Pinned to the top</strong>"],
    ["Featured badge on every card and page", no, tick],
    ["Logo on your listing", no, tick],
    ["Photo gallery", no, "<strong>Up to 10 photos</strong>"],
    ["Deals and specials box", no, tick],
    ["Book now / reservation button", no, tick],
    ["Facebook and Instagram links", no, tick],
    ["Mentions in related guides (restaurants, holidays, kids, equestrian and more)", no, tick],
    ["Priority updates whenever your hours or info change", no, tick],
    ["Review before going live", "Automatic checks", "Personal setup by our team"]
  ];
  const faqs = [
    { q: "Is the free listing really free?", a: "Yes. A basic listing with your name, address, phone, hours and a short description is free. Fill out the form on this page and, if it passes our checks, it usually goes live within the hour." },
    { q: "What do I get with a Featured listing?", a: "Your business is pinned to the top of its category and service pages with a Featured badge, and your page gets your logo, up to 10 photos, a deals box, a booking button, social links, a longer write-up and mentions in related Wellington guides." },
    { q: "How does Lifetime work?", a: "Lifetime is a single $49 payment at our founding price. Your listing stays Featured for as long as Wellington List runs, with no monthly bill. The founding price will go up as the site grows." },
    { q: "Can I cancel the monthly plan?", a: "Yes, anytime. Your listing goes back to a free listing at the end of the billing period, and nothing else changes." },
    { q: "What happens after I pay?", a: "Stripe takes you straight to a setup page where you upload your logo and photos and fill in your details. Your Featured listing goes through quick automatic checks and usually goes live within the hour." },
    { q: "My business is already listed. Can I upgrade it?", a: "Yes. Choose Featured, and on the setup page paste the link to your current listing. We upgrade that page instead of creating a new one." },
    { q: "Which businesses qualify?", a: "Businesses located in Wellington, or service businesses that regularly serve Wellington homes and companies, including nearby Royal Palm Beach, Loxahatchee, Lake Worth, Greenacres and the rest of western Palm Beach County. We do not list adult businesses, gambling, or anything misleading." }
  ];
  const body0 = pageHead(crumbs, "Get your business found in Wellington", "People search Wellington List every day for restaurants, services and things to do. List your business free, or get Featured and stand out from day one.",
    `${BIZ_ANIM}<div class="head-stats"><span><b>${nPlaces}</b> local listings</span><span><b>${nGuides}</b> local guides</span><span>Free basic listings</span><span>Featured from <b>$19</b>/mo</span></div>`) + `
<section class="wrap biz-sec">
  <div class="plans">
    <div class="plan">
      <div class="plan-name">Free listing</div>
      <div class="plan-price"><b>$0</b></div>
      <p class="plan-sub">The basics, so locals can find you.</p>
      <ul class="plan-list"><li>${tick}<span>Your own listing page</span></li><li>${tick}<span>Name, address, phone and hours</span></li><li>${tick}<span>Short description</span></li><li>${tick}<span>Listed in your category</span></li></ul>
      <a class="btn btn-ghost plan-btn" href="#free-form">Create a free listing</a>
    </div>
    <div class="plan plan-featured">
      <div class="plan-flag">Founding price &middot; Most popular</div>
      <div class="plan-name">Featured listing</div>
      <div class="plan-price"><b>$19</b><span>/month</span><em>or $49 once for lifetime</em></div>
      <p class="plan-sub">Everything in Free, plus top placement and a page that sells for you.</p>
      <ul class="plan-list">${["<strong>Pinned to the top</strong> of your category", "Featured badge everywhere you appear", "Logo plus <strong>up to 10 photos</strong>", "Book now button and social links", "Deals and specials box", "Mentions in related Wellington guides", "Longer write-up, up to 600 words"].map(t => `<li>${tick}<span>${t}</span></li>`).join("")}</ul>
      <a class="btn btn-primary plan-btn" href="${STRIPE_MONTHLY}" rel="noopener">Get Featured for $19/month</a>
      <a class="btn btn-gold-ghost plan-btn" href="${STRIPE_LIFETIME}" rel="noopener">Or pay $49 once, Featured for life</a>
      <p class="plan-fine">Secure checkout by Stripe. Monthly plan cancels anytime. After checkout you'll upload your logo and photos.</p>
    </div>
  </div>

  <h2 class="biz-h">Why businesses go Featured</h2>
  <div class="plan-why">
    <div><b>Top of the list</b><span>Featured listings show first in your category, ahead of the other ${nPlaces}+ businesses on Wellington List.</span></div>
    <div><b>Logo, photos, booking</b><span>Up to 10 photos, your logo and a Book now button turn your listing into a mini website.</span></div>
    <div><b>$49 one time</b><span>Pay once and stay Featured for as long as the site runs. No renewals, no contract.</span></div>
  </div>

  <h2 class="biz-h">Free vs. Featured, side by side</h2>
  <div class="table-wrap"><table class="compare-table plan-table"><thead><tr><th></th><th>Free</th><th>Featured</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}<tr><td><strong>Price</strong></td><td>$0</td><td><strong>$19/month</strong> or <strong>$49 lifetime</strong></td></tr></tbody></table></div>
  <div class="plan-cta-row"><a class="btn btn-primary" href="${STRIPE_MONTHLY}" rel="noopener">Get Featured for $19/month</a><a class="btn btn-gold-ghost" href="${STRIPE_LIFETIME}" rel="noopener">$49 lifetime</a><span>Founding price. It goes up as the site grows, so lock it in now.</span></div>
</section>

<section class="wrap body-grid biz-form-wrap" id="free-form">
  <div>
    <h2 class="biz-h" style="margin-top:0">Create your free listing</h2>
    <p class="lede" style="margin-top:0">Takes about two minutes. Listings that pass our checks usually go live within the hour. Want photos, your logo and top placement? <a href="${STRIPE_MONTHLY}" rel="noopener">Go Featured</a> instead.</p>
    <form class="form biz-form" data-wl-form="Businesses" data-success="Thanks! Your listing is in. If it passes our checks it will usually go live within the hour, and we'll email you if we have any questions.">
      ${bizCoreFields("25 to 150 words. What you do, who you serve, what makes you different.", 25)}
      <div class="row"><label>Your name<input name="contact_name" autocomplete="name"></label>
      <label>Your email * <span class="hint">Never published</span><input name="email" type="email" required autocomplete="email"></label></div>
      <input type="hidden" name="claim_listing">
      ${hp}
      <label class="check"><input type="checkbox" required> I own or manage this business, and the details are accurate.</label>
      <button class="btn btn-primary" type="submit">Submit free listing</button>
      <p class="status" role="status"></p>
    </form>
    <div class="prose" style="margin-top:40px"><h2 style="font-family:var(--serif);font-weight:500;font-size:26px">Frequently asked questions</h2>${faqs.map(f => `<h3 style="font-size:17px;margin:18px 0 4px">${f.q}</h3><p>${f.a}</p>`).join("")}</div>
  </div>
  <aside><div class="sticky-rail"><div class="info-card plan-side"><strong>Want to stand out?</strong><p>Featured businesses are pinned above every free listing in their category, with photos, a logo and a booking button.</p><a class="btn btn-primary" href="${STRIPE_MONTHLY}" rel="noopener">$19/month</a><a class="btn btn-gold-ghost" href="${STRIPE_LIFETIME}" rel="noopener">$49 lifetime</a><p class="plan-fine">Already listed? You can upgrade your existing page.</p></div></div></aside>
</section>${newsletter}`;
  const body = body0.replace(/<svg class="hero-mark"[\s\S]*?<\/svg>/, "").replace('<section class="page-head">', '<section class="page-head has-anim">');
  // Kept out of Google's index for now (same as before) while the AdSense review is pending.
  write("add-your-business/index.html", layout({
    title: "Add Your Business to Wellington List | Free & Featured Listings in Wellington, FL",
    description: "List your Wellington, FL business free, or get Featured from $19/month ($49 lifetime founding price): top placement, logo, 10 photos, booking button and guide mentions.",
    urlPath, body, noindex: true,
    jsonld: [crumbsLD(crumbs), { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
      { "@context": "https://schema.org", "@type": "Product", name: "Wellington List Featured Listing", description: "Featured business listing on WellingtonList.com", brand: { "@type": "Brand", name: "Wellington List" },
        offers: [{ "@type": "Offer", price: "19.00", priceCurrency: "USD", url: STRIPE_MONTHLY, availability: "https://schema.org/InStock" }, { "@type": "Offer", price: "49.00", priceCurrency: "USD", url: STRIPE_LIFETIME, availability: "https://schema.org/InStock" }] }]
  }));
}

// ---------- Featured setup page (after Stripe checkout, noindex) ----------
{
  const urlPath = "/featured/setup/";
  const body = pageHead([["Home", "/"], ["Featured setup", urlPath]], "Set up your Featured listing", "Thank you for going Featured! Fill this out once and we'll build your listing. It usually goes live within the hour.") + `
<section class="wrap body-grid">
  <div>
    <div class="setup-paid" id="setup-paid" hidden><strong>Payment received.</strong> <span id="setup-plan"></span> Keep this page open until you hit submit.</div>
    <div class="setup-unpaid" id="setup-unpaid" hidden>Haven't checked out yet? <a href="${STRIPE_MONTHLY}">Get Featured for $19/month</a> or <a href="${STRIPE_LIFETIME}">$49 lifetime</a> first, then come back here.</div>
    <form class="form biz-form" id="featured-form" data-featured-form>
      <label>Already listed? Paste your current listing link <span class="hint">Optional. We'll upgrade that page.</span><input name="existing_listing" placeholder="https://wellingtonlist.com/places/..."></label>
      ${bizCoreFields("60 to 600 words. Tell customers your story, services, specialties and what to expect.", 60)}
      <h3 class="setup-h">Logo and photos</h3>
      <label>Logo <span class="hint">PNG or JPG, square works best</span><input type="file" name="logo_file" accept="image/png,image/jpeg,image/webp"></label>
      <label>Photos <span class="hint">Up to 10. Storefront, interior, team, products, food. We resize them for fast loading.</span><input type="file" name="photo_files" accept="image/png,image/jpeg,image/webp" multiple></label>
      <div class="photo-previews" id="photo-previews"></div>
      <h3 class="setup-h">Extras</h3>
      <label>Current deal or special <span class="hint">e.g. 10% off your first visit</span><input name="deals" maxlength="200"></label>
      <label>Booking or reservation link<input name="booking_url" type="url" placeholder="https://"></label>
      <div class="row"><label>Facebook page<input name="facebook" type="url" placeholder="https://facebook.com/..."></label>
      <label>Instagram<input name="instagram" type="url" placeholder="https://instagram.com/..."></label></div>
      <fieldset class="mention-fields"><legend>Where should we mention you? <span class="hint">Pick any that fit your business</span></legend>${MENTION_OPTIONS.map(m => `<label class="check"><input type="checkbox" name="mention_in" value="${m[0]}"> ${m[0]}</label>`).join("")}</fieldset>
      <h3 class="setup-h">Your contact info <span class="hint">Never published</span></h3>
      <div class="row"><label>Your name *<input name="contact_name" required autocomplete="name"></label>
      <label>Email you used at checkout *<input name="email" type="email" required autocomplete="email"></label></div>
      ${hp}
      <button class="btn btn-primary" type="submit" id="featured-submit">Submit my Featured listing</button>
      <p class="status" role="status" id="featured-status"></p>
    </form>
  </div>
  <aside><div class="sticky-rail"><div class="info-card"><strong>What happens next</strong><ul class="tips"><li>Quick automatic checks on your details and photos</li><li>Your Featured listing goes live, usually within the hour</li><li>You're pinned to the top of your category</li><li>Need a change later? Email <a href="mailto:${MAIL}">${MAIL}</a></li></ul></div></div></aside>
</section>`;
  write("featured/setup/index.html", layout({ title: "Set Up Your Featured Listing | Wellington List", description: "Finish setting up your Featured listing on Wellington List.", urlPath, body, noindex: true, sponsors: false }));
}
formPage({
  urlPath: "/submit-event/", crumb: "Submit an event", h1: "Submit a Wellington event",
  sub: "Community events, fundraisers, grand openings, shows and classes in or near Wellington. Free to submit.",
  title: "Submit an Event | Wellington, FL Events Calendar",
  description: "Add your Wellington, Florida event to the Wellington List events calendar for free. Community events, fundraisers, grand openings and more.",
  form: `<form class="form" data-wl-form="Events" data-success="Thanks! Your event was submitted and will appear after a quick review.">
    <label>Event name<input name="event_name" required></label>
    <div class="row"><label>Start date<input name="start_date" type="date" required></label><label>End date <span class="hint">Optional</span><input name="end_date" type="date"></label></div>
    <div class="row"><label>Start time<input name="start_time" type="time"></label><label>Venue<input name="venue" required></label></div>
    <label>Address<input name="address"></label>
    <div class="row"><label>Event link<input name="link" type="url" placeholder="https://"></label><label>Your email <span class="hint">Not published</span><input name="email" type="email" required autocomplete="email"></label></div>
    <label>Description<textarea name="description" maxlength="800"></textarea></label>
    ${hp}<button class="btn btn-primary" type="submit">Submit event</button><div class="status" role="status"></div></form>`
});

// ---------- Advertise ----------
{
  const crumbs = [["Home", "/"], ["Advertise", "/advertise/"]];
  const spotsOpen = Math.max(0, 4 - places.filter(p => p.premium).length);
  const nPlaces = places.length, nEvents = events.length;
  const subj = encodeURIComponent("Advertising on Wellington List");
  const mailBtn = (cls = "btn btn-primary") => `<a class="${cls}" href="mailto:${MAIL}?subject=${subj}">Email ${MAIL}</a>`;
  const card = (t, d) => `<div class="ad-card"><svg class="ad-ico" viewBox="0 0 64 64" aria-hidden="true"><use href="#logo"/></svg><h3>${t}</h3><p>${d}</p></div>`;
  const faq = [
    ["Who reads Wellington List?", "People searching for Wellington, Florida businesses, restaurants, things to do and events: residents, families who just moved to the village, seasonal equestrian visitors and people planning a trip to the Mall at Wellington Green, the Town Center or the showgrounds."],
    ["How much does it cost?", "A Featured listing is $19/month, or $49 once for lifetime at our founding price, and you can buy it online. For a directory, category, guide or events sponsorship, rates depend on the placement and how long you want to run. Email us with what you have in mind and we'll send current availability and pricing."],
    ["Are sponsored placements labeled?", "Yes. Every paid placement is clearly marked as Featured or sponsored, so readers can trust the rest of the guide and your brand gets the credibility of appearing alongside it."],
    ["Do I have to advertise to be listed?", "No. Basic listings are always free. Advertising is for businesses that want more visibility than a standard listing."],
    ["How fast can a campaign go live?", "Featured listings usually go live within the hour after you finish the setup page. Other sponsorships usually go live within a few business days of receiving your artwork, copy and link."]
  ];
  const body0 = pageHead(crumbs, "Advertise on Wellington List", "Put your business in front of people actively searching for Wellington restaurants, services, things to do and events.",
    `${BIZ_ANIM}<div class="ad-hero-cta"><a class="btn btn-primary ad-hero-btn pulse-cta" href="#featured-spots">Get Featured from $19/month</a> ${mailBtn("btn btn-ghost-light ad-hero-btn")}</div>
  <div class="head-stats"><span><b>${nPlaces}</b> local listings</span><span><b>${CATS.filter(c => places.some(p => p.cat === c.id)).length}</b> categories</span><span><b>${posts.length}</b> local guides</span>${nEvents ? `<span><b>${nEvents}</b> upcoming events</span>` : ""}</div>`) + `
<section class="wrap ad-sec">
  <div class="ad-intro"><p class="lede">Wellington List is the independent local guide to Wellington, Florida. When someone looks up the best sushi near the mall, a pool service in Olympia or what's happening at the Town Center this weekend, they land on our pages. Sponsoring Wellington List puts your business right where those decisions get made.</p></div>
  <div class="spot-box" id="featured-spots">
    <div class="spot-copy">
      <div class="spot-kicker">${spotsOpen > 0 ? `${spotsOpen} of 4 spots open` : "All 4 spots taken"} &middot; Buy online</div>
      <h2>Homepage Featured spots</h2>
      <p class="spot-price"><b>$19</b><span>/month</span><em>Cancel anytime</em></p>
      <p><strong>What it is:</strong> one of only four business cards in the &ldquo;Featured local businesses&rdquo; row on the Wellington List homepage. Your card shows your business name, what you do and your area, and links to your own Featured page.</p>
      <p><strong>Where it is:</strong> on the <a href="/#featured">homepage</a>, right under the latest news and the &ldquo;Coming up&rdquo; events, above the Wellington directory. It is the first place on the site where visitors see local businesses.</p>
      <ul class="spot-list">${["A homepage spot, one of only four", "<strong>Pinned to the top</strong> of your category in the directory", "Your own page with logo and <strong>up to 10 photos</strong>", "Book now button, social links and a specials box", "Mentions in related Wellington guides"].map(t => `<li>${t}</li>`).join("")}</ul>
      <a class="btn btn-gold spot-btn" href="${STRIPE_MONTHLY}" rel="noopener">Claim a Featured spot for $19/month</a>
      <p class="spot-alt">Or <a href="${STRIPE_LIFETIME}" rel="noopener">pay $49 once and stay Featured for life</a> at the founding price.</p>
      <p class="spot-fine">Secure checkout by Stripe. Right after checkout you'll add your details, logo and photos, and your listing usually goes live within the hour. ${spotsOpen > 0 ? "Homepage spots are first come, first served." : "The four homepage spots are full right now, so new Featured businesses get everything else and the next homepage spot that opens."}</p>
    </div>
    <div class="spot-map" aria-hidden="true">
      <div class="sm-bar"></div>
      <div class="sm-hero"><i></i><b></b></div>
      <div class="sm-label">Latest news</div>
      <div class="sm-news"><span></span><span></span></div>
      <div class="sm-label">Coming up</div>
      <div class="sm-row"><span></span><span></span><span></span><span></span></div>
      <div class="sm-feat"><em>Featured local businesses</em><div><span>Your business</span><span></span><span></span><span></span></div></div>
      <div class="sm-label">The Wellington directory</div>
      <div class="sm-areas"><span></span><span></span><span></span></div>
      <p>Where your card appears on the homepage</p>
    </div>
  </div>
  <h2 class="ad-h">Why sponsor Wellington List</h2>
  <div class="ad-grid">
    ${card("High-intent local readers", "Our visitors aren't scrolling past. They're looking for a place to eat, a service to hire or something to do in Wellington, right now.")}
    ${card("100% Wellington focused", "No wasted reach across all of South Florida. Every page is about Wellington and the western communities, from the Town Center to the showgrounds to Royal Palm Beach.")}
    ${card("A trusted, uncluttered guide", "We keep the site clean, with no pop-ups and no wall of banner ads. A sponsor stands out instead of getting lost.")}
  </div>
  <h2 class="ad-h">Ways to sponsor</h2>
  <div class="ad-grid ad-grid-2">
    ${card("Directory sponsor", "Become the presenting sponsor of the Wellington List directory or one category, like Eat and Drink, Home services or Health and medical, with your brand at the top of the page.")}
    ${card("Featured listing", "Pin your business to the top of its category with your logo, photos and a booking button. $19/month, and you can <a href=\"#featured-spots\">buy it online</a> in two minutes.")}
    ${card("Sponsored guide", "A dedicated, clearly labeled article about your business, menu, opening or offer, written for local readers and promoted across the site.")}
    ${card("Events calendar sponsor", "Promote your event or venue at the top of the Wellington events calendar, one of the most-visited pages for things to do.")}
  </div>
  <p class="ad-note">Have something else in mind? Grand openings, seasonal promotions and multi-location packages are welcome. Just ask.</p>
  <h2 class="ad-h">How it works</h2>
  <ol class="ad-steps">
    <li><strong>Pick your placement</strong><span>Buy a Featured listing online, or email us about a directory, guide or events sponsorship.</span></li>
    <li><strong>Send your details</strong><span>Featured businesses fill out a quick setup page with their logo and photos. For sponsorships, we'll reply with rates and open dates, usually within one business day.</span></li>
    <li><strong>Go live</strong><span>Featured listings usually go live within the hour. Sponsorships launch within a few business days.</span></li>
  </ol>
  <div class="ad-contact">
    <div><h2>Let's get your business in front of Wellington</h2><p>Email us at <a href="mailto:${MAIL}?subject=${subj}">${MAIL}</a> and include your business name, website, the placement you're interested in and your ideal start date</p></div>
    ${mailBtn("btn btn-gold ad-hero-btn")}
  </div>
  <h2 class="ad-h">Questions</h2>
  <div class="ad-faq">${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>
  <p class="ad-note" style="margin-top:28px">Just want a free listing? <a href="/add-your-business/">Add your business here</a>.</p>
</section>`;
  const body = body0.replace(/<svg class="hero-mark"[\s\S]*?<\/svg>/, "").replace('<section class="page-head">', '<section class="page-head has-anim">');
  const ld = [crumbsLD(crumbs), { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }];
  // Kept out of Google's index for now (same as before) while the AdSense review is pending.
  write("advertise/index.html", layout({ title: "Advertise on Wellington List | Sponsor the Wellington, FL Directory", description: "Get Featured on Wellington List from $19/month ($49 lifetime founding price), or sponsor the directory and reach people searching for Wellington, Florida restaurants, businesses, services and events.", urlPath: "/advertise/", body, jsonld: ld, sponsors: false, noindex: true }));
}
{
  // Post-checkout thank-you page (Stripe redirects here). Not in the sitemap.
  const tcrumbs = [["Home", "/"], ["Advertise", "/advertise/"], ["Thank you", "/advertise/thanks/"]];
  const tbody = pageHead(tcrumbs, "You're a Wellington List sponsor!", "Thank you for supporting independent local news in Wellington.") + `
<div class="wrap" style="padding:44px 0"><div class="prose prose-narrow">
  <p class="lede">Your sponsor spot is reserved. One more step and it goes live.</p>
  <h2>Send us your details</h2>
  <p>Email <a href="mailto:hello@wellingtonlist.com?subject=My%20Wellington%20List%20sponsor%20spot">hello@wellingtonlist.com</a> with:</p>
  <ul><li>Your logo (a square image works best)</li><li>A one-line tagline, up to about 40 characters</li><li>Your business category, such as Dentist or AC repair</li><li>The website address your card should link to</li></ul>
  <p>We'll have your spot live across the site, usually within one business day, and send you a link when it's up. You can manage or cancel your subscription anytime from your Stripe receipt email.</p>
  <p><a class="btn btn-primary" href="/">Back to Wellington List</a></p>
</div></div>`;
  write("advertise/thanks/index.html", layout({ title: "Thank you | Wellington List Sponsors", description: "Thank you for sponsoring Wellington List.", urlPath: "/advertise/thanks/", body: tbody, noindex: true, sponsors: false }));
}

// ---------- Jobs board (/jobs/, /jobs/post/, /jobs/thanks/) ----------
// Data: src/data/jobs.json. Evergreen "always hiring" employers link to official careers pages.
// Paid job posts ($19/month via STRIPE_JOBS) are added as listings with featured: true (and expires).
const STRIPE_JOBS = "https://buy.stripe.com/bJe8wQ0c51i6dan0Ok1Fe0x";
{
  const J = json("data/jobs.json");
  const today = new Date().toISOString().slice(0, 10);
  const jobs = (J.listings || []).filter(j => !j.expires || j.expires >= today)
    .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  const JOB_CATS = ["Healthcare", "Restaurants & Hospitality", "Retail", "Education & Childcare", "Government & Public Safety", "Equestrian & Sports", "Office & Admin", "Trades & Maintenance", "Beauty & Wellness", "Other"];
  const usedCats = JOB_CATS.filter(c => jobs.some(j => j.category === c));
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
  const initial = (s) => esc((s || "?").replace(/^The /, "").trim()[0].toUpperCase());
  const jobCard = (j) => `<article class="job${j.featured ? " job-feat" : ""}" data-cat="${esc(j.category)}" data-search="${esc((j.title + " " + j.company + " " + j.category + " " + j.location + " " + (j.type || "") + " " + j.summary).toLowerCase())}">
  <div class="job-top"><span class="job-ini" aria-hidden="true">${initial(j.company)}</span><div class="job-hd"><h3>${esc(j.title)}</h3><p class="job-co">${esc(j.company)}</p></div>${j.featured ? '<span class="pill feat">Featured job</span>' : j.evergreen ? '<span class="job-ev">Hiring year-round</span>' : ""}</div>
  <p class="job-sum">${esc(j.summary)}</p>
  <ul class="job-tags"><li>${esc(j.location)}</li>${j.type ? `<li>${esc(j.type)}</li>` : ""}<li>${esc(j.category)}</li>${j.pay ? `<li class="job-pay">${esc(j.pay)}</li>` : ""}</ul>
  <div class="job-foot"><a class="btn btn-primary" href="${esc(j.apply_url)}" target="_blank" rel="nofollow noopener">${j.evergreen ? "See open jobs" : "Apply"}</a><span>On ${esc(j.source || host(j.apply_url))}. Checked ${fmtDate(j.verified)}.</span></div>
</article>`;
  const jobFaq = [
    { q: "How do I find a job in Wellington, FL?", a: "Start with the employers that hire all year: the Village of Wellington, the School District of Palm Beach County, Wellington Regional Medical Center, Palm Beach County government, and stores like Publix and Target. Each listing on this page links straight to the employer's official careers page, where current openings are posted." },
    { q: "Who are the biggest employers in Wellington?", a: "Major local employers include the School District of Palm Beach County, Wellington Regional Medical Center, the Village of Wellington, Palm Beach County government and public safety agencies, big-box and grocery retailers, restaurants along State Road 7 and Forest Hill Blvd., and the equestrian industry, which adds thousands of seasonal jobs during the Winter Equestrian Festival from January to April." },
    { q: "Are there seasonal jobs in Wellington?", a: "Yes. Horse show season, roughly January through April, brings seasonal work at barns, show grounds, restaurants and hotels, and the Village of Wellington hires seasonal summer camp counselors each spring." },
    { q: "How much does it cost to post a job on Wellington List?", a: "Posting a job costs $19 a month. Your job is reviewed and published, usually within one business day, and stays live while your plan is active. Cancel anytime from your Stripe receipt email." },
    { q: "Is Wellington List a job agency?", a: "No. Wellington List is a local guide, and the job board is a free community resource. We don't charge job seekers, we never ask for personal information, and every Apply button takes you to the employer's own application." },
    { q: "Are there jobs near Wellington, FL, too?", a: "Yes. Many Wellington residents work in Royal Palm Beach, Loxahatchee, Westlake, Greenacres, Lake Worth Beach and West Palm Beach. This board includes employers in those western Palm Beach County communities, such as the Village of Royal Palm Beach and Palm Beach County government." },
    { q: "Where can teens find jobs in Wellington?", a: "Grocery stores, restaurants, the shops at The Mall at Wellington Green and the Village of Wellington's seasonal summer camp counselor jobs are common first jobs. Florida has child labor rules on hours and job types for workers under 18, so check each employer's age requirements." },
    { q: "How do I report a suspicious job listing?", a: "Email hello@wellingtonlist.com with the listing name and what looks wrong. We review reports quickly and remove listings that break our rules." }
  ];
  const crumbs = [["Home", "/"], ["Jobs", "/jobs/"]];
  const body = pageHead(crumbs, "Jobs in Wellington, FL", "A free community job board for Wellington and western Palm Beach County. Find local employers that are hiring, or post your job for $19 a month.",
    `<div class="head-stats"><span><b>Free</b> for job seekers</span><span>Apply directly with employers</span><span>Hiring? <a href="/jobs/post/">Post a job</a></span></div>`) + `
<div class="wrap body-grid jobs-grid"><div>
  <div class="prose" style="margin:28px 0 4px"><p>Wellington runs on local businesses, schools, hospitals and, every winter, one of the biggest horse show seasons in the world. We built this board as a helping hand: one place where people who live here can find local employers that are hiring, without wading through national job sites. It's free for job seekers, and every button sends you straight to the employer's own application.</p></div>
  <div class="job-filter" role="search">
    <label class="job-q"><span class="sr">Search jobs</span><input id="job-q" type="search" placeholder="Search jobs, like &quot;teacher&quot;, &quot;nurse&quot; or &quot;server&quot;" autocomplete="off"></label>
    <div class="job-chips" role="group" aria-label="Filter by category"><button type="button" class="job-chip on" data-c="" aria-pressed="true">All</button>${usedCats.map(c => `<button type="button" class="job-chip" data-c="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join("")}</div>
    <p class="job-count" aria-live="polite"><span id="job-n">${jobs.length}</span> employers hiring</p>
  </div>
  <div class="job-list" id="job-list">${jobs.map(jobCard).join("")}</div>
  <p class="job-none" id="job-none" hidden>No jobs match that search yet. Try another word, or check back soon.</p>
  <div class="job-cta"><div><strong>Hiring in Wellington?</strong><p>Put your job in front of locals who are looking for work close to home. $19 a month, cancel anytime.</p></div><a class="btn btn-primary" href="/jobs/post/">Post a job</a></div>
  <div class="prose" style="margin-top:36px">
    <h2>Finding work in Wellington: a local's guide</h2>
    <p>Wellington's job market follows the calendar. From January to April, the <a href="/blog/winter-equestrian-festival-2027-guide/">Winter Equestrian Festival</a>, polo season and the dressage festival bring thousands of seasonal jobs at barns, show grounds, restaurants and hotels. Year-round, the biggest local employers are the school district, <a href="/blog/wellington-regional-medical-center-guide/">Wellington Regional Medical Center</a>, the Village of Wellington, Palm Beach County government, and the shops and restaurants along Forest Hill Blvd. and State Road 7.</p>
    <ul>
      <li><strong>Students and part-time:</strong> grocery stores, The Mall at Wellington Green and restaurants are the most common first jobs. See our <a href="/blog/mall-at-wellington-green-directory-stores-hours/">mall directory</a> and <a href="/blog/restaurants-near-mall-at-wellington-green/">restaurants near the mall</a> for places to ask in person.</li>
      <li><strong>Summer jobs:</strong> the Village of Wellington hires seasonal camp counselors each spring.</li>
      <li><strong>Commuting:</strong> many Wellington residents work in West Palm Beach. Southern Blvd., Forest Hill Blvd. and Lake Worth Road are the main routes east.</li>
      <li><strong>Watch out for scams:</strong> real employers never ask you to pay to apply or to deposit a check. Apply through the employer's official site, like the links on this page.</li>
    </ul>
    <h2>Frequently asked questions</h2>${jobFaq.map(f => `<h3>${f.q}</h3><p>${f.a}</p>`).join("")}
    <h2>Related Wellington guides</h2>
    <ul><li><a href="/blog/living-in-wellington-fl-pros-cons/">Living in Wellington, FL: pros and cons</a></li><li><a href="/blog/best-neighborhoods-wellington-fl/">Best neighborhoods in Wellington</a></li><li><a href="/blog/wellington-fl-faq-questions-answered/">Wellington, FL FAQ: 64 questions answered</a></li><li><a href="/blog/schools-in-wellington-fl-guide/">Schools in Wellington</a></li><li><a href="/directory/">Wellington business directory</a></li></ul>
  </div>
  <div class="job-disc" id="disclaimer"><strong>About these listings</strong><p>Wellington List is an independent local guide, not an employer, staffing agency or recruiter, and we are not affiliated with the employers listed here. "Hiring year-round" listings link to each employer's official careers page so you see current openings; specific positions, pay and requirements are set by the employer and can change at any time. Featured job posts are paid listings submitted by employers. We review posts before publishing but can't guarantee their accuracy, so verify details with the employer before you apply or share personal information. Never pay to apply for a job or send money to an employer. Listings must follow equal employment opportunity laws; to report a listing, email hello@wellingtonlist.com. Last checked ${fmtDate(J.updated)}.</p></div>
</div><aside><div class="sticky-rail"><div class="info-card plan-side"><strong>Hiring in Wellington?</strong><p>Post your job on Wellington List and reach local job seekers. Your post is pinned above the year-round listings with a Featured badge.</p><a class="btn btn-primary" href="/jobs/post/">Post a job for $19/mo</a><p class="plan-fine">Reviewed and live within one business day. Cancel anytime.</p></div></div></aside></div>
<script>
(function(){var q=document.getElementById('job-q'),chips=[].slice.call(document.querySelectorAll('.job-chip')),cards=[].slice.call(document.querySelectorAll('.job')),n=document.getElementById('job-n'),none=document.getElementById('job-none'),cat='';
function run(){var t=(q.value||'').trim().toLowerCase(),s=0;cards.forEach(function(c){var ok=(!cat||c.getAttribute('data-cat')===cat)&&(!t||c.getAttribute('data-search').indexOf(t)>-1);c.hidden=!ok;if(ok)s++;});n.textContent=s;none.hidden=s>0;}
q.addEventListener('input',run);chips.forEach(function(b){b.addEventListener('click',function(){chips.forEach(function(x){x.classList.remove('on');x.setAttribute('aria-pressed','false');});b.classList.add('on');b.setAttribute('aria-pressed','true');cat=b.getAttribute('data-c');run();});});})();
</script>`;
  const featuredLD = jobs.filter(j => j.featured && j.description).map(j => ({ "@context": "https://schema.org", "@type": "JobPosting", title: j.title, description: j.description, datePosted: j.posted || j.verified, ...(j.expires ? { validThrough: j.expires } : {}), employmentType: (j.type || "").toUpperCase().replace(/[- ]/g, "_").split(",")[0], hiringOrganization: { "@type": "Organization", name: j.company, ...(j.website ? { sameAs: j.website } : {}) }, jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", streetAddress: j.street || "", addressLocality: j.city || "Wellington", addressRegion: "FL", postalCode: j.zip || "", addressCountry: "US" } } }));
  const itemLD = { "@context": "https://schema.org", "@type": "ItemList", name: "Employers hiring in Wellington, FL", numberOfItems: jobs.length, itemListElement: jobs.map((j, i) => ({ "@type": "ListItem", position: i + 1, name: j.company + ": " + j.title, url: j.apply_url })) };
  const ld = [crumbsLD(crumbs), itemLD, { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: jobFaq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }, ...featuredLD];
  add("/jobs/", layout({ title: "Jobs in Wellington, FL: Local Employers Hiring Now (2027)", description: "Find jobs in Wellington, Florida: local employers hiring year-round, including the Village of Wellington, Palm Beach County schools, Wellington Regional Medical Center and more. Free for job seekers. Employers can post a job for $19/month.", urlPath: "/jobs/", body, jsonld: ld }), "0.9");

  // Post a job
  const pcrumbs = [["Home", "/"], ["Jobs", "/jobs/"], ["Post a job", "/jobs/post/"]];
  const pfaq = [
    { q: "How much does it cost?", a: "$19 a month. Your job stays live while your plan is active, and you can cancel anytime from your Stripe receipt email." },
    { q: "How fast does my job go live?", a: "We review every post to keep the board safe and local. Most jobs go live within one business day of payment." },
    { q: "Can I change or remove my job?", a: "Yes. Email hello@wellingtonlist.com with the change, or when the position is filled, and we'll update it the same day when we can." },
    { q: "Which jobs qualify?", a: "Real jobs located in Wellington or nearby in western Palm Beach County, including Royal Palm Beach, Loxahatchee, Westlake, Lake Worth and Greenacres. We don't post commission-only recruiting, MLM, adult or gambling jobs, or anything that asks applicants to pay." },
    { q: "What if my job isn't approved?", a: "If we can't publish your post, we'll email you to fix it or refund your payment in full." }
  ];
  const pbody = pageHead(pcrumbs, "Post a job in Wellington", "Reach people in Wellington who want to work close to home. $19 a month, reviewed and live within one business day.") + `
<section class="wrap body-grid biz-form-wrap" id="form"><div>
  <ol class="job-steps"><li><strong>Tell us about the job</strong><span>Fill out the form below.</span></li><li><strong>Pay securely with Stripe</strong><span>$19/month, cancel anytime.</span></li><li><strong>Go live</strong><span>We review it and publish it, usually within one business day.</span></li></ol>
  <form class="form biz-form" data-wl-form="Jobs" data-next="${STRIPE_JOBS}" data-next-label="Continue to secure checkout ($19/month)" data-success="Thanks! We got your job details. Next, finish checkout so we can publish your post.">
    <div class="row"><label>Business name *<input name="company_name" required maxlength="80"></label>
    <label>Job title *<input name="job_title" required maxlength="80" placeholder="e.g. Line cook, Dental assistant, Barn manager"></label></div>
    <div class="row"><label>Category *<select name="category" required><option value="">Choose one</option>${JOB_CATS.map(c => `<option>${esc(c)}</option>`).join("")}</select></label>
    <label>Job type *<select name="job_type" required><option value="">Choose one</option><option>Full-time</option><option>Part-time</option><option>Seasonal</option><option>Contract</option><option>Internship</option></select></label></div>
    <div class="row"><label>Job location *<input name="location" required placeholder="Street address or area, e.g. 12345 Forest Hill Blvd, Wellington"></label>
    <label>Pay <span class="hint">Optional, but posts with pay get more applicants</span><input name="pay" placeholder="e.g. $18-$22/hour"></label></div>
    <label>Job description * <span class="hint">What the job is, the schedule, requirements and perks. <span class="wc" data-min="40">0 words</span></span><textarea name="description" required data-minwords="40"></textarea></label>
    <label>How to apply * <span class="hint">A link to your application page or an email address for resumes</span><input name="apply" required></label>
    <div class="row"><label>Your name<input name="contact_name" autocomplete="name"></label>
    <label>Your email * <span class="hint">Never published</span><input name="email" type="email" required autocomplete="email"></label></div>
    <label>Business website<input name="website" type="url" placeholder="https://"></label>
    ${hp}
    <label class="check"><input type="checkbox" required> This is a real, open position, and I'm authorized to post it.</label>
    <button class="btn btn-primary" type="submit">Submit and continue to checkout</button>
    <p class="status" role="status"></p>
  </form>
  <div class="job-disc"><strong>Posting rules</strong><p>By posting, you confirm the job is real and open, that you're authorized to post it, and that it complies with federal, Florida and local employment laws, including equal employment opportunity and child labor laws. Posts can't ask applicants for money, bank details or Social Security numbers. Wellington List is a listing service, not a staffing agency, and isn't responsible for hiring decisions. We may edit posts for clarity or decline or remove posts that break these rules; if we decline a post before it goes live, we refund you. Your plan renews monthly until you cancel.</p></div>
  <div class="prose" style="margin-top:40px"><h2 style="font-family:var(--serif);font-weight:500;font-size:26px">Frequently asked questions</h2>${pfaq.map(f => `<h3 style="font-size:17px;margin:18px 0 4px">${f.q}</h3><p>${f.a}</p>`).join("")}</div>
</div><aside><div class="sticky-rail"><div class="info-card plan-side"><strong>$19 a month</strong><p>Pinned above the year-round listings with a Featured job badge, with your logo initial, pay and a direct Apply button.</p><p class="plan-fine">Already filled out the form? <a href="${STRIPE_JOBS}" rel="noopener">Go to checkout</a>.</p></div></div></aside></section>`;
  write("jobs/post/index.html", layout({ title: "Post a Job in Wellington, FL | Wellington List Job Board", description: "Post a job on the Wellington List job board for $19 a month and reach local job seekers in Wellington and western Palm Beach County.", urlPath: "/jobs/post/", body: pbody }));
  pages.push(["/jobs/post/", today, "0.5"]);

  const tcrumbs = [["Home", "/"], ["Jobs", "/jobs/"], ["Thank you", "/jobs/thanks/"]];
  const tbody = pageHead(tcrumbs, "Thanks for posting a job!", "Your payment went through. Thank you for hiring locally.") + `
<div class="wrap" style="padding:44px 0"><div class="prose prose-narrow">
  <p class="lede">We'll review your job and publish it on the <a href="/jobs/">Wellington jobs board</a>, usually within one business day.</p>
  <p>Didn't fill out the job details form yet? <a href="/jobs/post/#form">Send us your job details here</a> so we know what to post.</p>
  <p>Need a change, or filled the position? Email us at hello@wellingtonlist.com and we'll update it. You can cancel your plan anytime from your Stripe receipt email.</p>
  <p><a class="btn btn-primary" href="/jobs/">See the jobs board</a></p>
</div></div>`;
  write("jobs/thanks/index.html", layout({ title: "Thank you | Wellington List Jobs", description: "Thank you for posting a job on Wellington List.", urlPath: "/jobs/thanks/", body: tbody, noindex: true }));
}

// ---------- About, privacy, 404 ----------
{
  const crumbs = [["Home", "/"], ["About", "/about/"]];
  add("/about/", layout({ title: "About Wellington List | Independent Local Guide to Wellington, FL", description: "Wellington List is an independent, locally run guide to Wellington, Florida covering news, restaurants, events and local businesses.", urlPath: "/about/",
    body: pageHead(crumbs, "About Wellington List", "") + `<div class="wrap" style="padding:44px 0"><div class="prose prose-narrow">
    <p class="lede">Wellington List is an independent local guide to Wellington, Florida, built by a Wellington resident for the people who live, work and visit here.</p>
    <p>Wellington has world class equestrian venues, beautiful parks and a growing list of places to eat, but there has never been one place that brings it all together. That is what we are building: local news in plain English, honest guides, an events calendar and a directory of the businesses that make Wellington work.</p>
    <h2 id="ben">Who runs Wellington List</h2>
    <p>Wellington List was founded by <strong>Ben Siegel</strong>, an entrepreneur who lives in Wellington. Ben is self-taught and has spent years building and running his own online businesses, including a network of independent websites. He started Wellington List because he wanted one place where neighbors could keep up with what's happening in town, from new restaurants and roundabouts to school boundaries and county decisions, and find the local businesses they need.</p>
    <p>Ben writes and edits the news stories and guides on the site and oversees the business directory.</p>
    <h2 id="standards">Our editorial standards</h2>
    <ul>
      <li><strong>Sourced facts.</strong> News stories and guides are based on official sources such as the Village of Wellington, Palm Beach County and the school district, plus public records and local news reporting. We link to our sources at the end of every story.</li>
      <li><strong>Both sides.</strong> When there's a local debate, we explain what supporters and critics say, using their own words where we can, and we don't take sides.</li>
      <li><strong>Corrections.</strong> When facts change or we get something wrong, we update the story and add a dated update note at the top. Send corrections to <a href="mailto:hello@wellingtonlist.com">hello@wellingtonlist.com</a></li>
      <li><strong>Directory listings.</strong> Business details are checked against the business's own website or reliable public listings, and each page shows when it was last checked. Businesses can claim or correct their listing at any time.</li>
      <li><strong>Advertising.</strong> Ads are clearly labeled. Advertisers never pay for coverage in our news stories or guides.</li>
    </ul>
    <h2>Get in touch</h2><p>Have a news tip, an event or a correction? <a href="/contact/">Contact us</a>. Own a business? <a href="/add-your-business/">Add your listing</a>. Interested in advertising? <a href="/advertise/">See advertising options</a>.</p>
    <p>Wellington List is independent and is not affiliated with the Village of Wellington.</p></div></div>`, jsonld: [crumbsLD(crumbs)] }), "0.4");
}
{
  const crumbs = [["Home", "/"], ["Privacy", "/privacy/"]];
  add("/privacy/", layout({ title: "Privacy Policy | Wellington List", description: "How Wellington List handles information submitted through our forms and analytics.", urlPath: "/privacy/",
    body: pageHead(crumbs, "Privacy policy", "") + `<div class="wrap" style="padding:44px 0"><div class="prose prose-narrow">
    <p>Last updated ${fmtDate(BUILD_DATE)}. This policy explains what information WellingtonList.com ("Wellington List," "we") collects, how we use it, and your choices. Wellington List is an independent local publication and is not affiliated with the Village of Wellington.</p>
    <h2>Information you give us</h2><p>When you submit a form on this site, such as adding a business, submitting an event, or asking about advertising, we collect what you enter: for example your name, email address, phone number, business or event details, and any message. We use it to review and publish your listing or event, respond to you, and run the site.</p>
    <h2>How submissions are processed</h2><p>Form submissions are stored in a private Google Sheet operated with Google Workspace tools. To keep the directory accurate and free of spam, business and event submissions may be reviewed automatically using an AI service (Anthropic's Claude), which may check publicly available information on the web. A person may also review any submission. Only approved business and event details are published.</p>
    <h2>What we publish</h2><p>Business and event details you submit for publication (such as name, address, phone, website and description) may appear on the site and in search engines. We never publish the contact email address you give us on a submission form.</p>
    <h2>Analytics and cookies</h2><p>We use Google Analytics to understand how visitors use the site, such as which pages are viewed, how long visits last, the general location (city or region) and the type of device and browser. Google Analytics uses cookies and similar technologies, and Google may process this data under its own privacy policy. We do not use this data to identify you personally. You can block cookies in your browser settings or use the <a href="https://tools.google.com/dlpage/gaoptout" rel="noopener nofollow">Google Analytics opt-out browser add-on</a>. We do not sell your personal information.</p>
    <h2>Advertising</h2><p>Some pages on this site show ads served by Google AdSense. Third-party vendors, including Google, use cookies to serve ads based on your prior visits to this website or other websites. Google's use of advertising cookies enables it and its partners to serve ads to you based on your visits to this site and/or other sites on the Internet. You may opt out of personalized advertising by visiting <a href="https://www.google.com/settings/ads" rel="noopener nofollow">Google Ads Settings</a>, or opt out of some third-party vendors' use of cookies for personalized advertising at <a href="https://www.aboutads.info/choices/" rel="noopener nofollow">aboutads.info</a>. Learn more in <a href="https://policies.google.com/technologies/ads" rel="noopener nofollow">how Google uses information from sites that use its services</a>.</p>
    <h2>Sponsors and links</h2><p>Some placements on the site are paid sponsorships and are labeled as advertisements. This site links to other websites, including businesses we list. We are not responsible for the privacy practices of other sites.</p>
    <h2>How long we keep information</h2><p>We keep submissions as long as needed to operate the directory and respond to you. You can ask us to update or delete a listing or your submission at any time.</p>
    <h2>Children</h2><p>This site is intended for a general audience and is not directed to children under 13. We do not knowingly collect personal information from children.</p>
    <h2>Your choices and contact</h2><p>To correct or remove a listing, or to ask about the information we hold about you, email <a href="mailto:hello@wellingtonlist.com">hello@wellingtonlist.com</a> We may update this policy from time to time, and the date at the top shows the latest version.</p></div></div>`, jsonld: [crumbsLD(crumbs)] }), "0.2");
}
{
  const crumbs = [["Home", "/"], ["Contact", "/contact/"]];
  add("/contact/", layout({ title: "Contact Wellington List | Wellington, FL", description: "Contact Wellington List with news tips, corrections, business listing updates, events or advertising questions.", urlPath: "/contact/",
    body: pageHead(crumbs, "Contact us", "News tips, corrections, listings and advertising.") + `<div class="wrap" style="padding:44px 0"><div class="prose prose-narrow">
    <p class="lede">The best way to reach Wellington List is by email at <a href="mailto:hello@wellingtonlist.com">hello@wellingtonlist.com</a> We read every message and usually reply within a few business days.</p>
    <h2>News tips and corrections</h2><p>Know about something happening in Wellington, or spot a mistake in one of our stories? Email us with the details and any links or documents that help us check it. We note corrections at the top of the story.</p>
    <h2>Business listings</h2><p>To add your business for free, use the <a href="/add-your-business/">add your business form</a>. To update or remove an existing listing, use the "Claim this listing" link at the bottom of your business's page or email us.</p>
    <h2>Events</h2><p>Submit community events, fundraisers and grand openings with our <a href="/submit-event/">event form</a>.</p>
    <h2>Advertising</h2><p>See our <a href="/advertise/">advertising options</a> or email us to ask about current rates.</p>
    <p>Wellington List is independent and is not affiliated with the Village of Wellington. For village services, contact the Village of Wellington directly.</p></div></div>`, jsonld: [crumbsLD(crumbs)] }), "0.3");
}
{
  const crumbs = [["Home", "/"], ["Terms of use", "/terms/"]];
  add("/terms/", layout({ title: "Terms of Use | Wellington List", description: "The terms that apply when you use WellingtonList.com.", urlPath: "/terms/",
    body: pageHead(crumbs, "Terms of use", "") + `<div class="wrap" style="padding:44px 0"><div class="prose prose-narrow">
    <p>Last updated ${fmtDate(BUILD_DATE)}. These terms apply to your use of WellingtonList.com ("Wellington List," "we," "us"). By using the site, you agree to them. If you don't agree, please don't use the site.</p>
    <h2>Information on the site</h2><p>Wellington List publishes local news, guides, events and a business directory for general information only. We work to keep it accurate and link to our sources, but details such as business hours, phone numbers, prices, event dates and government decisions can change. Please confirm important details with the business, organizer or agency before relying on them. Nothing on the site is legal, financial, medical or professional advice.</p>
    <h2>Business listings</h2><p>Listings are based on information from businesses, their websites and public sources. A listing is not an endorsement. Business owners can ask us to correct or remove a listing at any time by emailing <a href="mailto:hello@wellingtonlist.com">hello@wellingtonlist.com</a></p>
    <h2>Your submissions</h2><p>When you submit a business, event, tip or other content, you confirm that the information is accurate and that you have the right to share it, and you give us permission to edit and publish it on the site and related channels. We may decline or remove any submission.</p>
    <h2>Advertising and links</h2><p>Advertisements are labeled. The site links to other websites, including listed businesses and our sources. We don't control those sites and aren't responsible for their content, products or privacy practices.</p>
    <h2>Use of our content</h2><p>The text, design and original images on Wellington List belong to us unless noted otherwise. You're welcome to share links to our pages and quote short excerpts with credit and a link. Please don't copy whole articles or scrape the directory without permission.</p>
    <h2>Acceptable use</h2><p>Don't use the site or its forms to send spam, false information, or anything unlawful or harmful, and don't try to interfere with how the site works.</p>
    <h2>No warranty and limitation of liability</h2><p>The site is provided "as is," without warranties of any kind. To the fullest extent allowed by law, Wellington List is not liable for any loss or damage arising from your use of the site or reliance on its content.</p>
    <h2>Changes and governing law</h2><p>We may update these terms from time to time, and the date at the top shows the latest version. These terms are governed by the laws of the State of Florida.</p>
    <h2>Contact</h2><p>Questions about these terms? Email <a href="mailto:hello@wellingtonlist.com">hello@wellingtonlist.com</a></p>
    <p>See also our <a href="/privacy/">privacy policy</a>.</p></div></div>`, jsonld: [crumbsLD(crumbs)] }), "0.2");
}
write("404.html", layout({ title: "Page not found | Wellington List", description: "This page could not be found.", urlPath: "/404.html", noindex: true,
  body: pageHead([["Home", "/"], ["Not found", "/404.html"]], "We couldn't find that page", "Try the directory, the latest news, or head back home.") + `<div class="wrap" style="padding:44px 0;display:flex;gap:12px;flex-wrap:wrap"><a class="btn btn-primary" href="/">Home</a><a class="btn btn-ghost" href="/directory/">Directory</a><a class="btn btn-ghost" href="/blog/">News</a></div>` }));

// ---------- Add-on pages (scripts/addons.mjs) ----------
buildAddons({ places, events, posts, CATS, catLabel, layout, add, write, pageHead, crumbsLD, esc, listingCard, postCard, sponsor, newsletter, fmtDate, SITE, SRC, OUT, BUILD_DATE });

// ---------- Assets, sitemap, robots, feed ----------
fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
// Search index for the sticky predictive search bar: [type, title, url, subtitle, extra keywords]
{
  const isGone = p => /^(permanently closed|closed)/i.test(p.status || "");
  const idx = [];
  for (const sp of servicePagesBuilt) idx.push(["Service", sp.noun + " in Wellington", `/services/${sp.slug}/`, sp.count + " local providers", ""]);
  for (const [u, t] of [["/restaurants/", "Restaurants in Wellington"], ["/things-to-do/", "Things to do in Wellington"], ["/equestrian/", "Equestrian season guide: WEF, polo, dressage"], ["/events/", "Wellington events calendar"], ["/services/", "Local services directory"], ["/directory/", "Full Wellington directory"], ["/blog/", "Wellington news and guides"], ["/add-your-business/", "Add your business (free listing)"], ["/submit-event/", "Submit an event"], ["/events/calendar/", "Events calendar by month"], ["/map/", "Wellington map: what's open now"], ["/deals/", "Deals, happy hours and kids eat free"], ["/openings-closings/", "Openings and closings: what's new and coming soon"], ["/neighborhoods/", "Wellington neighborhood guides"], ["/resident-guide/", "Resident guide: trash, permits, taxes, schools"], ["/best-of-wellington/", "Best of Wellington: vote for local favorites"]]) idx.push(["Guide", t, u, "", ""]);
  for (const e of events) idx.push(["Event", e.title, `/events/#${e.slug}`, e.venue || "", ""]);
  for (const p of places) if (!isGone(p)) idx.push(["Place", p.name, `/places/${p.slug}/`, [p.type, p.area].filter(Boolean).join(" · "), (CATS.find(c => c.id === p.cat) || {}).label || ""]);
  for (const p of posts) idx.push(["News", p.h1 || p.title, `/blog/${p.slug}/`, p.category || "", ""]);
  fs.writeFileSync(path.join(OUT, "assets/search.json"), JSON.stringify(idx));
}
fs.writeFileSync(path.join(OUT, "assets/site.css"), read("assets/base.css") + read("assets/extra.css") + read("assets/sponsors.css") + read("assets/featured.css") + read("assets/addons.css") +"\n.foot-h{font-size:14px;color:#fff;margin:0 0 14px;font-weight:600;font-family:var(--sans)}\n.h4{font-family:var(--serif);font-weight:500;font-size:22px;margin:2px 0 0;line-height:1.2}\n");
for (const f of ["main.js", "config.js", "addons.js"]) fs.copyFileSync(path.join(SRC, "assets", f), path.join(OUT, "assets", f));
for (const f of fs.readdirSync(path.join(SRC, "static"))) fs.copyFileSync(path.join(SRC, "static", f), path.join(OUT, f.startsWith("asset-") ? "assets/" + f.slice(6) : f));

if (fs.existsSync(path.join(SRC, "photos"))) fs.cpSync(path.join(SRC, "photos"), path.join(OUT, "assets/photos"), { recursive: true });
if (fs.existsSync(PREMIUM_DIR)) fs.cpSync(PREMIUM_DIR, path.join(OUT, "assets/premium"), { recursive: true });
if (fs.existsSync(path.join(SRC, "covers"))) { fs.mkdirSync(path.join(OUT, "assets/covers"), { recursive: true }); for (const f of fs.readdirSync(path.join(SRC, "covers"))) fs.copyFileSync(path.join(SRC, "covers", f), path.join(OUT, "assets/covers", f)); }
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(([u, m, pr]) => `  <url><loc>${SITE}${u}</loc><lastmod>${m}</lastmod><priority>${pr}</priority></url>`).join("\n")}
</urlset>
`);
// TEMPORARY (AdSense, Nov 17 2026): list every noindexed page in a separate sitemap so Google
// recrawls them sooner, sees the noindex tag and drops them from its index. Remove once they're out.
const RECRAWL_NOINDEX = true;
if (RECRAWL_NOINDEX) {
  const noidx = [];
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (e.name !== "assets") walk(path.join(dir, e.name), rel + e.name + "/"); continue; }
      if (e.name !== "index.html") continue;
      if (/<meta name="robots" content="noindex">/.test(fs.readFileSync(path.join(dir, e.name), "utf8"))) noidx.push("/" + rel);
    }
  })(OUT, "");
  const today = new Date().toISOString().slice(0, 10);
  write("sitemap-recrawl.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${noidx.sort().map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
</urlset>
`);
  console.log(`Recrawl sitemap: ${noidx.length} noindexed pages.`);
}
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
write("feed.xml", `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Wellington List</title><link>${SITE}/</link><description>Local news and guides for Wellington, Florida</description>
${posts.map(p => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}/</link><guid>${SITE}/blog/${p.slug}/</guid><pubDate>${new Date(p.published + "T12:00:00Z").toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join("\n")}
</channel></rss>
`);
write("CNAME", "wellingtonlist.com\n");
write(".nojekyll", "");
console.log(`Built ${pages.length} pages, ${places.length} places, ${events.length} events, ${posts.length} posts.`);
