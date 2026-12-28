// Accounts and in-page editing for SciFigure Atlas (Cloudflare Worker + D1).
// The browser stretches passwords (PBKDF2, 600,000 rounds) and shrinks images; this service checks who is asking,
// checks the licence, and writes each change to the GitHub repository as one commit.
import TAX from "../data/taxonomy.json" with { type: "json" };

const DAY = 86400, now = () => Math.floor(Date.now() / 1000), today = () => new Date().toISOString().slice(0, 10);
class Stop extends Error { constructor(status, code, detail = "") { super(code); Object.assign(this, { status, code, detail }); } }
const need = (ok, status, code, detail) => { if (!ok) throw new Stop(status, code, detail); };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const rand = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; };
const text = (v, max) => String(v ?? "").replace(/\r/g, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, max);
const line = (v, max) => text(v, max * 2).replace(/\s+/g, " ").slice(0, max);
const q = (env, sql, ...v) => env.DB.prepare(sql).bind(...v);

/* ---------- accounts ----------
   user: anyone who registers (favourites) · editor: may add, change and remove figures · admin: also decides who may edit · owner: the first admin */
async function limit(env, key, max, secs) {
  const t = now(), r = await q(env, "INSERT INTO tries(key, n, ends) VALUES(?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET n = CASE WHEN ends < ?3 THEN 1 ELSE n + 1 END, ends = CASE WHEN ends < ?3 THEN ?2 ELSE ends END RETURNING n", key, t + secs, t).first();
  need(r.n <= max, 429, "slow");
}
const setting = async (env, k, d) => (await q(env, "SELECT v FROM settings WHERE k = ?", k).first())?.v ?? d;
const ipkey = async (env, req) => { // addresses are only kept as a salted hash, for counting attempts
  await q(env, "INSERT OR IGNORE INTO settings(k, v) VALUES('salt', ?)", rand(16)).run();
  return (await sha(await setting(env, "salt", "") + (req.headers.get("CF-Connecting-IP") || ""))).slice(0, 24);
};
const RANK = { user: 0, editor: 1, admin: 2, owner: 3 }, boss = u => RANK[u.role] > 1;
const pub = u => ({ id: u.id, user: u.user, name: u.name, role: u.role, asks: !!u.asks });
async function who(env, req, rank = 0) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer /, ""); need(/^[0-9a-f]{64}$/.test(t), 401, "signin");
  const u = await q(env, "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.ends > ?", await sha(t), now()).first();
  need(u && u.status === "active", 401, "signin"); need(RANK[u.role] >= rank, 403, rank > 1 ? "admin" : "editor"); return u;
}
async function session(env, u) {
  const t = rand(), n = now();
  await env.DB.batch([q(env, "INSERT INTO sessions(hash, user_id, ends) VALUES(?, ?, ?)", await sha(t), u.id, n + 60 * DAY), q(env, "UPDATE users SET seen = ? WHERE id = ?", n, u.id),
    q(env, "DELETE FROM sessions WHERE ends < ?", n), q(env, "DELETE FROM tries WHERE ends < ?", n), q(env, "DELETE FROM links WHERE ends < ?", n), q(env, "DELETE FROM blobs WHERE at < ?", n - 2 * DAY)]);
  return { token: t, me: pub(u) };
}
const key = v => { need(/^[0-9a-f]{64}$/.test(v || ""), 400, "form"); return v; };
const link = async (env, code, kind) => { need(/^[0-9a-f]{40}$/.test(code || ""), 400, "link"); const r = await q(env, "DELETE FROM links WHERE hash = ? AND kind = ? AND ends > ? RETURNING *", await sha(code), kind, now()).first(); need(r, 400, "link"); return r; };
const note = (env, u, act, what, more = {}) => q(env, "INSERT INTO log(at, user_id, name, act, figure, what, before, after, files, sha) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", more.at || now(), u.id, u.name, act, more.figure ?? null, what, more.before ? JSON.stringify(more.before) : null, more.after ? JSON.stringify(more.after) : null, more.files ? JSON.stringify(more.files) : null, more.sha ?? null);

