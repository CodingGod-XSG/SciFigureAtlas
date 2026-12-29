import { picker } from "./pick.js";
import { user } from "./user.js";
const $ = s => document.querySelector(s), el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const { repo: REPO = "", raw: RAW = `https://raw.githubusercontent.com/${REPO}/`, desktop: DESK = "" } = window.ATLAS || {};
const T = {
  en: { ph: "Search figures, papers, authors, captions", add: "Add a figure", type: "Chart type", topic: "Topic", src: "Source", year: "Year", hue: "Main colour", n: (a, b) => a === b ? `${b} figures` : `${a} of ${b} figures`, sort: "Sort", s: { best: "Best first", new: "Newest paper", old: "Oldest paper", add: "Recently added" }, none: "No figure matches these filters.", clear: "Clear filters", paper: "Paper", auth: "Authors", pub: "Published in", lic: "Licence", fig: "Figure", chg: "Changes", chgv: "Cropped from the article and converted to WebP", cite: "Copy citation", open: "Read the paper", edit: "Report a problem", copied: "Copied", cap: "Original caption", by: "Added by", local: "Adding figures works once the site is on GitHub.", close: "Close", prev: "Previous", next: "Next", desk: "Desktop app",
    foot: ["Every figure here was published under a Creative Commons Attribution licence (CC BY) or was contributed by its author under that licence. Copyright stays with the authors. If you reuse a figure, cite the paper and keep the licence notice.", "This is an independent reference collection. It is not affiliated with or endorsed by any publisher or conference. To have a figure corrected or removed, open an issue in the repository."] },
  zh: { ph: "搜索图、论文、作者、图注", add: "添加图片", type: "图类", topic: "主题", src: "来源", year: "年份", hue: "主色", n: (a, b) => a === b ? `共 ${b} 张` : `${a} / ${b} 张`, sort: "排序", s: { best: "推荐优先", new: "论文最新", old: "论文最早", add: "最近添加" }, none: "没有符合条件的图。", clear: "清除筛选", paper: "论文", auth: "作者", pub: "发表于", lic: "许可", fig: "图号", chg: "改动", chgv: "从论文中裁出并转为 WebP", cite: "复制引用", open: "阅读原文", edit: "反馈问题", copied: "已复制", cap: "原图注", by: "添加者", local: "网站上线到 GitHub 后才能添加图片。", close: "关闭", prev: "上一张", next: "下一张", desk: "桌面版",
    foot: ["这里的图都以知识共享署名许可（CC BY）发表，或由作者本人以该许可提供。版权归原作者所有；再次使用时请引用论文并保留许可说明。", "本站是独立整理的参考图集，与任何出版社或会议无关，也未获其认可。需要更正或撤下某张图，请在仓库里提 issue。"] } };
