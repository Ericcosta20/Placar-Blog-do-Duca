/**
 * RESUMO DA PARTIDA (v6.0) — monta um relatório com times, placar, arbitragem, escalações iniciais,
 * gols em ordem, cartões e substituições (com o momento do intervalo) e exporta em TXT.
 * ---------------------------------------------------------------
 * - buildSummary() lê só o estado (nada é gravado) e devolve um modelo simples;
 *   o painel mostra a prévia a partir dele, e o TXT sai do MESMO modelo.
 * - A escalação INICIAL é reconstruída desfazendo as substituições (a escalação do estado já tem os reservas que entraram).
 * - Substituição lançada durante o intervalo (evento com atInterval) aparece sob um bloco "Intervalo".
 */
const teamsStore = require("./teamsStore");
const stadiumStore = require("./stadium");
const fs = require("fs");

const PERIOD_LABEL = { "1t": "1º tempo", "2t": "2º tempo", p1: "Prorrogação — 1º tempo", p2: "Prorrogação — 2º tempo" };
const OFFICIAL_ROLES = [["main", "Árbitro"], ["ass1", "Assistente 1"], ["ass2", "Assistente 2"], ["fourth", "4º árbitro"], ["var", "VAR"], ["avar1", "AVAR 1"], ["avar2", "AVAR 2"]];

/** Opções vindas da URL (?lineups=0&bench=0 ...) — tudo ligado por padrão. */
function parseOpts(q = {}) {
  const on = (k) => q[k] !== "0" && q[k] !== "false";
  return {
    title: String(q.title || "").slice(0, 80),
    lineups: on("lineups"), bench: on("bench"), goals: on("goals"), cards: on("cards"),
    subs: on("subs"), officials: on("officials"), crests: on("crests"), stadium: on("stadium"),
  };
}

function safeTeam(id) {
  try { return id ? teamsStore.getTeam(id) : null; } catch (_) { return null; }
}
const fmtMinute = (ev) => `${ev.displayMinute != null ? ev.displayMinute : ev.minute}'`;
const scoringSide = (ev) => (ev.goalType === "own" ? (ev.side === "home" ? "away" : "home") : ev.side);