async function register(env, req, b) {
  const user = text(b.user, 40), name = line(b.name, 40); key(b.key);
  need(/^[A-Za-z0-9_.-]{3,24}$/.test(user), 400, "username"); need(name, 400, "name");
  if (!b.setup) { need(await setting(env, "open", "1") === "1", 403, "closed"); await limit(env, "r:" + await ipkey(env, req), 5, DAY); await limit(env, "r", 200, DAY); }
  need(!await q(env, "SELECT 1 FROM users WHERE user = ?", user).first(), 409, "taken");
  if (b.setup) await link(env, b.setup, "setup"); // the one-time link that makes the first administrator
  const salt = rand(16), hash = await sha(salt + b.key), role = b.setup ? "owner" : "user";
  const u = await q(env, "INSERT INTO users(user, name, note, salt, hash, role, asks, made) VALUES(?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING *", user, name, line(b.note, 120), salt, hash, role, b.ask && !b.setup ? 1 : 0, now()).first();
  need(u, 409, "taken"); return session(env, u);
}
async function login(env, req, b) {
  const user = text(b.user, 40).toLowerCase(), ip = await ipkey(env, req); key(b.key);
  await limit(env, `l:${ip}`, 40, 900); await limit(env, `l:${ip}:${user}`, 10, 900); await limit(env, `u:${user}`, 100, 3600);
  const u = await q(env, "SELECT * FROM users WHERE user = ?", user).first(), h = await sha((u?.salt || "0".repeat(32)) + b.key);
  need(u && same(h, u.hash), 401, "wrong"); need(u.status === "active", 403, "off"); return session(env, u);
}
async function password(env, req, b) {
  const u = await who(env, req); await limit(env, `p:${u.id}`, 10, 900); need(same(await sha(u.salt + key(b.old)), u.hash), 400, "wrongold");
  return setkey(env, u, b.key);
}
async function setkey(env, u, k) { const salt = rand(16); await env.DB.batch([q(env, "UPDATE users SET salt = ?, hash = ? WHERE id = ?", salt, await sha(salt + key(k)), u.id), q(env, "DELETE FROM sessions WHERE user_id = ?", u.id)]); return session(env, u); }
async function reset(env, req, b) {
  await limit(env, "x:" + await ipkey(env, req), 20, 3600); key(b.key); const r = await link(env, b.code, "reset"), u = await q(env, "SELECT * FROM users WHERE id = ?", r.user_id).first();
  need(u && u.status === "active", 403, "off"); return { ...await setkey(env, u, b.key) };
}
async function ask(env, req, b) { const u = await who(env, req); need(u.role === "user", 409, "again"); await q(env, "UPDATE users SET asks = 1, note = ? WHERE id = ?", line(b.note, 120), u.id).run(); return { me: { ...pub(u), asks: true } }; }
async function leave(env, req, b) { // the change history keeps the name, as it does on GitHub
  const u = await who(env, req); need(u.role !== "owner", 403, "protected"); await limit(env, `p:${u.id}`, 10, 900); need(same(await sha(u.salt + key(b.key)), u.hash), 400, "wrongold");
  await env.DB.batch(["favs", "sessions", "links", "blobs"].map(t => q(env, `DELETE FROM ${t} WHERE user_id = ?`, u.id)).concat(q(env, "DELETE FROM users WHERE id = ?", u.id))); return {};
}
const favs = async (env, u) => (await q(env, "SELECT figure FROM favs WHERE user_id = ? ORDER BY at DESC LIMIT 2000", u.id).all()).results.map(r => r.figure);
async function favour(env, req, b) {
  const u = await who(env, req), L = v => [...new Set(Array.isArray(v) ? v : [])].filter(x => typeof x === "string" && /^[A-Za-z0-9-]{1,40}$/.test(x)).slice(0, 500), plus = L(b.add), less = L(b.del); need((await q(env, "SELECT COUNT(*) n FROM favs WHERE user_id = ?", u.id).first()).n + plus.length <= 2000, 400, "full");
  const S = [...plus.map(f => q(env, "INSERT OR IGNORE INTO favs(user_id, figure, at) VALUES(?, ?, ?)", u.id, f, now())), ...less.map(f => q(env, "DELETE FROM favs WHERE user_id = ? AND figure = ?", u.id, f))]; if (S.length) await env.DB.batch(S); return { favs: await favs(env, u) };
}
async function people(env, req) {
  await who(env, req, 2); const { results } = await q(env, "SELECT id, user, name, note, role, asks, status, made, seen, (SELECT COUNT(*) FROM log WHERE user_id = users.id AND figure IS NOT NULL) n FROM users ORDER BY asks DESC, status = 'off', role = 'user', made LIMIT 2000").all();
  return { users: results, open: await setting(env, "open", "1") === "1" };
}
async function manage(env, req, b, id) {
  const me = await who(env, req, 2), u = await q(env, "SELECT * FROM users WHERE id = ?", +id).first(); need(u, 404, "gone"); need(u.id !== me.id && u.role !== "owner", 403, "protected");
  const as = `${u.name} (${u.user})`, set = (sql, act) => env.DB.batch([q(env, sql, u.id), note(env, me, act, as)]), out = () => q(env, "DELETE FROM sessions WHERE user_id = ?", u.id).run();
  if (Object.hasOwn({ user: 1, editor: 1, admin: 1 }, b.do)) { need(u.status === "active" && (u.role !== b.do || u.asks), 409, "again"); await set(`UPDATE users SET role = '${b.do}', asks = 0 WHERE id = ?`, b.do === "user" && u.role === "user" ? "decline" : b.do); }
  else if (b.do === "off") { await set("UPDATE users SET status = 'off', role = 'user', asks = 0 WHERE id = ?", "off"); await out(); }
  else if (b.do === "on") { need(u.status === "off", 409, "again"); await set("UPDATE users SET status = 'active' WHERE id = ?", "on"); }
  else if (b.do === "reset") { need(u.status === "active", 409, "again"); const code = rand(20); await env.DB.batch([q(env, "DELETE FROM links WHERE user_id = ?", u.id), q(env, "INSERT INTO links(hash, kind, user_id, ends) VALUES(?, 'reset', ?, ?)", await sha(code), u.id, now() + 3 * DAY), note(env, me, "reset", as)]); return { code }; }
  else throw new Stop(400, "form");
  return people(env, req);
}

