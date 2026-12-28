// Stand-ins for D1 and the GitHub API, so the service can be tested without touching anything real.
import { DatabaseSync } from "node:sqlite"; import { createHash } from "node:crypto"; import { readFileSync, existsSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path";
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const h = b => createHash("sha1").update(b).digest("hex");
export function d1() {
  const db = new DatabaseSync(":memory:"); db.exec(readFileSync(path.join(ROOT, "worker/schema.sql"), "utf8"));
  const st = (sql, v = []) => ({ bind: (...a) => { if (a.some(x => x === undefined || typeof x === "boolean")) throw new Error("D1_TYPE_ERROR " + sql); return st(sql, a); },
    first: async () => db.prepare(sql).get(...v) ?? null, all: async () => ({ results: db.prepare(sql).all(...v) }), run: async () => (db.prepare(sql).run(...v), {}), go: () => db.prepare(sql).run(...v) });
  return { prepare: s => st(s), batch: async L => { db.exec("BEGIN"); try { L.forEach(x => x.go()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } }, raw: db };
}
export function github(files) { // files: path -> Buffer, or true to read it from the working copy
  const G = { blobs: new Map(), trees: new Map(), commits: new Map(), head: "", race: 0, down: 0, calls: [], files: () => G.trees.get(G.commits.get(G.head).tree) };
  const put = b => { const s = h(b); G.blobs.set(s, b); return s; }, keep = m => { const s = h(JSON.stringify([...m].sort())); G.trees.set(s, m); return s; };
  const first = new Map(); for (const [p, b] of files) first.set(p, b === true ? "disk:" + p : put(b)); const c = (tree, parents, more = {}) => { const s = h(JSON.stringify([tree, parents, more, G.commits.size])); G.commits.set(s, { tree, parents, ...more }); return s; };
  G.head = c(keep(first), []); G.read = s => s?.startsWith("disk:") ? readFileSync(path.join(ROOT, s.slice(5))) : G.blobs.get(s); G.push = (p, b) => { const m = new Map(G.files()); b === null ? m.delete(p) : m.set(p, put(b)); G.head = c(keep(m), [G.head]); };
  G.api = (method, p, body, headers) => {
    G.calls.push(method + " " + p); const J = (o, status = 200) => new Response(JSON.stringify(o), { status }); if (G.down) return J({ message: "Bad credentials" }, G.down); if (!/^Bearer test-key$/.test(headers.Authorization)) return J({}, 401); const [u, qs] = p.split("?"); let m;
    if (method === "GET" && u === "git/ref/heads/main") return J({ object: { sha: G.head } });
    if (method === "GET" && (m = u.match(/^git\/commits\/(\w+)$/))) return J({ tree: { sha: G.commits.get(m[1]).tree } });
    if (method === "GET" && (m = u.match(/^contents\/(.+)$/))) { const at = G.trees.get(G.commits.get(new URLSearchParams(qs).get("ref")).tree), s = at.get(m[1]); if (!s) return J({ message: "Not Found" }, 404); return headers.Accept.includes("raw") ? new Response(G.read(s)) : J({ sha: s }); }
    const b = JSON.parse(body);
    if (u === "git/blobs") return J({ sha: put(Buffer.from(b.content, b.encoding)) }, 201);
    if (u === "git/trees") { const t = new Map(G.trees.get(b.base_tree)); for (const e of b.tree) { if (e.sha === null) { if (!t.has(e.path)) return J({ message: "GitRPC::BadObjectState" }, 422); t.delete(e.path); } else { const s = e.sha || put(Buffer.from(e.content)); if (!s.startsWith("disk:") && !G.blobs.has(s)) return J({}, 422); t.set(e.path, s); } } return J({ sha: keep(t) }, 201); }
    if (u === "git/commits") return J({ sha: c(b.tree, b.parents, { message: b.message, author: b.author }) }, 201);
    if (method === "PATCH" && u === "git/refs/heads/main") { if (G.race-- > 0) G.push("data/other.txt", Buffer.from("x" + G.race)); if (G.commits.get(b.sha).parents[0] !== G.head) return J({ message: "Update is not a fast forward" }, 422); G.head = b.sha; return J({}); }
    return J({ message: "no such call" }, 404);
  };
  return G;
}
export function env(files) { const G = github(files); return { DB: d1(), G, REPO: "test/atlas", GH_TOKEN: "test-key", ORIGINS: "https://codinggod-xsg.github.io http://localhost:8791" }; }
const real = globalThis.fetch; export const LOOK = new Map(); // known papers for the offline tests
export function patch(E, online = false) { globalThis.fetch = async (u, o = {}) => { u = String(u); const base = `https://api.github.com/repos/${E.REPO}/`; if (u.startsWith(base)) return E.G.api(o.method || "GET", u.slice(base.length), o.body, o.headers); for (const [k, v] of LOOK) if (u.includes(k)) return typeof v === "function" ? v(u) : typeof v === "string" ? new Response(v) : Response.json(v); if (online || /^http:\/\/(localhost|127)/.test(u)) return real(u, o); throw new Error("offline: " + u); }; }
export const repoFiles = ids => new Map(ids.flatMap(i => [`data/items/${i}.json`, `images/full/${i}.webp`, `images/thumb/${i}.webp`]).filter(p => existsSync(path.join(ROOT, p))).map(p => [p, true]));