function buildSummary(state, teamsList, opts = parseOpts()) {
  const m = state.match, meta = state.meta || {};
  const teams = { home: safeTeam(m.home.teamId), away: safeTeam(m.away.teamId) };
  const nameOf = (side) => (teams[side] && teams[side].name) || (side === "home" ? "Mandante" : "Visitante");
  const player = (side, id, fallbackName) => {
    const t = teams[side];
    const p = t && t.players ? t.players.find((x) => x.id === id) : null;
    return { number: p ? p.number : null, name: p ? p.name : fallbackName || "—" };
  };
  const events = (m.events || []);

  // ----- escalação inicial: desfaz as substituições, da última para a primeira -----
  const lineup = {};
  for (const side of ["home", "away"]) {
    const ms = m[side];
    const starters = [...(ms.starterIds || [])];
    const subs = events.filter((e) => e.type === "sub" && e.side === side && e.secondaryPlayerId);
    for (let i = subs.length - 1; i >= 0; i--) {
      const idx = starters.indexOf(subs[i].secondaryPlayerId);
      if (idx !== -1) starters[idx] = subs[i].playerId;
    }
    const stats = ms.lineupStats || {};
    const cap = ms.captainId;
    const mk = (id) => {
      const p = player(side, id);
      const st = stats[id] || {};
      return { ...p, goals: st.goals || 0, yellow: st.yellowCards || 0, red: st.redCards || 0, out: !!st.substituted, entered: !!st.enteredGame };
    };
    // quem entrou durante o jogo e não estava no banco cadastrado também aparece nos reservas
    const benchIds = [...(ms.benchIds || [])];
    subs.forEach((e) => { if (!benchIds.includes(e.secondaryPlayerId)) benchIds.push(e.secondaryPlayerId); });
    lineup[side] = {
      team: nameOf(side),
      starters: starters.map((id) => ({ ...mk(id), captain: id === cap || (!cap && false) })),
      bench: benchIds.map(mk),
    };
    // o capitão pode ter saído: mantém a marca por id original
    if (cap) lineup[side].starters.forEach((p, i) => { p.captain = starters[i] === cap; });
  }

  // ----- gols em ordem, com o placar a cada gol -----
  const running = { home: 0, away: 0 };
  const goals = [];
  events.filter((e) => e.type === "goal").forEach((ev) => {
    const credited = scoringSide(ev);
    if (!ev.annulled) running[credited] += 1;
    const p = player(ev.side, ev.playerId, ev.playerName);
    goals.push({
      minute: fmtMinute(ev), side: credited, team: nameOf(credited), player: p.name, number: p.number,
      kind: ev.goalType || "normal", score: ev.annulled ? "" : `${running.home} × ${running.away}`,
      annulled: !!ev.annulled, note: ev.annulNote || "", period: PERIOD_LABEL[ev.period] || "",
    });
  });

  // ----- cartões -----
  const cards = events.filter((e) => e.type === "yellow" || e.type === "red").map((ev) => {
    const p = player(ev.side, ev.playerId, ev.playerName);
    return { minute: fmtMinute(ev), side: ev.side, team: nameOf(ev.side), player: p.name, number: p.number, type: ev.type };
  });

  // ----- substituições, com blocos por período e o INTERVALO separado -----
  const subs = [];
  let lastKey = null;
  events.filter((e) => e.type === "sub").forEach((ev) => {
    const key = ev.atInterval ? "int" : ev.period;
    if (key !== lastKey) { subs.push({ break: key === "int" ? "Intervalo" : PERIOD_LABEL[ev.period] || "Jogo" }); lastKey = key; }
    const out = player(ev.side, ev.playerId, ev.playerName), inn = player(ev.side, ev.secondaryPlayerId, ev.secondaryPlayerName);
    subs.push({ minute: ev.atInterval ? "INT" : fmtMinute(ev), side: ev.side, team: nameOf(ev.side), out, in: inn, interval: !!ev.atInterval });
  });
  const subCount = { home: events.filter((e) => e.type === "sub" && e.side === "home").length, away: events.filter((e) => e.type === "sub" && e.side === "away").length };

  // ----- pênaltis -----
  const so = m.shootout || {};
  const kicks = so.kicks || [];
  const pens = kicks.length ? { home: kicks.filter((k) => k.side === "home" && k.scored).length, away: kicks.filter((k) => k.side === "away" && k.scored).length } : null;

  const of = state.officials || {};
  const officials = OFFICIAL_ROLES.map(([k, role]) => ({ role, name: (of[k] && of[k].name) || "", from: (of[k] && of[k].from) || "" })).filter((o) => o.name);

  // ----- estádio (v6.1): só o que foi preenchido; a 1ª foto é a capa -----
  const sd = state.stadium || {};
  const SD_ROWS = [["location", "Onde fica"], ["owner", "De quem é"], ["capacity", "Capacidade"], ["inauguration", "Inauguração"], ["record", "Recorde de público"], ["surface", "Gramado"], ["dimensions", "Medidas (m)"], ["attendance", "Público do jogo"]];
  const sdItems = SD_ROWS.filter(([k]) => sd[k]).map(([k, label]) => ({ label, value: sd[k] }));
  const cover = (sd.photos || [])[0];
  const stadium = (sd.name || sdItems.length || cover) ? {
    label: sd.label || "Estádio", name: sd.name || "", nickname: sd.nickname || "", items: sdItems,
    photoUrl: cover ? "/stadium/photos/" + encodeURIComponent(cover.file) : "",
  } : null;

  const round = meta.round ? `${meta.round}ª rodada` : "";
  const title = opts.title || [meta.competition || meta.gameName, round].filter(Boolean).join(" · ") || "Resumo da partida";
  const clock = m.clock || {};
  const mins = Math.floor((clock.seconds || 0) / 60);
  return {
    title,
    date: meta.matchDate || "",
    generatedAt: new Date().toISOString(),
    clockText: `${PERIOD_LABEL[clock.period] || ""}${mins ? ` · ${mins}'` : ""}`.replace(/^ · /, ""),
    home: { name: nameOf("home"), short: (teams.home && teams.home.shortName) || "", crest: teams.home ? teams.home.crestDataUrl || "" : "" },
    away: { name: nameOf("away"), short: (teams.away && teams.away.shortName) || "", crest: teams.away ? teams.away.crestDataUrl || "" : "" },
    score: { home: m.score.home, away: m.score.away },
    pens,
    officials, stadium, lineup, goals, cards, subs, subCount,
    opts,
  };
}

/* ======================= TXT ======================= */
const W = 66;
const line = (ch) => ch.repeat(W);
const center = (s) => { s = String(s); const pad = Math.max(0, Math.floor((W - s.length) / 2)); return " ".repeat(pad) + s; };
const pad = (s, n) => { s = String(s); return s.length >= n ? s.slice(0, n) : s + " ".repeat(n - s.length); };
const clip = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const num = (n) => (n === null || n === undefined || n === 0 ? "  " : String(n).padStart(2, " "));
const KIND = { penalty: " (pênalti)", own: " (gol contra)", normal: "" };

