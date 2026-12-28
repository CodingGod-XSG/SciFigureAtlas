// Selecting, favourites and downloads. Works without an account; favourites follow the account after signing in.
const S = {
  en: { pick: "Select", fav: "Favourite", faved: "In favourites", mine: "My favourites", sel: n => `${n} selected`, down: "Download", all: "Select all", none: "Clear", orig: "WebP (original)", got: "Downloaded. Please cite the paper when you use it.", busy: (a, b) => `Preparing ${a} of ${b}`, fail: "Could not download that image. Check your connection and try again.", many: "Up to 100 figures at a time.", empty: "Nothing here yet. Choose the star on a figure to keep it.", readme: "Figures from SciFigure Atlas. Copyright stays with the authors. When you reuse a figure, cite the paper, keep the licence, and say if you changed anything." },
  zh: { pick: "选择", fav: "收藏", faved: "已收藏", mine: "我的收藏", sel: n => `已选 ${n} 张`, down: "下载", all: "全选", none: "取消选择", orig: "WebP（原格式）", got: "已下载。使用时请引用原论文。", busy: (a, b) => `正在准备 ${a} / ${b}`, fail: "图片没下载成功，检查网络后再试一次。", many: "一次最多 100 张。", empty: "还没有收藏。点图片上的星标就能收藏。", readme: "图片来自 SciFigure Atlas，版权归原作者所有。再次使用时请引用论文、写明许可；改动过的要说明。" } };
