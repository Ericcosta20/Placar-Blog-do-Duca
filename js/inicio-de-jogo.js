/**
 * PÁGINA DA ARTE — INÍCIO DE JOGO (Browser Source do OBS) — v7.0
 * ---------------------------------------------------------------
 * Times, estádio, data, horário e informações extras. Opcional: só aparece quando
 * "Mostrar no OBS" está ligado na aba Partida. A animação de entrada/saída roda
 * só quando o botão é ligado/desligado — se a página abrir com o cartão já no ar,
 * ele aparece direto, sem animação.
 */
const socket = io({ query: { kind: "arte" } });

let lastState = null;
let lastTeams = [];
let shown = null; // null = primeira carga (sem animação)
let hideTimer = null;

const $ = (id) => document.getElementById(id);
const card = $("fimCard");
// ?demo=1 (prévia da aba Arte): mostra o cartão mesmo sem estar "no ar", sem animação
const DEMO = new URLSearchParams(location.search).get("demo") === "1";

socket.on("state:sync", (s) => { lastState = s; render(); });
socket.on("teams:sync", (t) => { lastTeams = t; render(); });

const findTeam = (id) => lastTeams.find((t) => t.id === id) || null;
const esc = (str) => { const d = document.createElement("div"); d.textContent = str == null ? "" : String(str); return d.innerHTML; };