function fmtDate(iso) {
  const d = new Date(iso);
  const p2 = (n) => String(n).padStart(2, "0");
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function toText(sm) {
  const o = sm.opts, L = [];
  L.push(line("═"), center(sm.title.toUpperCase()), line("═"), "");
  L.push(center(`${sm.home.name.toUpperCase()}  ${sm.score.home} x ${sm.score.away}  ${sm.away.name.toUpperCase()}`));
  if (sm.pens) L.push(center(`(pênaltis: ${sm.pens.home} x ${sm.pens.away})`));
  L.push("");
  const info = [sm.date && `Data: ${sm.date}`, sm.clockText && `Tempo: ${sm.clockText}`].filter(Boolean).join("   ·   ");
  if (info) L.push(center(info));
  L.push(line("─"));

  if (o.officials && sm.officials.length) {
    L.push("ARBITRAGEM", "");
    sm.officials.forEach((x) => L.push(`  ${pad(x.role, 14)} ${x.name}${x.from ? ` (${x.from})` : ""}`));
    L.push("", line("─"));
  }
  if (o.stadium && sm.stadium) {
    L.push(String(sm.stadium.label || "Estádio").toUpperCase(), "");
    if (sm.stadium.name) L.push(`  ${sm.stadium.name}${sm.stadium.nickname ? "  (" + sm.stadium.nickname + ")" : ""}`);
    sm.stadium.items.forEach((x) => L.push(`  ${pad(x.label, 20)} ${x.value}`));
    L.push("", line("─"));
  }
  if (o.lineups) {
    L.push("ESCALAÇÕES INICIAIS", "");
    const h = sm.lineup.home, a = sm.lineup.away, col = 31;
    L.push(`  ${pad(h.team.toUpperCase(), col)}${a.team.toUpperCase()}`);
    const n = Math.max(h.starters.length, a.starters.length);
    const cell = (p) => (p ? `${num(p.number)}  ${p.name}${p.captain ? " (C)" : ""}` : "");
    for (let i = 0; i < n; i++) L.push(`  ${pad(cell(h.starters[i]), col)}${cell(a.starters[i])}`);
    if (!n) L.push("  (escalação não definida)");
    if (o.bench) {
      L.push("", "  Reservas", "");
      const nb = Math.max(h.bench.length, a.bench.length);
      const bcell = (p) => (p ? `${num(p.number)}  ${p.name}${p.entered ? " *" : ""}` : "");
      for (let i = 0; i < nb; i++) L.push(`  ${pad(bcell(h.bench[i]), col)}${bcell(a.bench[i])}`);
      if (nb) L.push("", "  * entrou durante o jogo");
    }
    L.push("", line("─"));
  }
  if (o.goals) {
    L.push("GOLS", "");
    if (!sm.goals.length) L.push("  Sem gols.");
    sm.goals.forEach((g) => {
      const txt = `  ${pad(g.minute, 6)} ${pad(clip(g.team.toUpperCase(), 20), 20)} ${g.player}${KIND[g.kind] || ""}`;
      L.push(g.annulled ? `${txt}  [ANULADO${g.note ? ": " + g.note : ""}]` : `${txt}   >> ${g.score}`);
    });
    L.push("", line("─"));
  }
  if (o.cards) {
    L.push("CARTÕES", "");
    if (!sm.cards.length) L.push("  Sem cartões.");
    sm.cards.forEach((c) => L.push(`  ${pad(c.minute, 6)} ${pad(c.type === "red" ? "VERMELHO" : "AMARELO", 9)} ${pad(clip(c.team.toUpperCase(), 20), 20)} ${c.player}`));
    L.push("", line("─"));
  }
  if (o.subs) {
    L.push(`SUBSTITUIÇÕES  (${clip(sm.home.name, 18)}: ${sm.subCount.home}/5 · ${clip(sm.away.name, 18)}: ${sm.subCount.away}/5)`);
    if (!sm.subs.length) L.push("", "  Sem substituições.");
    sm.subs.forEach((s) => {
      if (s.break) L.push("", `  ── ${s.break.toUpperCase()} ──`);
      else L.push(`  ${pad(s.minute, 6)} ${pad(clip(s.team.toUpperCase(), 20), 20)} sai ${s.out.number ?? ""} ${s.out.name}  ->  entra ${s.in.number ?? ""} ${s.in.name}`);
    });
    L.push("", line("─"));
  }
  L.push(center(`Resumo gerado em ${fmtDate(sm.generatedAt)} — painel Transmissão OBS`));
  return "﻿" + L.join("\r\n") + "\r\n";
}

function fileBase(sm) {
  const slug = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const d = new Date(sm.generatedAt);
  const p2 = (n) => String(n).padStart(2, "0");
  return `resumo-${slug(sm.home.name) || "mandante"}-x-${slug(sm.away.name) || "visitante"}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`;
}

module.exports = { buildSummary, toText, parseOpts, fileBase };