const HUES = [["red", "#d1495b"], ["orange", "#ee964b"], ["yellow", "#f2c14e"], ["green", "#5b9e5f"], ["teal", "#2a9d8f"], ["blue", "#3a7ca5"], ["purple", "#7d5ba6"], ["grey", "#8d99a0"]];
let lang = localStorage.lang || (navigator.language.startsWith("zh") ? "zh" : "en"), L = T[lang], A = [], TAX = {}, CAP = null, F = { q: "", mine: [], type: [], topic: [], src: [], year: [], hue: [] }, sort = "best", cur = [], shown = 0, tail = 0, at = -1;
const tn = c => (TAX.types[c] || TAX.groups[c] || [c, c])[lang === "zh" ? 1 : 0], tt = t => lang === "zh" ? TAX.topics[t] || t : t;
const src = (m, d) => `${m.sha ? RAW + m.sha + "/" : ""}images/${d}/${m.id}.${m.ext || "webp"}`; // figures newer than the published site come straight from the repository
const lab = (k, v) => k === "mine" ? P.label() : k === "type" ? tn(v) : k === "topic" ? tt(v) : v;
const has = { mine: m => P.has(m.id), type: (m, v) => m.types.some(t => t.startsWith(v)), topic: (m, v) => m.topics.includes(v), src: (m, v) => m.venue === v, year: (m, v) => String(m.year) === v, hue: (m, v) => m.hues.includes(v) };
const pass = (m, skip) => Object.entries(has).every(([k, f]) => k === skip || !F[k].length || (k === "topic" || k === "hue" ? F[k].every(v => f(m, v)) : F[k].some(v => f(m, v)))) && (!F.q || F.q.split(/\s+/).every(w => (m.s ||= [m.title, m.paper, m.authors, m.venue, m.year, ...m.types.flatMap(t => TAX.types[t] || []), ...m.topics, ...m.topics.map(t => TAX.topics[t])].join(" ").toLowerCase()).includes(w) || CAP && (CAP[m.id] || "").toLowerCase().includes(w)));
const toggle = (k, v) => { F[k] = F[k].includes(v) ? F[k].filter(x => x !== v) : [...F[k], v]; run(); };
function write() { const p = new URLSearchParams(); for (const k in F) if (F[k].length) p.set(k, k === "q" ? F.q : F[k].join("|")); if (sort !== "best") p.set("sort", sort); history.replaceState(null, "", (p.size ? "?" + p : location.pathname) + location.hash); }
function read() { const p = new URLSearchParams(location.search); for (const k in F) F[k] = k === "q" ? p.get(k) || "" : (p.get(k) || "").split("|").filter(Boolean); sort = p.get("sort") || "best"; $("#q").value = F.q; }
function side() {
  const box = $("#side"), y = box.scrollTop, open = new Set([...box.querySelectorAll("details[open]")].map(d => d.dataset.g)); box.replaceChildren();
  const cnt = (k, vs) => { const S = A.filter(m => pass(m, k)); return vs.map(v => [v, S.filter(m => has[k](m, v)).length]); };
  const btn = (k, v, n, c = "") => { const b = el("button", { className: "f " + c, onclick: () => toggle(k, v) }, el("span", { textContent: lab(k, v) }), el("small", { textContent: n })); b.setAttribute("aria-pressed", F[k].includes(v)); return b; };
  if (P.size() || F.mine.length) { const b = el("button", { className: "f mine", onclick: () => toggle("mine", "1") }, el("span", { textContent: P.label() }), el("small", { textContent: P.size() })); b.setAttribute("aria-pressed", F.mine.length > 0); box.append(b); }
  box.append(el("h2", { textContent: L.type }));
  const TC = Object.fromEntries(cnt("type", [...Object.keys(TAX.groups), ...Object.keys(TAX.types)]));
  for (const g in TAX.groups) { const kids = Object.keys(TAX.types).filter(t => t.startsWith(g) && (TC[t] || F.type.includes(t))); if (!kids.length) continue; const d = el("details", {}, el("summary", {}, el("span", { textContent: tn(g) }), el("small", { textContent: TC[g] })), ...kids.map(t => btn("type", t, TC[t], "kid"))); d.dataset.g = g; d.open = open.has(g) || kids.some(t => F.type.includes(t)); box.append(d); }
  box.append(el("h2", { textContent: L.hue })); const h = el("div", { className: "hues" }); for (const [n, c] of HUES) { const b = el("button", { title: n, onclick: () => toggle("hue", n) }); b.style.background = c; b.setAttribute("aria-label", n); b.setAttribute("aria-pressed", F.hue.includes(n)); h.append(b); } box.append(h);
  for (const [k, vs] of [["topic", Object.keys(TAX.topics)], ["src", [...new Set(A.map(m => m.venue))]], ["year", [...new Set(A.map(m => String(m.year)))]]]) { box.append(el("h2", { textContent: L[k] })); const c = cnt(k, vs).filter(([v, n]) => n || F[k].includes(v)); c.sort(k === "year" ? (a, b) => b[0].localeCompare(a[0]) : (a, b) => b[1] - a[1]); c.forEach(([v, n]) => box.append(btn(k, v, n))); }
  box.scrollTop = y;
}
function run() {
  write(); cur = A.filter(m => pass(m)); const by = { best: (a, b) => b.best - a.best || a.r - b.r, new: (a, b) => b.year - a.year || a.r - b.r, old: (a, b) => a.year - b.year || a.r - b.r, add: (a, b) => (b.added || "").localeCompare(a.added || "") || a.r - b.r }; cur.sort(by[sort] || by.best);
  $("#count").textContent = L.n(cur.length, A.length); $("#chips").replaceChildren(...Object.keys(has).flatMap(k => F[k].map(v => el("button", { className: "chip", textContent: lab(k, v), onclick: () => toggle(k, v) }))));
  side(); P.reset(); P.bar(); shown = tail = 0; $("#grid").replaceChildren(); if (!cur.length) $("#grid").append(el("div", { className: "none" }, el("div", { textContent: F.mine.length && !P.size() ? P.empty() : L.none }), el("button", { className: "ghost", textContent: L.clear, onclick: () => { for (const k in F) F[k] = k === "q" ? "" : []; $("#q").value = ""; run(); } }))); more();
}
function rows(list, W) { // justified rows: figures keep their proportions and each row fills the width
  const H = W < 600 ? 150 : 210, gap = 10, out = []; let row = [], sum = 0;
  for (const m of list) { const a = Math.min(3.2, Math.max(.55, m.w / m.h)); row.push([m, a]); sum += a; if (sum * H + gap * (row.length - 1) >= W) { out.push([row, (W - gap * (row.length - 1)) / sum]); row = []; sum = 0; } }
  if (row.length) out.push([row, Math.min(H, (W - gap * (row.length - 1)) / sum)]); return out;
}
function fill() {
  if (shown >= cur.length) return; const g = $("#grid"), W = g.clientWidth - 1; for (let i = 0; i < tail; i++) g.lastChild.remove(); const from = shown - tail, part = cur.slice(from, shown + 60), R = rows(part, W); let i = from; tail = 0;
  for (const [row, h] of R) for (const [m, a] of row) { const k = i++, im = el("img", { src: src(m, "thumb"), alt: m.title, loading: "lazy", decoding: "async" }), b = el("button", { className: "fig", title: m.title, onclick: e => P.click(e, k) || view(k) }, el("span", { className: "im" }, im), el("span", { className: "cap" }, el("b", { textContent: `${m.venue} ${m.year}` }), `  ${m.title}`)); const c = el("div", { className: "cell" }, b); c.style.width = a * h + "px"; c.style.height = h + 26 + "px"; P.tile(c, m, k); g.append(c); }
  shown = i; if (shown < cur.length) { const last = R.at(-1)[0]; tail = last.length; }
}
const cite = m => `${m.authors}. ${m.paper}. ${m.venue} (${m.year}). ${m.fig}. ${m.url}. Licensed under ${m.licence}.`;
function toast(t, ms = 1800) { let e = $("#toast") || document.body.appendChild(el("div", { id: "toast" })); ([...document.querySelectorAll("dialog[open]")].at(-1) || document.body).append(e); e.textContent = t; e.classList.add("on"); clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove("on"), ms === true ? 60000 : ms); }
const copy = s => navigator.clipboard.writeText(s).then(() => toast(L.copied));
function view(i) {
  at = i; const m = cur[i], D = $("#view"); if (!m) return; history.replaceState(null, "", location.pathname + location.search + "#" + m.id);
  const stage = el("div", { className: "stage" }), im = el("img", { src: src(m, "full"), alt: m.title, onclick: () => stage.classList.toggle("zoom") }); stage.append(im);
  if (i > 0) stage.append(el("button", { className: "nav prev", ariaLabel: L.prev, innerHTML: '<svg viewBox="0 0 20 20"><path d="M12 4 6 10l6 6"/></svg>', onclick: () => view(i - 1) })); if (i < cur.length - 1) stage.append(el("button", { className: "nav next", ariaLabel: L.next, innerHTML: '<svg viewBox="0 0 20 20"><path d="m8 4 6 6-6 6"/></svg>', onclick: () => view(i + 1) }));
  const dl = el("dl"), row = (k, v, html) => { if (v) dl.append(el("dt", { textContent: k }), el("dd", html ? { innerHTML: v } : { textContent: v })); }; row(L.paper, m.paper); row(L.auth, m.authors); row(L.pub, `${m.venue}, ${m.year}`); row(L.fig, m.fig);
  const la = el("a", { href: m.licence_url, target: "_blank", rel: "noopener", textContent: m.licence }); dl.append(el("dt", { textContent: L.lic }), el("dd", {}, la)); const own = m.venue === "Own work"; if (!own) row(L.chg, m.changes || L.chgv); if (m.by) row(L.by, m.by);
  const jump = (k, v) => () => { for (const x in F) F[x] = x === "q" ? "" : []; $("#q").value = ""; F[k] = [v]; D.close(); run(); scrollTo(0, 0); };
  const info = el("div", { className: "info" }, el("h1", { textContent: m.title }), m.note ? el("p", { className: "note", textContent: m.note }) : null,
    el("div", { className: "acts" }, own ? "" : el("a", { href: m.url, target: "_blank", rel: "noopener", textContent: L.open }), el("button", { textContent: L.cite, onclick: () => copy(cite(m)) }), P.control(() => [m]), P.act(m), ...(U.acts(m) || [REPO ? el("a", { href: `https://github.com/${REPO}/issues/new?template=edit-figure.yml&title=${encodeURIComponent("Edit " + m.id)}&figure_id=${m.id}`, target: "_blank", rel: "noopener", textContent: L.edit }) : null])),
    dl, el("div", { className: "tags" }, ...m.types.map(t => el("button", { textContent: tn(t), onclick: jump("type", t) })), ...m.topics.map(t => el("button", { textContent: tt(t), onclick: jump("topic", t) }))),
    el("div", { className: "pal" }, ...m.colors.map(c => { const s = el("i"); s.style.background = c; return el("button", { onclick: () => copy(c) }, s, c); })), el("p", { className: "captn", textContent: (CAP || {})[m.id] || "" }));
  D.replaceChildren(stage, info, el("button", { className: "close", ariaLabel: L.close, innerHTML: '<svg viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg>', onclick: () => D.close() })); if (!D.open) D.showModal(); [cur[i + 1]].forEach(n => n && (new Image().src = src(n, "full")));
}
function words() { L = T[lang]; document.documentElement.lang = lang; $("#lang").textContent = lang === "en" ? "中文" : "English"; $("#q").placeholder = L.ph; const a = $("#add"); a.textContent = a.ariaLabel = L.add; if (REPO) a.href = `https://github.com/${REPO}/issues/new?template=add-figure.yml`; else a.onclick = () => toast(L.local); U.head(); $("#desk").hidden = !DESK; $("#desk").textContent = L.desk; $("#desk").onclick = () => U.desktop(DESK); $("#sortl").textContent = L.sort; $("#sort").replaceChildren(...Object.entries(L.s).map(([v, t]) => el("option", { value: v, textContent: t, selected: v === sort }))); $("#foot").replaceChildren(...L.foot.map(t => el("p", { textContent: t }))); }
$("#lang").onclick = () => { lang = localStorage.lang = lang === "en" ? "zh" : "en"; words(); run(); };
let qt; $("#q").oninput = e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value.trim().toLowerCase(); run(); }, 160); };
$("#sort").onchange = e => { sort = e.target.value; run(); };
$("#menu").onclick = e => e.currentTarget.setAttribute("aria-expanded", document.body.classList.toggle("filters"));
$(".brand").onclick = e => { e.preventDefault(); for (const k in F) F[k] = k === "q" ? "" : []; $("#q").value = ""; run(); scrollTo(0, 0); };
$("#view").addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search)); $("#view").onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };
addEventListener("keydown", e => { if ($("#view").open) { if (e.key === "ArrowLeft") view(at - 1); if (e.key === "ArrowRight") view(at + 1); } else if (e.key === "/" && document.activeElement !== $("#q")) { e.preventDefault(); $("#q").focus(); } });
const more = () => { while (shown < cur.length && $("#more").getBoundingClientRect().top < innerHeight + 1200) fill(); };
addEventListener("scroll", more, { passive: true });
let rt, rw = innerWidth; addEventListener("resize", () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(rt); rt = setTimeout(() => { const n = shown; shown = 0; tail = 0; $("#grid").replaceChildren(); do fill(); while (shown < Math.min(n, cur.length)); more(); }, 150); });
function merge({ items = [], gone = [], sha }) { // apply changes that the published files do not contain yet
  A = A.filter(m => !gone.includes(m.id));
  for (const { caption = "", sha: s, ...m } of items) { const i = A.findIndex(x => x.id === m.id); if (!TAX.types[m.types?.[0]]) continue; NEW[m.id] = caption; if (CAP) CAP[m.id] = caption; m.colors ||= []; m.hues ||= []; m.best ||= 0; if (i < 0) A.push({ ...m, r: -1, sha: s || sha }); else A[i] = { ...m, r: A[i].r, ...(A[i].sha ? { sha: A[i].sha } : {}) }; }
}
const show = id => { let i = cur.findIndex(m => m.id === id); if (i < 0) { for (const k in F) F[k] = k === "q" ? "" : []; $("#q").value = ""; run(); i = cur.findIndex(m => m.id === id); } if (i >= 0) view(i); };
const NEW = {}, X = { el, $, toast, F, src, cite, run, side, merge, show, get A() { return A; }, get TAX() { return TAX; }, get CAP() { return CAP; }, get cur() { return cur; }, get lang() { return lang; } }, P = picker(X), U = user(X, P);
const D0 = await (await fetch("data/index.json")).json(); TAX = D0.taxonomy; A = D0.items; A.forEach((m, i) => m.r = i); read(); words(); run(); const h0 = location.hash.slice(1), hit = () => { const i = h0 && !$("#view").open ? cur.findIndex(m => m.id === h0) : -1; if (i >= 0) view(i); return i >= 0; }, seen = hit();
U.start(D0.at).then(() => { if (!seen && h0) hit(); });
CAP = Object.assign(await (await fetch("data/captions.json")).json(), NEW); if ($("#view").open) view(at); if (F.q) run();
