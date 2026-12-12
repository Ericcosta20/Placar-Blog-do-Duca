/**
 * PÁGINA DA ARTE — CAMPO TÁTICO (Browser Source do OBS) — v7.0
 * ---------------------------------------------------------------
 * Mostra UM time por vez (mandante ou visitante) na formação escolhida (4-4-2, losango no futsal etc.), com o nome do técnico em cima.
 * Os reservas podem aparecer ao lado (botão na aba Escalação). Só aparece quando "Mostrar no OBS" está ligado.
 * A animação de entrada/saída roda só ao ligar/desligar; se a página abrir com o cartão no ar, ele aparece direto.
 * Quando entra uma substituição, o reserva assume a vaga do titular no campo sozinho (o servidor troca).
 */
const socket = io({ query: { kind: "arte" } });
let lastState = null, lastTeams = [], shown = null, hideTimer = null, sig = "", benchOn = null;
const $ = (id) => document.getElementById(id);
const card = $("cpCard");
const DEMO = new URLSearchParams(location.search).get("demo") === "1";
const root = document.documentElement.style;

socket.on("state:sync", (s) => { lastState = s; render(); });
socket.on("teams:sync", (t) => { lastTeams = t; render(); });
const findTeam = (id) => lastTeams.find((t) => t.id === id) || null;
const esc = (v) => { const d = document.createElement("div"); d.textContent = v == null ? "" : String(v); return d.innerHTML; };
function parseHex(hex) { const c = (hex || "#000000").replace("#", ""), f = c.length === 3 ? c.split("").map((x) => x + x).join("") : c; return [parseInt(f.slice(0, 2), 16) || 0, parseInt(f.slice(2, 4), 16) || 0, parseInt(f.slice(4, 6), 16) || 0]; }
const rgba = (hex, pct) => { const [r, g, b] = parseHex(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(100, pct)) / 100})`; };
function onColor(hex) { const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; const [r, g, b] = parseHex(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.3 ? "#0b0f14" : "#ffffff"; }

/* linhas do campo (viewBox em metros) */
const LINES_CAMPO = `<svg class="cp-lines" viewBox="0 0 105 68" preserveAspectRatio="none" fill="none" stroke="rgba(255,255,255,.8)" stroke-width=".35">
  <rect x=".5" y=".5" width="104" height="67"/><path d="M52.5 .5V67.5"/><circle cx="52.5" cy="34" r="9.15"/><circle cx="52.5" cy="34" r=".6" fill="rgba(255,255,255,.8)"/>
  <rect x=".5" y="13.85" width="16.5" height="40.3"/><rect x=".5" y="24.85" width="5.5" height="18.3"/><circle cx="11" cy="34" r=".5" fill="rgba(255,255,255,.8)"/><path d="M17 27.7A9.15 9.15 0 0 1 17 40.3"/>
  <rect x="88" y="13.85" width="16.5" height="40.3"/><rect x="99" y="24.85" width="5.5" height="18.3"/><circle cx="94" cy="34" r=".5" fill="rgba(255,255,255,.8)"/><path d="M88 27.7A9.15 9.15 0 0 0 88 40.3"/></svg>`;
const LINES_QUADRA = `<svg class="cp-lines" viewBox="0 0 40 20" preserveAspectRatio="none" fill="none" stroke="rgba(255,255,255,.85)" stroke-width=".22">
  <rect x=".3" y=".3" width="39.4" height="19.4"/><path d="M20 .3V19.7"/><circle cx="20" cy="10" r="3"/><circle cx="20" cy="10" r=".3" fill="rgba(255,255,255,.85)"/>
  <path d="M.3 4A6 6 0 0 1 6.3 10A6 6 0 0 1 .3 16"/><path d="M39.7 4A6 6 0 0 0 33.7 10A6 6 0 0 0 39.7 16"/>
  <circle cx="6" cy="10" r=".3" fill="rgba(255,255,255,.85)"/><circle cx="34" cy="10" r=".3" fill="rgba(255,255,255,.85)"/><circle cx="10" cy="10" r=".3" fill="rgba(255,255,255,.85)"/><circle cx="30" cy="10" r=".3" fill="rgba(255,255,255,.85)"/></svg>`;

function build(state) {
  const c = state.customization.campo, m = state.match, fc = m.fieldCard || {};
  const side = fc.side === "away" ? "away" : "home";
  const ms = m[side], team = findTeam(ms.teamId);
  const fm = { id: "", slots: [], ...(ms.formation || {}) }; fm.slots = fm.slots || [];
  const f = Formations.byId(fm.id);
  const fut = f ? f.modality === "futsal" : false;
  const style = c.pitchStyle === "auto" || !c.pitchStyle ? (fut ? "quadra" : "campo") : c.pitchStyle;
  const players = (team && team.players) || [];
  const pl = (id) => players.find((p) => p.id === id) || null;
  const slots = f ? Formations.slotsOf(f.id) : [];
  const stats = ms.lineupStats || {};

  root.setProperty("--cp-font", c.fontFamily);
  root.setProperty("--cp-width", c.width + "px");
  root.setProperty("--cp-name", c.nameSize + "px");
  root.setProperty("--cp-circle", c.circleSize + "px");
  root.setProperty("--cp-radius", c.borderRadius + "px");
  root.setProperty("--cp-bg", rgba(c.bgColor, c.bgOpacity));
  root.setProperty("--cp-accent", c.accentColor);
  root.setProperty("--cp-on-accent", onColor(c.accentColor));
  root.setProperty("--cp-text", c.textColor);
  root.setProperty("--cp-pitch", style === "quadra" ? (c.quadraColor || "#1d5fb0") : c.pitchColor);
  const kit = c.useTeamColors && team ? team.primaryColor : c.accentColor;
  root.setProperty("--cp-kit", kit);
  root.setProperty("--cp-kit-text", onColor(kit));
  document.body.classList.remove("pos-top-center", "pos-center", "pos-bottom-center");
  document.body.classList.add("pos-" + (c.position || "center"));

  const dots = slots.map((s) => {
    const p = pl(fm.slots[s.i]);
    if (!p) return "";
    const st = stats[p.id] || {};
    const cards = c.showCards ? `<span class="cp-cards">${st.yellowCards ? '<i class="y"></i>' : ""}${st.redCards ? '<i class="r"></i>' : ""}</span>` : "";
    const cap = ms.captainId === p.id ? `<span class="cp-cap">${esc((team && team.captainSymbol) || "C").replace(/[()]/g, "")}</span>` : "";
    return `<div class="cp-pl" style="left:${s.x}%;top:${s.y}%;--i:${s.i}"><div class="cp-dot">${c.showNumbers ? esc(p.number) : ""}${cards}${cap}</div><div class="cp-nm">${esc(p.name)}</div></div>`;
  }).join("");
  const filled = slots.some((s) => pl(fm.slots[s.i]));
  const msg = !team ? "Escolha o time" : !f ? "Escolha a formação" : !filled ? "Distribua os jogadores no campo" : "";

  const benchPl = (ms.benchIds || []).filter((id) => !(ms.starterIds || []).includes(id)).map(pl).filter(Boolean); // quem já entrou em campo sai da lista
  const bench = `<div class="cp-bench-in"><div class="cp-bench-title">${esc(c.benchTitle || "RESERVAS")}</div>${benchPl.map((p) => `<div class="cp-b"><b>${esc(p.number)}</b><span>${esc(p.name)}</span></div>`).join("") || '<div class="cp-b"><span>Sem reservas</span></div>'}</div>`;

  const html = `<div class="cp-main">
      <div class="cp-head">
        ${c.showCrest && team && team.crestDataUrl ? `<img class="cp-crest" src="${esc(team.crestDataUrl)}" alt="">` : ""}
        <div class="cp-titles"><span class="cp-team">${esc(team ? team.name : side === "home" ? "MANDANTE" : "VISITANTE")}</span>
          ${c.showCoach && team && team.coach ? `<span class="cp-coach"><i>TÉCNICO</i><b>${esc(team.coach)}</b></span>` : ""}</div>
        ${c.showFormation && f ? `<span class="cp-form">${esc(f.id)}</span>` : ""}
      </div>
      <div class="cp-pitch ${style}"><div class="grass"></div>${style === "quadra" ? LINES_QUADRA : style === "escuro" ? LINES_CAMPO.replace(/\.8\)/g, ".25)") : LINES_CAMPO}${dots}${msg ? `<div class="cp-empty">${esc(msg)}</div>` : ""}</div>
    </div>
    <div class="cp-bench" id="cpBench">${bench}</div>`;
  const key = html;
  if (key !== sig) { sig = key; card.innerHTML = html; benchOn = null; }
  const on = !!fc.bench && benchPl.length >= 0;
  const bn = $("cpBench");
  if (bn) bn.classList.toggle("on", on);
}

const IN_OK = ["classic", "fade", "slide", "slide-right", "rise", "drop", "zoom", "pop", "flip", "spin", "blur", "wipe", "wipe-down", "bounce", "none"];
const OUT_OK = ["classic", "fade", "slide", "slide-right", "rise", "drop", "zoom", "pop", "flip", "spin", "blur", "wipe", "wipe-down", "none"];
const OUT_MS = { classic: 450, fade: 450, slide: 500, "slide-right": 500, rise: 500, drop: 500, zoom: 450, pop: 500, flip: 600, spin: 600, blur: 600, wipe: 600, "wipe-down": 600, none: 0 };
const pick = (v, ok, def) => (ok.includes(v) ? v : def);
const clearAx = () => { card.className = card.className.replace(/\b(ax-(in|out)-\S+|show|leaving|no-inner|inner-soft)\b/g, "").replace(/\s+/g, " ").trim(); };
function playIn() {
  const c = lastState.customization.campo, st = pick(c.introStyle, IN_OK, "classic");
  clearTimeout(hideTimer); card.hidden = false; clearAx(); void card.offsetWidth;
  if (st === "none") card.classList.add("no-inner");
  else { card.classList.add("show", "ax-in-" + (st === "classic" ? "fade" : st)); if (st !== "classic") card.classList.add("inner-soft"); }
  hideTimer = setTimeout(() => card.classList.remove("show", "ax-in-" + (st === "classic" ? "fade" : st)), 2800);
}
function playOut(done) {
  const c = lastState.customization.campo, st = pick(c.outroStyle, OUT_OK, "classic");
  clearTimeout(hideTimer); clearAx();
  if (st === "none") { card.hidden = true; if (done) done(); return; }
  void card.offsetWidth;
  card.classList.add("leaving", "ax-out-" + (st === "classic" ? "fade" : st));
  hideTimer = setTimeout(() => { card.hidden = true; clearAx(); if (done) done(); }, (OUT_MS[st] || 450) + 30);
}
function render() {
  if (!lastState) return;
  const want = DEMO || !!(lastState.match.fieldCard && lastState.match.fieldCard.visible);
  if (want || shown) build(lastState);
  if (shown === null) { shown = want; card.hidden = !want; requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove("no-anim"))); return; }
  if (want === shown) return;
  shown = want;
  if (want) playIn(); else playOut();
}
socket.on("art:replay", (target) => {
  if (target !== "campo" || !shown || !lastState) return;
  playOut(() => setTimeout(() => { if (shown) playIn(); }, 250));
});
