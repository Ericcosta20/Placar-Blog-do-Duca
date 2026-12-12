/**
 * FOTOS DO JOGADOR E FUNDO DO GOL (Placar App 2.0) — guardadas em Base64 no Firebase Realtime Database.
 * ---------------------------------------------------------------------------------------------
 *   placar/photos/<time>__<jogador>  = { d: "data:image/...;base64,...", v: versão }
 *   placar/goalbg                    = { d: "data:image/...;base64,...", v: versão }   (imagem de fundo do cartão de gol)
 * O cadastro do time (teamsJson) guarda só { cutout, zoom, x, y, v } — leve. A imagem em si só é baixada por quem precisa
 * (o painel ao abrir a foto, e a arte de eventos no momento do gol), e fica em cache no aparelho (memória + localStorage).
 * Sem Firebase Storage (exige plano pago) e sem servidor.
 */
(function () {
  const base = () => window.PLACAR_PATH || "placar";
  /* dentro da prévia do painel reaproveita a conexão do painel (uma só ligação com o Firebase) */
  const getDb = () => { try { if (window.parent !== window && window.parent.PLACAR_DB) return window.parent.PLACAR_DB; } catch (_) { /* outra origem */ } return window.PLACAR_DB; };
  const dbRef = (p) => getDb().ref(base() + "/" + p);
  const LS = "placar_ph_" + (window.PLACAR_PATH || "placar") + "_";
  const MAX_BYTES = 420 * 1024;           // teto por imagem (em bytes do arquivo, antes do Base64)
  const BOX_W = 720, BOX_H = 900;         // a imagem é reduzida para caber nessa caixa (quadro do gol é 4:5)
  const mem = new Map(), inflight = new Map();

  const key = (teamId, playerId) => (String(teamId) + "__" + String(playerId)).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 150);
  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(LS + k)); } catch (_) { return null; } };
  const lsSet = (k, val) => {
    try { localStorage.setItem(LS + k, JSON.stringify(val)); }
    catch (_) {
      try { Object.keys(localStorage).filter((x) => x.indexOf("placar_ph_") === 0).forEach((x) => localStorage.removeItem(x)); localStorage.setItem(LS + k, JSON.stringify(val)); } catch (__) { /* sem espaço: segue só com a memória */ }
    }
  };
  const lsDel = (k) => { try { localStorage.removeItem(LS + k); } catch (_) { /* ok */ } };

  /** Busca a imagem (memória → aparelho → Firebase). Devolve o data URL ou null. */
  function fetchNode(node, v) {
    const hit = mem.get(node);
    if (hit && (!v || hit.v === v)) return Promise.resolve(hit.d);
    const ls = lsGet(node);
    if (ls && ls.d && (!v || ls.v === v)) { mem.set(node, ls); return Promise.resolve(ls.d); }
    if (inflight.has(node)) return inflight.get(node);
    const pr = new Promise((resolve) => {
      if (!getDb()) return resolve(null);
      dbRef(node).once("value", (s) => {
        const val = s.val();
        if (val && typeof val.d === "string") { const rec = { d: val.d, v: val.v || 0 }; mem.set(node, rec); lsSet(node, rec); resolve(rec.d); } else resolve(null);
      }, () => resolve(null));
    }).finally(() => inflight.delete(node));
    inflight.set(node, pr);
    return pr;
  }
  function putNode(node, dataUrl, v) {
    const rec = { d: dataUrl, v: v || Date.now() };
    mem.set(node, rec); lsSet(node, rec);
    return dbRef(node).set(rec).then(() => rec.v);
  }
  function delNode(node) { mem.delete(node); lsDel(node); return getDb() ? dbRef(node).remove() : Promise.resolve(); }

  const loadImage = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Não consegui abrir essa imagem (use PNG, JPG ou WebP).")); i.src = url; });
  const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("Não consegui ler a imagem.")); r.readAsDataURL(b); });

  /**
   * Reduz a imagem (arquivo ou Blob) para caber em 720 × 900 px e em ~420 KB, mantendo transparência quando existir.
   * Devolve { dataUrl, cutout, from: [w,h], to: [w,h], bytes }.
   */
  async function prepare(fileOrBlob, opts) {
    opts = opts || {};
    const url = URL.createObjectURL(fileOrBlob);
    try {
      const img = await loadImage(url);
      const W = img.naturalWidth, H = img.naturalHeight;
      let k = Math.min(1, (opts.maxW || BOX_W) / W, (opts.maxH || BOX_H) / H);
      let cutout = false, blob = null, w = 0, h = 0;
      for (let round = 0; round < 7; round++) {
        w = Math.max(1, Math.round(W * k)); h = Math.max(1, Math.round(H * k));
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, w, h);
        if (round === 0) {   // transparência: amostra os pixels e vê se há uma parte relevante vazada
          const d = g.getImageData(0, 0, w, h).data; let clear = 0, tot = 0;
          for (let i = 3; i < d.length; i += 4 * 7) { tot++; if (d[i] < 200) clear++; }
          cutout = tot > 0 && clear / tot > 0.04;
        }
        const toBlob = (type, q) => new Promise((r) => c.toBlob(r, type, q));
        if (opts.forceOpaque || !cutout) {
          if (cutout) { g.globalCompositeOperation = "destination-over"; g.fillStyle = "#101521"; g.fillRect(0, 0, w, h); }
          blob = await toBlob("image/jpeg", 0.86);
        } else {
          blob = await toBlob("image/webp", 0.86);                 // WebP guarda transparência com muito menos peso
          if (!blob || blob.type !== "image/webp") blob = await toBlob("image/png");   // aparelho sem WebP: PNG
        }
        if (blob && blob.size <= MAX_BYTES) break;
        k *= 0.84;
      }
      if (!blob) throw new Error("Não consegui preparar essa imagem.");
      if (blob.size > MAX_BYTES * 1.6) throw new Error("A imagem ficou pesada demais mesmo reduzida. Tente uma foto mais simples.");
      return { dataUrl: await blobToDataUrl(blob), cutout, from: [W, H], to: [w, h], bytes: blob.size };
    } finally { URL.revokeObjectURL(url); }
  }
  /** Igual a prepare(), para uma imagem que já é um data URL (importação de backups antigos). */
  async function prepareDataUrl(dataUrl, opts) { const blob = await (await fetch(dataUrl)).blob(); return prepare(blob, opts); }

  window.PlacarPhotos = {
    key,
    get: (teamId, playerId, v) => fetchNode("photos/" + key(teamId, playerId), v),
    put: (teamId, playerId, dataUrl, v) => putNode("photos/" + key(teamId, playerId), dataUrl, v),
    remove: (teamId, playerId) => delNode("photos/" + key(teamId, playerId)),
    removeTeam: (team) => Promise.all(((team && team.players) || []).filter((p) => p.photo).map((p) => delNode("photos/" + key(team.id, p.id)))),
    getBg: (v) => fetchNode("goalbg", v),
    putBg: (dataUrl, v) => putNode("goalbg", dataUrl, v),
    removeBg: () => delNode("goalbg"),
    prepare, prepareDataUrl,
  };
})();
