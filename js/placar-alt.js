/**
 * PÁGINA DA ARTE — PLACAR, NOVOS MODELOS (v7.0)
 * ---------------------------------------------------------------
 * Roda na mesma página do placar (/arte/placar), junto do placar.js, e reaproveita a MESMA conexão (`socket`).
 * Quando o modelo escolhido é "classico", esconde a própria arte (#altRoot) e deixa o placar de sempre intacto.
 * Quando é "fino" (Placar 1), "tv" (Placar 2) ou "lateral" (Placar 3), esconde o placar clássico (#sbRoot) e desenha o modelo novo.
 *
 * Regras (as mesmas do resto do projeto):
 *  - nada anima ao abrir/recarregar a página; entrada/saída só ao ligar/desligar o módulo Placar;
 *  - o relógio tica no servidor (clock:tick) — aqui só se escreve o texto;
 *  - os modelos novos NÃO têm a animação de crescer no gol: só um destaque verde simples no número (e no nome) de quem marcou.
 */
(() => {
  const root = document.getElementById("altRoot");
  const classic = document.getElementById("sbRoot");
  const PERIOD = { "1t": "1º TEMPO", "2t": "2º TEMPO", p1: "1ª PRORR.", p2: "2ª PRORR." };
  const STATUS = { intervalo: "INTERVALO", fim: "FIM DE JOGO" };
  const pad2 = (n) => String(n).padStart(2, "0");
  const fmt = (s) => `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const findTeam = (id) => (window.__altTeams || []).find((t) => t.id === id) || null;

  let state = null, teams = [], tick = null;
  let shown = null;        // null = primeira carga (sem animação)
  let lastKey = "";        // estrutura desenhada (evita refazer o HTML a cada segundo)
  let prevScore = null, hlTimers = {}, hideTimer = null, animTimer = null;

  const short = (t, fb) => (!t ? fb : t.shortName && t.shortName.trim() ? t.shortName.trim().slice(0, 4).toUpperCase() : (t.name || fb).trim().slice(0, 3).toUpperCase());
  const full = (t, fb) => (t ? t.name.toUpperCase() : fb);

  function onColorOf(hex) {
    const c = (hex || "#000").replace("#", ""); const f = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(parseInt(f.slice(0, 2), 16) || 0) + 0.7152 * lin(parseInt(f.slice(2, 4), 16) || 0) + 0.0722 * lin(parseInt(f.slice(4, 6), 16) || 0);
    return L > 0.3 ? "#0b0f14" : "#ffffff";
  }

  function cardsHtml(match, side, p) {
    if (!p.showCards) return "";
    const evs = (match.events || []).filter((e) => e.side === side && e.showOnAir !== false);
    const y = evs.filter((e) => e.type === "yellow").length, r = evs.filter((e) => e.type === "red").length;
    if (!y && !r) return "";
    return `<span class="alt-cards">${'<i class="alt-card y"></i>'.repeat(Math.min(y, 4))}${'<i class="alt-card r"></i>'.repeat(Math.min(r, 3))}</span>`;
  }

  function fitNames() {
    root.querySelectorAll(".alt-name").forEach((el) => {
      if (!el.dataset.fit) return;
      let size = parseFloat(el.dataset.fit);
      el.style.fontSize = size + "px";
      while (el.scrollWidth > el.clientWidth + 1 && size > 9) { size -= 0.5; el.style.fontSize = size + "px"; }
    });
  }

  function build() {
    const { match, modules, meta } = state;
    const p = state.customization.placar;
    const layout = p.layout;
    const home = findTeam(match.home.teamId), away = findTeam(match.away.teamId);
    const expanded = !!p.altExpanded;
    const showNames = modules.nomesTimes !== false;
    const crestOn = p.altShowCrest !== false;
    const compText = (p.competitionTextOverride && p.competitionTextOverride.trim()) || (meta && meta.competition) || "";
    const compOn = !!(modules.campeonato && p.altShowCompetition !== false && compText);
    const crest = (t) => (crestOn && t && t.crestDataUrl ? `<img class="alt-crest" src="${esc(t.crestDataUrl)}" alt="">` : "");
    const clockHtml = modules.relogio ? `<span class="alt-clock" data-r="clock">${fmt(match.clock.seconds)}</span><span class="alt-added" data-r="added" hidden></span>` : "";
    const periodHtml = modules.relogio ? `<span class="alt-period" data-r="period" hidden></span>` : "";
    const penHtml = `<span class="alt-pen" data-r="pen" hidden></span>`;
    let html = "";

    if (layout === "fino") {
      const n = (t, fb, side) => (showNames ? `<span class="alt-name" data-fit="${expanded ? 17 : 15}">${esc(expanded ? full(t, fb) : short(t, fb.slice(0, 3)))}</span>` : "");
      html = `${expanded && compOn ? `<div class="alt-comp">${esc(compText)}</div>` : ""}
        <div class="alt-bar">
          <div class="alt-team home" data-side="home">${n(home, "MANDANTE")}<span data-r="cards-home"></span></div>
          <span class="alt-num" data-r="num-home" data-side="home">0</span>
          ${modules.relogio ? `<div class="alt-mid">${clockHtml}</div>` : ""}
          <span class="alt-num" data-r="num-away" data-side="away">0</span>
          <div class="alt-team away" data-side="away"><span data-r="cards-away"></span>${n(away, "VISITANTE")}</div>
        </div>
        <div class="alt-sub">${periodHtml}${penHtml}</div>`;
    } else if (layout === "tv") {
      const side = (t, fb, s) => `<div class="alt-team ${s}" data-side="${s}"><i class="alt-stripe" style="background:var(--alt-${s})"></i>${crest(t)}${showNames ? `<span class="alt-name" data-fit="22">${esc(short(t, fb.slice(0, 3)))}</span>` : ""}<span data-r="cards-${s}"></span></div>`;
      html = `${compOn ? `<div class="alt-comp">${esc(compText)}</div>` : ""}
        <div class="alt-bar">
          ${side(home, "MAN", "home")}
          <span class="alt-num" data-r="num-home" data-side="home">0</span>
          <span class="alt-num" data-r="num-away" data-side="away">0</span>
          ${side(away, "VIS", "away")}
          ${modules.relogio ? `<div class="alt-side">${clockHtml}${periodHtml}${penHtml}</div>` : `<div class="alt-side">${penHtml}</div>`}
        </div>`;
    } else {
      const row = (t, fb, s) => `<div class="alt-row ${s}" data-side="${s}"><i class="alt-stripe"></i>${crest(t)}${showNames ? `<span class="alt-name" data-fit="18">${esc(full(t, fb))}</span>` : `<span class="alt-name"></span>`}<span data-r="cards-${s}"></span><span class="alt-num" data-r="num-${s}" data-side="${s}">0</span></div>`;
      html = `${compOn ? `<div class="alt-comp">${esc(compText)}</div>` : ""}
        <div class="alt-stack">
          ${row(home, "MANDANTE", "home")}${row(away, "VISITANTE", "away")}
          ${modules.relogio ? `<div class="alt-foot"><span>${clockHtml}</span><span>${periodHtml}${penHtml}</span></div>` : ""}
        </div>`;
    }
    const key = JSON.stringify([layout, expanded, showNames, crestOn, compOn, compText, modules.relogio, home && home.id, away && away.id,
      home && home.crestDataUrl && home.crestDataUrl.length, away && away.crestDataUrl && away.crestDataUrl.length, home && home.name, away && away.name, home && home.shortName, away && away.shortName]);
    if (key !== lastKey) {
      lastKey = key;
      root.innerHTML = `<div class="alt-box alt-${layout}${expanded ? " expanded" : ""}${compOn ? "" : " no-comp"}">${html}</div>`;
      const box = root.firstChild;
      box.classList.toggle("alt-hl", !!p.altGoalFx);
      fitNames();
    }
  }

  const q = (k) => root.querySelector(`[data-r="${k}"]`);
  function paint() {
    const { match, modules } = state;
    const p = state.customization.placar;
    const box = root.firstChild; if (!box) return;
    box.classList.toggle("alt-hl", !!p.altGoalFx);
    ["home", "away"].forEach((s) => {
      const n = q("num-" + s); if (n) n.textContent = match.score[s];
      const c = q("cards-" + s); if (c) { const h = cardsHtml(match, s, p); if (c._h !== h) { c.innerHTML = h; c._h = h; } }
    });
    const sh = match.shootout;
    const pen = q("pen");
    if (pen) {
      const show = !!(p.showShootoutResult && sh && sh.visible && sh.kicks && sh.kicks.length);
      if (show) { const g = { home: 0, away: 0 }; sh.kicks.forEach((k) => { if (k.scored) g[k.side]++; }); pen.textContent = `PÊN ${g.home}–${g.away}`; }
      pen.hidden = !show;
    }
    paintClock(tick ? tick.seconds : match.clock.seconds, tick ? tick.addedTime : match.clock.addedTime, tick ? tick.period : match.clock.period);
  }
  function paintClock(seconds, added, period) {
    if (!state) return;
    const st = STATUS[state.match.statusLabel];
    const clock = q("clock"), ad = q("added"), per = q("period");
    if (clock) clock.textContent = st || fmt(seconds);
    if (ad) { const t = !st && added !== null && added !== undefined ? `+${added}` : ""; ad.textContent = t; ad.hidden = !t; }
    if (per) { const t = state.match.statusLabel === "fim" ? "" : PERIOD[period] || ""; per.textContent = t; per.hidden = !t; }
  }

  function applyVars() {
    const p = state.customization.placar;
    const h = p.position === "top-left" ? "left" : p.position === "top-right" ? "right" : "center";
    root.classList.remove("h-left", "h-center", "h-right", "v-top", "v-bottom");
    root.classList.add("h-" + h, p.altVPos === "bottom" ? "v-bottom" : "v-top");
    root.style.setProperty("--alt-scale", String((Number(p.altScale) || 100) / 100));
    root.style.setProperty("--alt-goal-ms", (Number(p.altGoalMs) || 3000) + "ms");
    const home = findTeam(state.match.home.teamId), away = findTeam(state.match.away.teamId);
    root.style.setProperty("--alt-home", p.useTeamColors && home && home.primaryColor ? home.primaryColor : p.accentColor);
    root.style.setProperty("--alt-away", p.useTeamColors && away && away.primaryColor ? away.primaryColor : p.accentColor);
    // v7.1 — cor do destaque do gol: a escolhida; se ficar parecida com a cor da caixa do número (ex.: time verde), troca por dourado ou branco
    const rgb = (h) => { const c = String(h || "#000").replace("#", ""); const f = c.length === 3 ? c.split("").map((x) => x + x).join("") : c; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0); };
    const near = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 110; };
    const pick = (box) => { for (const c of [p.altGoalColor || "#22c55e", "#fbbf24", "#ffffff"]) if (!near(c, box)) return c; return "#ffffff"; };
    const boxColor = p.accentColor || "#0057ff";
    const hl = pick(boxColor);
    root.style.setProperty("--alt-hl", hl);
    root.style.setProperty("--alt-hl-on", onColorOf(hl));
    // as variáveis --placar-* (cores, fonte, arredondamento) são preenchidas pelo placar.js; aqui só garante o mínimo
    const c = (p.bgColor || "#0c0f14").replace("#", ""), f = c.length === 3 ? c.split("").map((x) => x + x).join("") : c;
    root.style.setProperty("--alt-bg", `rgba(${parseInt(f.slice(0, 2), 16) || 0},${parseInt(f.slice(2, 4), 16) || 0},${parseInt(f.slice(4, 6), 16) || 0},${Math.max(0, Math.min(100, Number(p.bgOpacity ?? 100))) / 100})`);
  }

  function goalHighlight(side, force) {
    if (!state || (!state.customization.placar.altGoalFx && !force)) return;
    const n = root.querySelector(`.alt-num[data-side="${side}"]`);
    const wrap = root.querySelector(`.alt-team[data-side="${side}"], .alt-row[data-side="${side}"]`);
    [n, wrap].forEach((el) => { if (!el) return; el.classList.remove("goal-hl"); void el.offsetWidth; el.classList.add("goal-hl"); });
    clearTimeout(hlTimers[side]);
    hlTimers[side] = setTimeout(() => [n, wrap].forEach((el) => el && el.classList.remove("goal-hl")), (Number(state.customization.placar.altGoalMs) || 3000) + 100);
  }

  function runAnim(kind, p, done) {
    const st = p.altIntro || "fade";
    clearTimeout(animTimer);
    root.classList.remove("in-fade", "out-fade", "in-slide", "out-slide");
    if (st === "none") { if (done) done(); return; }
    void root.offsetWidth;
    root.classList.add(`${kind}-${st}`);
    animTimer = setTimeout(() => { root.classList.remove(`${kind}-${st}`); if (done) done(); }, kind === "in" ? 650 : 450);
  }

  function render() {
    if (!state) return;
    const p = state.customization.placar;
    const alt = ["fino", "tv", "lateral"].includes(p.layout);
    classic.style.display = alt ? "none" : "";
    if (!alt) { root.hidden = true; shown = null; lastKey = ""; prevScore = null; return; }
    applyVars();
    const want = !!state.modules.placar;
    build();
    paint();
    const key = `${state.match.score.home}-${state.match.score.away}`;
    if (prevScore !== null && key !== prevScore) {
      const [ph, pa] = prevScore.split("-").map(Number), { home, away } = state.match.score;
      if (home > ph) goalHighlight("home");
      if (away > pa) goalHighlight("away");
    }
    prevScore = key;

    if (shown === null) { shown = want; root.hidden = !want; if (want) fitNames(); return; } // primeira carga: sem animação
    if (want === shown) { if (want) { root.hidden = false; fitNames(); } return; }
    shown = want;
    clearTimeout(hideTimer);
    if (want) { root.hidden = false; fitNames(); runAnim("in", p); }
    else runAnim("out", p, () => { root.hidden = true; });
  }

  socket.on("state:sync", (s) => { state = s; render(); });
  socket.on("teams:sync", (t) => { teams = t; window.__altTeams = t; lastKey = ""; render(); });
  socket.on("clock:tick", (t) => { tick = t; if (state && !root.hidden) paintClock(t.seconds, t.addedTime, t.period); });
  socket.on("placar:testGoal", (side) => { if (state && !root.hidden) goalHighlight(side === "away" ? "away" : "home", true); });
  socket.on("art:replay", (target) => {
    if (target !== "placar" || !state || root.hidden || !shown) return;
    runAnim("in", state.customization.placar);
  });
  window.addEventListener("resize", () => { if (!root.hidden) fitNames(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!root.hidden) fitNames(); });
})();