const STAR = '<svg viewBox="0 0 20 20"><path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z"/></svg>', TICK = '<svg viewBox="0 0 20 20"><path d="m5 10.5 3.5 3.5L15 6.5"/></svg>';
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zip(files) { // [name, Uint8Array] pairs, stored without compression because images are compressed already
  const d = new Date(), t = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, y = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(), parts = [], dir = []; let at = 0;
  const head = (sig, n, c, size, extra) => { const h = new DataView(new ArrayBuffer(extra ? 46 : 30)); let p = 0; const w2 = v => { h.setUint16(p, v, true); p += 2; }, w4 = v => { h.setUint32(p, v, true); p += 4; }; w4(sig); if (extra) w2(20); w2(20); w2(0x800); w2(0); w2(t); w2(y); w4(c); w4(size); w4(size); w2(n); w2(0); if (extra) { w2(0); w2(0); w2(0); w4(0); w4(at); } return new Uint8Array(h.buffer); };
  for (const [name, b] of files) { const n = new TextEncoder().encode(name), c = crc(b); dir.push(head(0x02014b50, n.length, c, b.length, true), n); parts.push(head(0x04034b50, n.length, c, b.length), n, b); at += 30 + n.length + b.length; }
  const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true); return new Blob([...parts, ...dir, e], { type: "application/zip" });
}
export function picker(X) {
  const { el, $, toast } = X, L = () => S[X.lang], sel = new Set(), favs = new Set(); let last = -1, busy = false, sync = () => {};
  try { JSON.parse(localStorage.favs || "[]").forEach(i => favs.add(i)); } catch {}
  const icon = (cls, html, label, on, onclick) => { const b = el("button", { className: cls, innerHTML: html, title: label, ariaLabel: label, onclick }); b.setAttribute("aria-pressed", on); return b; };
  const paint = () => { document.querySelectorAll(".cell").forEach(c => { const id = c.dataset.id, s = sel.has(id), f = favs.has(id); c.classList.toggle("on", s); c.querySelector(".tick").setAttribute("aria-pressed", s); c.querySelector(".star").setAttribute("aria-pressed", f); }); bar(); };
  function star(ids, on) { ids = ids.filter(i => favs.has(i) !== on); if (!ids.length) return; ids.forEach(i => on ? favs.add(i) : favs.delete(i)); save(); sync(on ? { add: ids } : { del: ids }); X.F.mine.length ? X.run() : (X.side(), paint()); }
  const save = () => localStorage.favs = JSON.stringify([...favs]);
  function pick(i, e) { const id = X.cur[i].id, on = !sel.has(id); if (e?.shiftKey && last >= 0) for (let k = Math.min(i, last); k <= Math.max(i, last); k++) sel.add(X.cur[k].id); else on ? sel.add(id) : sel.delete(id); last = i; paint(); }
  const file = (m, ext) => `${m.venue} ${m.year} ${m.fig} ${m.id}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() + "." + ext;
  async function bytes(m, f) {
    const r = await fetch(X.src(m, "full")); if (!r.ok) throw new Error(r.status); const b = await r.blob(), was = m.ext || "webp"; if (f === was || f === "webp") return [b, was];
    const im = await createImageBitmap(b), c = el("canvas", { width: im.width, height: im.height }), g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); im.close(); return [await new Promise((y, n) => c.toBlob(x => x ? y(x) : n(new Error("canvas")), f === "jpg" ? "image/jpeg" : "image/png", .93)), f];
  }
  const give = (b, name) => { const a = el("a", { href: URL.createObjectURL(b), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  async function download(list) {
    if (busy || !list.length) return; if (list.length > 100) return toast(L().many); busy = true; const f = localStorage.fmt || "png";
    try {
      if (list.length === 1) { const [b, x] = await bytes(list[0], f); give(b, file(list[0], x)); }
      else { const out = [], cites = [L().readme, ""]; let n = 0; for (const m of list) { toast(L().busy(++n, list.length), true); const [b, x] = await bytes(m, f), name = file(m, x); out.push([name, new Uint8Array(await b.arrayBuffer())]); cites.push(name, X.cite(m), ""); } out.push(["citations.txt", new TextEncoder().encode("\ufeff" + cites.join("\r\n"))]); give(zip(out), `SciFigureAtlas ${new Date().toLocaleDateString("sv")} (${list.length}).zip`); }
      toast(L().got);
    } catch (e) { console.warn(e); toast(L().fail); } finally { busy = false; }
  }
  const control = list => { const s = el("select", { ariaLabel: L().down, onchange: e => { localStorage.fmt = e.target.value; document.querySelectorAll(".dl select").forEach(x => x.value = e.target.value); } }, ...[["png", "PNG"], ["jpg", "JPG"], ["webp", L().orig]].map(([v, t]) => el("option", { value: v, textContent: t }))); s.value = localStorage.fmt || "png"; return el("span", { className: "dl" }, el("button", { textContent: L().down, onclick: () => download(list()) }), s); };
  const byId = () => { const M = new Map(X.A.map(m => [m.id, m])); return [...sel].map(i => M.get(i)).filter(Boolean); };
  function bar() {
    let b = $("#picked"); if (!sel.size) return b?.remove(); b ||= document.body.appendChild(el("div", { id: "picked", role: "region", ariaLabel: L().pick })); const n = byId().length;
    b.replaceChildren(el("strong", { textContent: L().sel(n) }), control(byId), el("button", { textContent: L().fav, onclick: () => { star([...sel], true); toast(L().faved); } }), X.cur.length <= 100 && X.cur.some(m => !sel.has(m.id)) ? el("button", { textContent: L().all, onclick: () => { X.cur.forEach(m => sel.add(m.id)); paint(); } }) : "", el("button", { textContent: L().none, onclick: clear }));
  }
  const clear = () => { sel.clear(); last = -1; paint(); };
  addEventListener("keydown", e => { if (e.key === "Escape" && sel.size && !document.querySelector("dialog[open]")) clear(); });
  return {
    has: id => favs.has(id), size: () => X.A.reduce((n, m) => n + favs.has(m.id), 0), label: () => L().mine, empty: () => L().empty, control, bar, forget: ids => { ids.forEach(i => sel.delete(i)); bar(); }, reset: () => { last = -1; },
    tile(box, m, k) { box.dataset.id = m.id; box.classList.toggle("on", sel.has(m.id)); box.append(icon("tick", TICK, L().pick, sel.has(m.id), e => pick(X.cur.indexOf(m), e)), icon("star", STAR, L().fav, favs.has(m.id), () => star([m.id], !favs.has(m.id)))); },
    click(e, k) { if (!(e.ctrlKey || e.metaKey || e.shiftKey || sel.size)) return false; pick(k, e); return true; },
    act(m) { const b = el("button", { onclick: () => { star([m.id], !favs.has(m.id)); b.textContent = favs.has(m.id) ? L().faved : L().fav; b.setAttribute("aria-pressed", favs.has(m.id)); }, textContent: favs.has(m.id) ? L().faved : L().fav }); b.setAttribute("aria-pressed", favs.has(m.id)); return b; },
    link(f) { sync = f; }, list: () => [...favs], put(ids) { favs.clear(); ids.forEach(i => favs.add(i)); save(); X.F.mine.length ? X.run() : (X.side(), paint()); }
  };
}