function parseHex(hex) {
  const clean = (hex || "#000000").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  return [parseInt(full.substring(0, 2), 16) || 0, parseInt(full.substring(2, 4), 16) || 0, parseInt(full.substring(4, 6), 16) || 0];
}
const rgba = (hex, pct) => { const [r, g, b] = parseHex(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(100, pct)) / 100})`; };
function onColor(hex) {
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const [r, g, b] = parseHex(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.3 ? "#0b0f14" : "#ffffff";
}

const ICONS = {
  pin: '<svg viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.6" fill="currentColor"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7v5.5l3.5 2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 11v6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.4" fill="currentColor"/></svg>',
};

function fill(state) {
  const c = state.customization.inicioDeJogo;
  const root = document.documentElement.style;
  root.setProperty("--fj-font", c.fontFamily);
  root.setProperty("--fj-width", c.width + "px");
  root.setProperty("--fj-name-size", c.nameSize + "px");
  root.setProperty("--ini-info-size", c.infoSize + "px");
  root.setProperty("--fj-radius", c.borderRadius + "px");
  root.setProperty("--fj-bg-rgba", rgba(c.bgColor, c.bgOpacity));
  root.setProperty("--fj-accent", c.accentColor);
  root.setProperty("--fj-on-accent", onColor(c.accentColor));
  root.setProperty("--fj-text", c.textColor);
  document.body.classList.remove("pos-top-center", "pos-center", "pos-bottom-center");
  document.body.classList.add("pos-" + (c.position || "center"));

  const m = state.match, meta = state.meta || {}, st = state.stadium || {};
  const home = findTeam(m.home.teamId), away = findTeam(m.away.teamId);
  root.setProperty("--fj-home", c.useTeamColors && home ? home.primaryColor : c.accentColor);
  root.setProperty("--fj-away", c.useTeamColors && away ? away.primaryColor : c.accentColor);

  $("fimTitle").textContent = (c.title || "HOJE TEM JOGO").trim() || "HOJE TEM JOGO";
  const comp = [meta.competition, meta.round].filter(Boolean).join(" — ");
  $("fimComp").textContent = c.showCompetition ? comp : "";
  $("fimNameHome").textContent = home ? home.name.toUpperCase() : "MANDANTE";
  $("fimNameAway").textContent = away ? away.name.toUpperCase() : "VISITANTE";
  [["fimCrestHome", home], ["fimCrestAway", away]].forEach(([id, t]) => {
    const img = $(id);
    if (c.showCrest && t && t.crestDataUrl) { if (img.getAttribute("src") !== t.crestDataUrl) img.src = t.crestDataUrl; img.style.display = "block"; }
    else img.style.display = "none";
  });

  const items = [];
  if (c.showStadium && st.name) items.push(["pin", [st.name, st.location].filter(Boolean).join(" — ")]);
  if (c.showDate && meta.matchDate) items.push(["cal", meta.matchDate]);
  if (c.showKickoff && meta.kickoff) items.push(["clock", meta.kickoff]);
  if (c.showInfo) [meta.startInfo1, meta.startInfo2, meta.startInfo3].forEach((t) => { if (t && String(t).trim()) items.push(["info", String(t).trim()]); });
  $("iniInfo").innerHTML = items.map(([ic, txt], i) => `<div class="ini-item" style="--i:${i}">${ICONS[ic]}<span>${esc(txt)}</span></div>`).join("");
  $("iniInfo").classList.toggle("empty", !items.length);
}

/** Estilos de entrada/saída (v6.1): classes ax-in-* / ax-out-* de /css/anim-styles.css */
const IN_OK = ["classic", "fade", "slide", "slide-right", "rise", "drop", "zoom", "pop", "flip", "spin", "blur", "wipe", "wipe-down", "bounce", "none"];
const OUT_OK = ["classic", "fade", "slide", "slide-right", "rise", "drop", "zoom", "pop", "flip", "spin", "blur", "wipe", "wipe-down", "none"];
const OUT_MS = { classic: 450, fade: 450, slide: 500, "slide-right": 500, rise: 500, drop: 500, zoom: 450, pop: 500, flip: 600, spin: 600, blur: 600, wipe: 600, "wipe-down": 600, none: 0 };
const pick = (v, ok, def) => (ok.includes(v) ? v : def);
const clearAx = () => { card.className = card.className.replace(/\b(ax-(in|out)-\S+|show|leaving|no-inner|inner-soft)\b/g, "").replace(/\s+/g, " ").trim(); };

function playIn() {
  const c = (lastState && lastState.customization.inicioDeJogo) || {};
  const st = pick(c.introStyle, IN_OK, "classic");
  clearTimeout(hideTimer);
  card.hidden = false;
  clearAx();
  void card.offsetWidth;
  if (st === "none") card.classList.add("no-inner");
  else {
    card.classList.add("show", "ax-in-" + st);
    // "classic" mantém a animação própria de cada parte (título, placar, escudos, autores); os outros estilos
    // movem o cartão inteiro e só deixam os autores dos gols entrarem um a um.
    if (st !== "classic") card.classList.add("inner-soft");
  }
  hideTimer = setTimeout(() => card.classList.remove("show", "ax-in-" + st), 2800);
}
function playOut(done) {
  const c = (lastState && lastState.customization.inicioDeJogo) || {};
  const st = pick(c.outroStyle, OUT_OK, "classic");
  clearTimeout(hideTimer);
  clearAx();
  if (st === "none") { card.hidden = true; if (done) done(); return; }
  void card.offsetWidth;
  card.classList.add("leaving", "ax-out-" + st);
  hideTimer = setTimeout(() => { card.hidden = true; clearAx(); if (done) done(); }, (OUT_MS[st] || 450) + 30);
}

function render() {
  if (!lastState) return;
  const want = DEMO || !!(lastState.match.startCard && lastState.match.startCard.visible);
  if (want || shown) fill(lastState);

  if (shown === null) { shown = want; card.hidden = !want; return; } // primeira carga: sem animação
  if (want === shown) return;
  shown = want;
  if (want) playIn(); else playOut();
}

// botão "Repetir animação" da aba Arte: sai (estilo de saída) e entra de novo (estilo de entrada)
socket.on("art:replay", (target) => {
  if (target !== "inicioDeJogo" || !shown || !lastState) return;
  playOut(() => setTimeout(() => { if (shown) playIn(); }, 250));
});
