/** CAMPO TÁTICO (v7.0) — painel: formação, arrastar/tocar jogadores para as vagas e mostrar no OBS (/arte/campo). */
(() => {
  const { $, escapeHtml, socket } = App;
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const F = window.Formations;
  let side = "home";
  let sel = null; // { from: "tray" | número da vaga, id } — jogador escolhido por toque

  const ms = () => App.state.match[side];
  const team = () => App.findTeam(ms().teamId);
  const fm = () => { const f = ms().formation || {}; return { id: f.id || "", slots: (f.slots || []).slice() }; };
  const player = (id) => { const t = team(); return t ? (t.players || []).find((p) => p.id === id) || null : null; };
  const send = (id, slots) => socket.emit("match:setFormation", { side, id, slots });

  function optionsHtml() {
    const grp = (m, t) => `<optgroup label="${t}">${F.LIST.filter((f) => f.modality === m).map((f) => `<option value="${f.id}">${escapeHtml(f.label)}</option>`).join("")}</optgroup>`;
    return `<option value="">Sem formação</option>${grp("campo", "Campo — 11 jogadores")}${grp("futsal", "Futsal — 5 jogadores")}`;
  }
  const chip = (p, cls = "") => `<div class="fc-chip ${cls}" draggable="true" data-id="${p.id}"><b>${escapeHtml(p.number)}</b><span>${escapeHtml(p.name)}</span></div>`;

  function render() {
    if (!App.state) return;
    $$("#fcSide button").forEach((b) => b.classList.toggle("active", b.dataset.side === side));
    const s = ms(), t = team(), cur = fm(), f = F.byId(cur.id);
    const selEl = $("#fcFormation");
    if (!selEl._built) { selEl.innerHTML = optionsHtml(); selEl._built = true; }
    if (document.activeElement !== selEl) selEl.value = cur.id;
    const starters = (s.starterIds || []).map(player).filter(Boolean);
    const placed = new Set(cur.slots.filter(Boolean));
    const free = starters.filter((p) => !placed.has(p.id));

    // vagas
    const pitch = $("#fcPitch");
    pitch.className = "fc-pitch " + (f && f.modality === "futsal" ? "quadra" : "campo");
    if (!t) pitch.innerHTML = `<div class="fc-msg">Escolha o time ${side === "home" ? "mandante" : "visitante"} acima.</div>`;
    else if (!f) pitch.innerHTML = `<div class="fc-msg">Escolha a formação para ver as vagas.</div>`;
    else {
      pitch.innerHTML = `<i class="fc-mid"></i>` + F.slotsOf(f.id).map((sl) => {
        const p = player(cur.slots[sl.i]);
        const isSel = sel && sel.from === sl.i;
        return `<div class="fc-slot ${p ? "full" : ""} ${isSel ? "sel" : ""}" data-slot="${sl.i}" style="left:${sl.x}%;top:${sl.y}%">${p ? chip(p, isSel ? "sel" : "") : `<span class="fc-role">${sl.role}</span>`}</div>`;
      }).join("");
    }
    // bandeja: titulares sem vaga
    $("#fcTray").innerHTML = `<div class="fc-tray-title">Titulares sem vaga <small>${free.length}</small></div>` +
      (starters.length ? (free.length ? free.map((p) => chip(p, sel && sel.from === "tray" && sel.id === p.id ? "sel" : "")).join("") : `<p class="muted small">Todos os titulares estão no campo.</p>`) : `<p class="muted small">Marque os titulares acima para poder distribuir.</p>`) +
      `<p class="muted small fc-hint">Solte um jogador aqui para tirá-lo da vaga.</p>`;
    $("#fcBadge").textContent = f ? `${f.id} · ${placed.size}/${f.size}` : "sem formação";
    $("#fcBadge").className = "badge " + (f && placed.size === f.size ? "badge-ok" : "");
    $("#fcAuto").disabled = !f || !starters.length;
    $("#fcClear").disabled = !f || !placed.size;

    // OBS
    const fc = App.state.match.fieldCard || {};
    const live = !!fc.visible, same = (fc.side || "home") === side;
    const btn = $("#fcShowBtn");
    btn.querySelector("span").textContent = live ? (same ? "Tirar campo do ar" : `Trocar para o ${side === "home" ? "mandante" : "visitante"}`) : `Mostrar ${side === "home" ? "mandante" : "visitante"} no OBS`;
    btn.classList.toggle("btn-danger", live && same);
    btn.classList.toggle("btn-primary", !(live && same));
    btn.disabled = !f;
    $("#fcLive").hidden = !live;
    if (document.activeElement !== $("#fcBench")) $("#fcBench").checked = !!fc.bench;
  }

  /* ---- mover jogadores ---- */
  function place(id, from, to) {          // from: "tray" | nº da vaga ; to: nº da vaga | "tray"
    const cur = fm(); if (!F.byId(cur.id)) return;
    const slots = cur.slots;
    while (slots.length < F.byId(cur.id).size) slots.push(null);
    if (to === "tray") { if (typeof from === "number") slots[from] = null; }
    else {
      const prev = slots[to];
      if (typeof from === "number") slots[from] = prev || null;      // vaga ocupada: troca de lugar
      slots[to] = id;
    }
    sel = null;
    send(cur.id, slots);
  }

  const pitch = $("#fcPitch"), tray = $("#fcTray");
  document.addEventListener("dragstart", (e) => {
    const c = e.target.closest && e.target.closest(".fc-chip"); if (!c || !c.closest("#fieldCard7")) return;
    const slot = c.closest(".fc-slot");
    e.dataTransfer.setData("text/plain", JSON.stringify({ id: c.dataset.id, from: slot ? Number(slot.dataset.slot) : "tray" }));
    e.dataTransfer.effectAllowed = "move";
  });
  const readDrag = (e) => { try { return JSON.parse(e.dataTransfer.getData("text/plain")); } catch (_) { return null; } };
  [pitch, tray].forEach((z) => z.addEventListener("dragover", (e) => { e.preventDefault(); const s = e.target.closest(".fc-slot"); $$(".fc-slot.over", pitch).forEach((x) => x.classList.remove("over")); if (s) s.classList.add("over"); }));
  pitch.addEventListener("dragleave", () => $$(".fc-slot.over", pitch).forEach((x) => x.classList.remove("over")));
  pitch.addEventListener("drop", (e) => { e.preventDefault(); const d = readDrag(e), s = e.target.closest(".fc-slot"); if (d && s) place(d.id, d.from, Number(s.dataset.slot)); });
  tray.addEventListener("drop", (e) => { e.preventDefault(); const d = readDrag(e); if (d) place(d.id, d.from, "tray"); });

  // toque: escolhe o jogador e depois a vaga
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#fieldCard7")) return;
    const slot = e.target.closest(".fc-slot"), chipEl = e.target.closest(".fc-chip");
    if (slot) {
      const i = Number(slot.dataset.slot), cur = fm(), occ = cur.slots[i];
      if (sel) { if (sel.from === i) { sel = null; render(); } else place(sel.id, sel.from, i); }
      else if (occ) { sel = { from: i, id: occ }; render(); }
      return;
    }
    if (chipEl && chipEl.closest("#fcTray")) { const id = chipEl.dataset.id; sel = sel && sel.id === id ? null : { from: "tray", id }; render(); return; }
    if (e.target.closest("#fcTray") && sel && typeof sel.from === "number") place(sel.id, sel.from, "tray");
  });

  $("#fcSide").addEventListener("click", (e) => { const b = e.target.closest("[data-side]"); if (b) { side = b.dataset.side; sel = null; render(); } });
  $("#fcFormation").addEventListener("change", (e) => { const id = e.target.value; sel = null; send(id, fm().slots); });
  $("#fcAuto").addEventListener("click", () => { sel = null; send(fm().id, undefined); });
  $("#fcClear").addEventListener("click", () => { sel = null; send(fm().id, []); });
  $("#fcShowBtn").addEventListener("click", () => {
    const fc = App.state.match.fieldCard || {}, live = !!fc.visible, same = (fc.side || "home") === side;
    if (live && same) socket.emit("fieldcard:set", { visible: false });
    else socket.emit("fieldcard:set", { visible: true, side });
  });
  $("#fcBench").addEventListener("change", (e) => socket.emit("fieldcard:set", { bench: e.target.checked }));

  // encaixa na página Escalação: renderiza junto com ela (sem trocar o registro original)
  const base = App.pages.escalacao;
  const baseRender = base.render;
  base.render = () => { baseRender && baseRender(); render(); };
})();