/* ---------- papers and licences ---------- */
const plain = s => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const names = a => a.slice(0, 6).join(", ") + (a.length > 6 ? ", et al" : "");
const out = (u, o = {}) => fetch(u, { ...o, headers: { "User-Agent": "scifigure-atlas/1.0", ...o.headers }, signal: AbortSignal.timeout(20000) }).catch(() => { throw new Stop(502, "lookup"); });
async function crossref(doi) { // Crossref limits how often one address may ask, and Workers share addresses, so try again in two ways
  const e = encodeURIComponent(doi), ways = [`works?rows=1&select=title,author,container-title,issued,license,DOI&filter=doi:${e}`, `works/${e}`, `works?rows=1&select=title,author,container-title,issued,license,DOI&filter=doi:${e}`];
  for (const [i, w] of ways.entries()) {
    if (i) await new Promise(r => setTimeout(r, 700 * i)); const r = await fetch("https://api.crossref.org/" + w, { headers: { "User-Agent": "scifigure-atlas/1.0" }, signal: AbortSignal.timeout(9000) }).catch(() => null);
    if (r?.status === 404) return null; if (r?.ok) { const m = (await r.json().catch(() => ({}))).message; if (m) return m.items ? m.items[0] || null : m; }
  }
  throw new Stop(502, "lookup");
}
function licence(urls) {
  const cc = urls.filter(u => /creativecommons\.org/.test(u)), zero = cc.some(u => /\/publicdomain\/zero\//.test(u)), by = cc.map(u => (u.match(/\/licenses\/by\/(\d\.\d)/) || [])[1]);
  if (zero) return { ok: "yes", licence: "CC0 1.0", licence_url: "https://creativecommons.org/publicdomain/zero/1.0/" };
  if (cc.length && by.every(Boolean)) return { ok: "yes", licence: `CC BY ${by[0]}`, licence_url: `https://creativecommons.org/licenses/by/${by[0]}/` };
  return cc.length ? { ok: "no", found: "CC " + ((cc.find(u => !/\/licenses\/by\/\d/.test(u)) || "").match(/licenses\/([a-z-]+)/) || ["", "?"])[1].toUpperCase() } : { ok: "unknown" };
}
async function paper(env, raw) {
  const s = text(raw, 400), ax = s.match(/arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})/i) || s.match(/10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i) || s.match(/^(?:arxiv:)?\s*(\d{4}\.\d{4,5})(?:v\d+)?$/i);
  let dec = s; try { dec = decodeURIComponent(s); } catch {}
  const doi = !ax && (dec.match(/10\.\d{4,9}\/[^\s?#"<>]+/) || [""])[0].replace(/[.,;)]+$/, "").toLowerCase(); need(ax || doi, 400, "link_form");
  const id = ax ? "arxiv:" + ax[1] : doi, hit = await q(env, "SELECT data FROM papers WHERE link = ? AND at > ?", id, now() - DAY).first(); if (hit) return JSON.parse(hit.data);
  let p;
  if (ax) {
    const r = await out(`https://export.arxiv.org/oai2?verb=GetRecord&metadataPrefix=arXiv&identifier=oai:arXiv.org:${ax[1]}`); need(r.ok, 502, "lookup"); const x = await r.text(), g = t => plain((x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || ["", ""])[1]);
    need(g("title"), 404, "nopaper"); const au = [...x.matchAll(/<author>([\s\S]*?)<\/author>/g)].map(m => plain(`${(m[1].match(/<forenames>([\s\S]*?)<\/forenames>/) || ["", ""])[1]} ${(m[1].match(/<keyname>([\s\S]*?)<\/keyname>/) || ["", ""])[1]}`));
    p = { paper: g("title"), authors: names(au), venue: "arXiv", year: +g("created").slice(0, 4), url: `https://arxiv.org/abs/${ax[1]}`, ...licence([g("license")]) };
  } else {
    const d = await crossref(doi); need(d, 404, "nopaper");
    p = { paper: plain(d.title?.[0] || ""), authors: names((d.author || []).map(a => plain(`${a.given || ""} ${a.family || a.name || ""}`))), venue: plain(d["container-title"]?.[0] || ""), year: d.issued?.["date-parts"]?.[0]?.[0] || 0, url: "https://doi.org/" + d.DOI, ...licence((d.license || []).map(x => x.URL)) };
  }
  need(p.paper && p.authors && p.year, 404, "nopaper"); if (p.ok !== "unknown") await q(env, "INSERT OR REPLACE INTO papers(link, data, at) VALUES(?, ?, ?)", id, JSON.stringify(p), now()).run(); return p;
}

/* ---------- the repository ---------- */
async function gh(env, method, path, body, raw) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}/${path}`, { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "scifigure-atlas" }, signal: AbortSignal.timeout(30000) }).catch(() => { throw new Stop(502, "github", "timeout"); });
  if (r.ok) return r.json(); const t = (await r.text()).slice(0, 300); console.log("github", method, path.slice(0, 80), r.status, t);
  throw Object.assign(new Stop(502, r.status === 401 || r.status === 403 ? "token" : "github", String(r.status)), { gh: r.status });
}
// make(head) returns [{ path, sha | content | null }]; it runs again if someone else saved in between.
async function commit(env, u, message, make) {
  for (let n = 0; ; n++) {
    const head = (await gh(env, "GET", "git/ref/heads/main")).object.sha, files = await make(head), at = now(), by = { name: u.name, email: "noreply@scifigure-atlas.invalid", date: new Date(at * 1000).toISOString() };
    const base = (await gh(env, "GET", `git/commits/${head}`)).tree.sha, tree = await gh(env, "POST", "git/trees", { base_tree: base, tree: files.map(f => ({ path: f.path, mode: "100644", type: "blob", ...(f.content !== undefined ? { content: f.content } : { sha: f.sha }) })) });
    const c = await gh(env, "POST", "git/commits", { message, tree: tree.sha, parents: [head], author: by, committer: by });
    try { await gh(env, "PATCH", "git/refs/heads/main", { sha: c.sha }); return { sha: c.sha, at }; } catch (e) { if (n >= 4 || ![409, 422].includes(e.gh)) throw e; }
  }
}
const rec = id => `data/items/${id}.json`, img = (m, d) => `images/${d}/${m.id}.${m.ext || "webp"}`, json = m => JSON.stringify(m, null, 1);
const okid = id => need(/^[A-Za-z0-9-]{1,40}$/.test(id), 404, "nofigure");
const load = (env, id, head) => gh(env, "GET", `contents/${rec(id)}?ref=${head}`, undefined, true).catch(e => { throw e.gh === 404 ? new Stop(404, "nofigure") : e; });
const codes = (v, T) => { const a = [...new Set(Array.isArray(v) ? v : [])]; need(a.every(x => Object.hasOwn(T, x)), 400, "form"); return a.slice(0, 8); };

async function upload(env, req) { // body: the image as base64 text
  const u = await who(env, req, 1); await limit(env, `b:${u.id}`, 400, DAY); need(+(req.headers.get("Content-Length") || 0) < 6e6, 413, "big"); const b = await req.text(); need(b.length < 6e6, 413, "big"); need(b.length > 200 && /^[A-Za-z0-9+/]+={0,2}$/.test(b), 400, "image");
  const h = atob(b.slice(0, 24)), ext = h.startsWith("RIFF") && h.slice(8, 12) === "WEBP" ? "webp" : h.startsWith("\xff\xd8\xff") ? "jpg" : ""; need(ext, 400, "image");
  const r = await gh(env, "POST", "git/blobs", `{"encoding":"base64","content":"${b}"}`); await q(env, "INSERT OR REPLACE INTO blobs(sha, user_id, ext, at) VALUES(?, ?, ?, ?)", r.sha, u.id, ext, now()).run(); return { sha: r.sha };
}
async function add(env, req, b) {
  const u = await who(env, req, 1), L = Array.isArray(b.items) ? b.items : []; need(L.length >= 1 && L.length <= 12, 400, "form"); need(b.credit === true, 400, "credit"); let p;
  if (b.own) { const who = line(b.author, 200); need(who, 400, "author"); need(L.every(x => line(x.title, 200)), 400, "title"); p = { authors: who, venue: "Own work", year: +today().slice(0, 4), url: `https://github.com/${env.REPO}`, licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" }; }
  else {
    const { ok, found, ...d } = await paper(env, b.link); need(ok !== "no", 400, "licence", found);
    if (ok === "unknown") { need(boss(u) && b.checked === true, 400, "unknown"); d.licence = "CC BY 4.0"; d.licence_url = "https://creativecommons.org/licenses/by/4.0/"; d.checked_by = u.name; }
    if (d.venue === "arXiv" && line(b.venue, 80)) d.venue = line(b.venue, 80); p = d; need(p.venue, 400, "form");
  }
  const mine = new Map(); for (const s of new Set(L.flatMap(x => [x.full, x.thumb]))) { const r = await q(env, "SELECT ext FROM blobs WHERE sha = ? AND user_id = ?", String(s), u.id).first(); need(r, 400, "image"); mine.set(s, r.ext); }
  const stamp = Date.now().toString(36).toUpperCase(), int = v => { v = Math.round(+v); need(v >= 100 && v <= 4000, 400, "image"); return v; };
  const items = L.map((x, i) => {
    const ext = mine.get(x.full), types = codes(x.types, TAX.types), title = line(x.title, 200); need(types.length, 400, "type"); need(mine.get(x.thumb) === ext, 400, "image");
    const m = { id: `W${stamp}${rand(2).toUpperCase()}${L.length > 1 ? "-" + (i + 1) : ""}`, title: title || p.paper, types, topics: codes(x.topics, TAX.topics), ...p, paper: p.paper || title, fig: b.own ? "Figure" : line(x.fig, 40) ? "Fig. " + line(x.fig, 40).replace(/^fig(ure|\.)?\s*/i, "") : "Figure",
      colors: (Array.isArray(x.colors) ? x.colors : []).filter(c => /^#[0-9A-F]{6}$/.test(c)).slice(0, 8), hues: (Array.isArray(x.hues) ? x.hues : []).filter(h => ["red", "orange", "yellow", "green", "teal", "blue", "purple", "grey"].includes(h)).slice(0, 3), best: 1, caption: text(x.caption, 2400), note: text(x.note, 600), by: u.name, added: today(), w: int(x.w), h: int(x.h) };
    if (ext !== "webp") m.ext = ext; return m;
  });
  const files = m => { const x = L[items.indexOf(m)]; return [{ path: img(m, "full"), sha: x.full }, { path: img(m, "thumb"), sha: x.thumb }]; };
  const c = await commit(env, u, items.length > 1 ? `Add ${items.length} figures from ${p.venue}` : `Add ${items[0].id}: ${items[0].title.slice(0, 80)}`, () => items.flatMap(m => [{ path: rec(m.id), content: json(m) }, ...files(m)]));
  await env.DB.batch(items.map(m => note(env, u, "add", m.title, { figure: m.id, after: m, files: files(m), ...c }))); return { items, ...c };
}
async function edit(env, req, b, id) {
  const u = await who(env, req, 1); okid(id); let was, m;
  const c = await commit(env, u, `Edit ${id}`, async head => {
    was = await load(env, id, head); m = { ...was };
    if ("title" in b) need(m.title = line(b.title, 200), 400, "title"); if ("types" in b) need((m.types = codes(b.types, TAX.types)).length, 400, "type"); if ("topics" in b) m.topics = codes(b.topics, TAX.topics);
    if ("fig" in b) need(m.fig = line(b.fig, 40), 400, "form"); if ("note" in b) m.note = text(b.note, 600); if ("caption" in b) m.caption = text(b.caption, 2400); need(json(m) !== json(was), 400, "nochange");
    return [{ path: rec(id), content: json(m) }];
  });
  await note(env, u, "edit", m.title, { figure: id, before: was, after: m, ...c }).run(); return { items: [m], ...c };
}
async function remove(env, req, b, id, u) {
  u ||= await who(env, req, 1); okid(id); let was, files;
  const c = await commit(env, u, `Remove ${id}`, async head => {
    was = await load(env, id, head); files = await Promise.all(["full", "thumb"].map(async d => ({ path: img(was, d), sha: (await gh(env, "GET", `contents/${img(was, d)}?ref=${head}`)).sha }))); // kept so the removal can be undone
    return [{ path: rec(id), sha: null }, ...files.map(f => ({ path: f.path, sha: null }))];
  });
  await note(env, u, "remove", was.title, { figure: id, before: was, files, ...c }).run(); return { gone: [id], ...c };
}
async function history(env, req, url) {
  const u = await who(env, req, 1), before = +url.searchParams.get("before") || 1e15, all = boss(u);
  const { results } = await q(env, `SELECT id, at, user_id, name, act, figure, what, before, after, undone, id = (SELECT MAX(id) FROM log x WHERE x.figure = log.figure) last FROM log WHERE id < ? ${all ? "" : "AND figure IS NOT NULL"} ORDER BY id DESC LIMIT 60`, before).all();
  return { log: results.map(({ before: a, after: z, user_id, last, ...r }) => { a = a && JSON.parse(a); z = z && JSON.parse(z); return { ...r, changed: r.act === "edit" ? Object.keys(z).filter(k => JSON.stringify(a[k]) !== JSON.stringify(z[k])) : [], can: !!(r.figure && last && !r.undone && (all || user_id === u.id)) }; }) };
}
async function undo(env, req, b, id) {
  const u = await who(env, req, 1), r = await q(env, "SELECT * FROM log WHERE id = ?", +id).first(); need(r?.figure, 404, "gone"); need(boss(u) || r.user_id === u.id, 403, "admin"); need(!r.undone, 409, "again");
  need((await q(env, "SELECT MAX(id) n FROM log WHERE figure = ?", r.figure).first()).n === r.id, 409, "later"); const was = r.before && JSON.parse(r.before), done = q(env, "UPDATE log SET undone = 1 WHERE id = ?", r.id); let res;
  if (!was) res = await remove(env, req, b, r.figure, u);
  else { const files = r.after ? [] : JSON.parse(r.files), c = await commit(env, u, `Restore ${r.figure}`, () => [{ path: rec(r.figure), content: json(was) }, ...files]); await note(env, u, r.after ? "edit" : "restore", was.title, { figure: r.figure, before: r.after ? JSON.parse(r.after) : null, after: was, files, ...c }).run(); res = { items: [was], ...c }; }
  await done.run(); return res;
}
async function recent(env, url) { // changes that the published site may not contain yet; anyone may read it
  const since = Math.max(+url.searchParams.get("since") || 0, now() - 7 * DAY), { results } = await q(env, "SELECT figure, after, sha, MAX(id) FROM log WHERE at >= ? AND figure IS NOT NULL GROUP BY figure LIMIT 500", since).all();
  return { items: results.filter(r => r.after).map(r => ({ ...JSON.parse(r.after), sha: r.sha })), gone: results.filter(r => !r.after).map(r => r.figure) };
}

/* ---------- requests ---------- */
async function route(env, req, url) {
  const [, a, id, c] = url.pathname.split("/"), k = `${req.method} ${a}${id ? "/:id" : ""}${c ? "/" + c : ""}`;
  if (k === "POST blob") return upload(env, req);
  let b = {}; if (req.method === "POST") { need(+(req.headers.get("Content-Length") || 0) < 200000, 413, "big"); try { b = JSON.parse(await req.text() || "{}"); } catch { throw new Stop(400, "form"); } need(b && typeof b === "object", 400, "form"); }
  switch (k) {
    case "GET ": return { service: "SciFigure Atlas accounts" };
    case "GET recent": return recent(env, url);
    case "POST register": return register(env, req, b);
    case "POST login": return login(env, req, b);
    case "POST reset": return reset(env, req, b);
    case "POST logout": await q(env, "DELETE FROM sessions WHERE hash = ?", await sha((req.headers.get("Authorization") || "").slice(7))).run(); return {};
    case "GET me": { const u = await who(env, req); return { me: pub(u), favs: await favs(env, u), waiting: boss(u) ? (await q(env, "SELECT COUNT(*) n FROM users WHERE asks = 1").first()).n : 0 }; }
    case "POST favs": return favour(env, req, b);
    case "POST ask": return ask(env, req, b);
    case "POST leave": return leave(env, req, b);
    case "POST password": return password(env, req, b);
    case "GET users": return people(env, req);
    case "POST users/:id": return manage(env, req, b, id);
    case "POST open": { const u = await who(env, req, 2); await env.DB.batch([q(env, "INSERT OR REPLACE INTO settings(k, v) VALUES('open', ?)", b.open ? "1" : "0"), note(env, u, b.open ? "open" : "close", "")]); return people(env, req); }
    case "GET lookup": { const u = await who(env, req, 1); await limit(env, `k:${u.id}`, 300, DAY); return paper(env, url.searchParams.get("link")); }
    case "POST figures": return add(env, req, b);
    case "POST figures/:id": return edit(env, req, b, id);
    case "POST figures/:id/remove": return remove(env, req, b, id);
    case "GET log": return history(env, req, url);
    case "POST log/:id/undo": return undo(env, req, b, id);
  }
  throw new Stop(404, "nothing");
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url), from = req.headers.get("Origin"), ok = (env.ORIGINS || "").split(" ").includes(from), h = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", Vary: "Origin" };
    if (ok) Object.assign(h, { "Access-Control-Allow-Origin": from, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Max-Age": "7200" });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    try { need(!from || ok, 403, "origin"); return new Response(JSON.stringify(await route(env, req, url)), { headers: h }); }
    catch (e) { if (!(e instanceof Stop)) console.log("error", e?.stack || e); return new Response(JSON.stringify(e instanceof Stop ? { error: e.code, detail: e.detail } : { error: "server" }), { status: e instanceof Stop ? e.status : 500, headers: h }); }
  }
};
