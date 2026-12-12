/**
 * TIMES (v4.0): lista + editor.
 * Salvamento automático com controle de concorrência (uma gravação por vez) —
 * corrige o bug da v3.x em que digitar rápido um time novo podia criar vários arquivos.
 */
(() => {
  const { $, $$, escapeHtml, socket } = App;

  const TEAM_PALETTES = window.Palettes.TEAMS; // v4.1: 26 paletas prontas (palettes.js)
  const COLOR_FIELDS = [
    ["primaryColor", "Principal"], ["secondaryColor", "Secundária"], ["textColor", "Texto"], ["numberColor", "Números"],
    ["bgColor", "Fundo"], ["dividerColor", "Divisórias"], ["captainColor", "Capitão"], ["shadowColor", "Sombra"],
  ];

  const heavyTeams = () => App.teams.filter((t) => t.crestDataUrl && t.crestDataUrl.length > 400000);

  const blankTeam = () => ({
    id: null, name: "", shortName: "", crestDataUrl: "", captainSymbol: "(C)",
    primaryColor: "#0057ff", secondaryColor: "#ffffff", textColor: "#f5f6f8", numberColor: "#ffffff",
    bgColor: "#0c0f14", dividerColor: "#ffffff", captainColor: "#ffd700", shadowColor: "#000000",
    coach: "", city: "", players: [],
  });

  let draft = null;         // time em edição (fonte da verdade enquanto edita)
  let loadedKey = null;     // id do time carregado no editor ("__new__" para novo)
  let editingPlayerId = null;
  let saving = false, pending = false;

  /* ---------- Grade de cores (gerada uma vez) ---------- */
  $("#teamColorGrid").innerHTML = COLOR_FIELDS.map(([k, l]) =>
    `<div class="ctl ctl-color"><label for="tc_${k}">${l}</label><div class="color-input"><input type="color" id="tc_${k}" data-team-color="${k}"><code id="tch_${k}"></code></div></div>`).join("");
  $("#teamPaletteRow").innerHTML = TEAM_PALETTES.map((p, i) =>
    `<button type="button" class="palette-swatch" data-pal="${i}" title="${p.name}"><span style="background:${p.primaryColor}"></span><span style="background:${p.secondaryColor}"></span><span style="background:${p.bgColor}"></span></button>`).join("");

  /* ---------- Salvamento ---------- */
  function setSaveState(text, kind = "") {
    const el = $("#teamSaveState");
    el.textContent = text; el.className = "save-state " + kind;
  }
  const scheduleSave = App.debounce(doSave, 450);
  function doSave() {
    if (!draft) return;
    if (!draft.id && !draft.name.trim()) { setSaveState("Digite o nome do time para criá-lo"); return; }
    if (saving) { pending = true; return; }
    saving = true;
    setSaveState("Salvando…", "busy");
    socket.emit("teams:save", draft, (res) => {
      saving = false;
      if (res && res.ok) {
        if (!draft.id) { draft.id = res.team.id; loadedKey = res.team.id; }
        setSaveState("Salvo", "ok");
      } else setSaveState("Erro ao salvar: " + ((res && res.error) || "tente de novo"), "err");
      if (pending) { pending = false; doSave(); }
    });
  }
  function touch() { setSaveState("Alterações pendentes…", "busy"); scheduleSave(); renderHeaderBits(); }

  /* ---------- Lista ---------- */
  function renderList() {
    const q = ($("#teamSearch").value || "").trim().toLowerCase();
    const list = App.teams.filter((t) => !q || (t.name || "").toLowerCase().includes(q));
    const heavy = heavyTeams().length;
    $("#optCrestsBtn").hidden = !heavy;
    $("#optCrestsBtn").textContent = `Reduzir ${heavy} escudo${heavy > 1 ? "s" : ""} pesado${heavy > 1 ? "s" : ""}`;
    $("#teamList").innerHTML = list.length
      ? list.map((t) => `
        <button class="team-item ${t.id === (draft && draft.id) ? "active" : ""}" data-team="${t.id}">
          <span class="ti-crest">${t.crestDataUrl ? `<img src="${t.crestDataUrl}" alt="">` : App.ico("teams")}</span>
          <span class="ti-text"><b>${escapeHtml(t.name || "(sem nome)")}</b><small>${t.players.length} jogador${t.players.length === 1 ? "" : "es"}${t.city ? " · " + escapeHtml(t.city) : ""}</small></span>
          <span class="ti-colors"><i style="background:${t.primaryColor}"></i><i style="background:${t.secondaryColor}"></i></span>
        </button>`).join("")
      : `<p class="empty">${q ? "Nenhum time com esse nome." : "Nenhum time cadastrado ainda."}</p>`;
  }
  function renderHeaderBits() {
    $("#playersCount").textContent = draft ? draft.players.length : 0;
  }

  /* ---------- Editor ---------- */
  function loadDraft(team) {
    flushPending();
    draft = team ? JSON.parse(JSON.stringify(team)) : blankTeam();
    loadedKey = draft.id || "__new__";
    editingPlayerId = null;
    resetPlayerForm();
    $("#teamName").value = draft.name || "";
    $("#teamShort").value = draft.shortName || "";
    $("#teamCity").value = draft.city || "";
    $("#teamCoach").value = draft.coach || "";
    $("#captainSymbol").value = draft.captainSymbol || "(C)";
    COLOR_FIELDS.forEach(([k]) => { $("#tc_" + k).value = draft[k] || "#000000"; $("#tch_" + k).textContent = (draft[k] || "").toUpperCase(); });
    renderCrest();
    renderPlayers();
    renderHeaderBits();
    setSaveState(draft.id ? "Salvo" : "Time novo — digite o nome", draft.id ? "ok" : "");
    $("#deleteTeamBtn").disabled = !draft.id;
    $("#duplicateTeamBtn").disabled = !draft.id;
    renderList();
  }
  function flushPending() { /* o debounce dispara em até 450 ms; trocar de time não cancela */ }

  function renderCrest() {
    $("#crestPreview").innerHTML = draft.crestDataUrl ? `<img src="${draft.crestDataUrl}" alt="Escudo">` : App.ico("image");
    $("#crestRemoveBtn").disabled = !draft.crestDataUrl;
  }

  /** Miniatura da foto com o mesmo enquadramento do OBS (cobre o quadro; zoom e posição). */
  function photoImgStyle(ph) {
    const x = ph.x == null ? 50 : ph.x, y = ph.y == null ? 50 : ph.y;
    return `object-position:${x}% ${y}%;transform:scale(${(ph.zoom || 100) / 100});transform-origin:${x}% ${y}%`;
  }

  function renderPlayers() {
    const players = draft ? draft.players : [];
    $("#playersEmptyMsg").style.display = players.length ? "none" : "block";
    $("#playersTable").style.display = players.length ? "table" : "none";
    $("#playersTableBody").innerHTML = players.map((p) => `
      <tr class="${p.id === editingPlayerId ? "editing" : ""}">
        <td class="t-num"><span class="num-pill">${App.pad2(p.number)}</span></td>
        <td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.position || "")}</td><td class="muted">${escapeHtml(p.notes || "")}</td>
        <td class="t-photo"><button class="ph-thumb ${p.photo ? "has" : ""}" data-photo="${p.id}" title="${p.photo ? "Editar a foto" : "Adicionar foto"}">${p.photo ? `<img data-ph="${p.id}" alt="" style="${photoImgStyle(p.photo)}">` : App.ico("image")}</button></td>
        <td class="t-act"><button class="icon-btn sm" data-edit="${p.id}" title="Editar">${App.ico("edit")}</button><button class="icon-btn sm danger" data-del="${p.id}" title="Excluir">${App.ico("trash")}</button></td>
      </tr>`).join("");
    $("#playersCount").textContent = players.length;
    hydrateThumbs();
  }
  /* Placar App 2.0: a imagem fica no Firebase (placar/photos) e só é baixada aqui, uma a uma, com cache no aparelho */
  function hydrateThumbs() {
    if (!draft || !window.PlacarPhotos) return;
    const tid = draft.id;
    $$("#playersTableBody img[data-ph]").forEach((img) => {
      const p = draft.players.find((x) => x.id === img.dataset.ph);
      if (!p || !p.photo || !tid) return;
      const tmp = photoTmp.get(p.id);
      if (tmp && tmp.v === p.photo.v) { img.src = tmp.d; return; }
      window.PlacarPhotos.get(tid, p.id, p.photo.v).then((d) => { if (d && img.isConnected) img.src = d; });
    });
  }

  function resetPlayerForm() {
    editingPlayerId = null;
    $("#playerForm").reset();
    $("#playerSubmit span").textContent = "Adicionar";
    $("#playerCancel").hidden = true;
  }

  /* ---------- Eventos: campos de identidade ---------- */
  const bindText = (id, key) => $(id).addEventListener("input", (e) => { if (!draft) return; draft[key] = e.target.value; touch(); });
  bindText("#teamName", "name"); bindText("#teamCity", "city"); bindText("#teamCoach", "coach");
  $("#teamShort").addEventListener("input", (e) => { if (!draft) return; e.target.value = e.target.value.toUpperCase(); draft.shortName = e.target.value; touch(); });
  $("#captainSymbol").addEventListener("change", (e) => { draft.captainSymbol = e.target.value; touch(); });

  /* ---------- Escudo (v6.2): aceita PNG, JPG, WebP e GIF; reduz para no máximo 512 px (PNG com transparência) ----------
     Escudo enorme (ex.: 4096 × 4096) pesava no painel, no ar e deixava tudo lento. */
  const CREST_MAX = 512, CREST_OK = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Não consegui abrir essa imagem.")); i.src = src; });
  /** Devolve { dataUrl, w, h, from, reduced } com o escudo redesenhado em PNG (<= 512 px no lado maior). */
  async function normalizeCrest(src) {
    const img = await loadImage(src);
    const k = Math.min(1, CREST_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, w, h);
    return { dataUrl: c.toDataURL("image/png"), w, h, from: [img.naturalWidth, img.naturalHeight], reduced: k < 1 };
  }
  $("#teamCrest").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!CREST_OK.includes(file.type)) {
      App.toast(`“${file.name}” não é uma imagem aceita. Use PNG (melhor, com fundo transparente), JPG ou WebP.`, "err", 5200);
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const r = await normalizeCrest(url);
      draft.crestDataUrl = r.dataUrl; renderCrest(); touch();
      if (r.reduced) App.toast(`Escudo reduzido de ${r.from[0]}×${r.from[1]} para ${r.w}×${r.h} px (mais leve para o painel e para as artes).`, "ok", 4200);
    } catch (err) { App.toast(err.message, "err", 4200); }
    URL.revokeObjectURL(url);
  });
  /** Reduz de uma vez os escudos já cadastrados que estão pesados (> ~300 KB). */
  async function optimizeCrests() {
    let done = 0;
    for (const t of heavyTeams()) {
      try {
        const r = await normalizeCrest(t.crestDataUrl);
        await new Promise((res) => socket.emit("teams:save", { ...t, crestDataUrl: r.dataUrl }, res));
        done++;
      } catch (_) { /* segue com os outros */ }
    }
    App.toast(done ? `${done} escudo(s) reduzido(s) para até ${CREST_MAX} px.` : "Não consegui reduzir os escudos.", done ? "ok" : "err");
  }
  $("#optCrestsBtn").addEventListener("click", optimizeCrests);
  $("#crestRemoveBtn").addEventListener("click", () => { draft.crestDataUrl = ""; renderCrest(); touch(); });

  $("#teamColorGrid").addEventListener("input", (e) => {
    const k = e.target.dataset.teamColor;
    if (!k || !draft) return;
    draft[k] = e.target.value; $("#tch_" + k).textContent = e.target.value.toUpperCase(); touch();
  });
  $("#teamPaletteRow").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pal]");
    if (!b || !draft) return;
    const pal = TEAM_PALETTES[Number(b.dataset.pal)];
    COLOR_FIELDS.forEach(([k]) => { draft[k] = pal[k]; $("#tc_" + k).value = pal[k]; $("#tch_" + k).textContent = pal[k].toUpperCase(); });
    $("#teamPaletteName").textContent = "— aplicada: " + pal.name;
    touch();
  });

  /* ---------- Elenco ---------- */
  $("#playerForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!draft) return;
    const number = parseInt($("#playerNumber").value, 10);
    const name = $("#playerName").value.trim();
    if (!Number.isFinite(number) || !name) return;
    const data = { number, name, position: $("#playerPosition").value.trim(), notes: $("#playerNotes").value.trim() };
    if (editingPlayerId) {
      const p = draft.players.find((x) => x.id === editingPlayerId);
      if (p) Object.assign(p, data);
    } else draft.players.push({ id: App.generateId(), ...data });
    resetPlayerForm(); renderPlayers(); touch();
    $("#playerNumber").focus();
  });
  $("#playerCancel").addEventListener("click", () => { resetPlayerForm(); renderPlayers(); });

  $("#playersTableBody").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]"), del = e.target.closest("[data-del]");
    if (ed) {
      const p = draft.players.find((x) => x.id === ed.dataset.edit);
      if (!p) return;
      editingPlayerId = p.id;
      $("#playerNumber").value = p.number; $("#playerName").value = p.name;
      $("#playerPosition").value = p.position || ""; $("#playerNotes").value = p.notes || "";
      $("#playerSubmit span").textContent = "Salvar";
      $("#playerCancel").hidden = false;
      renderPlayers();
      $("#playerName").focus();
    } else if (del) {
      const p = draft.players.find((x) => x.id === del.dataset.del);
      if (!p) return;
      if (!(await App.confirm(`Excluir o jogador "${p.name}"?`, { title: "Excluir jogador", okText: "Excluir", danger: true }))) return;
      draft.players = draft.players.filter((x) => x.id !== p.id);
      renderPlayers(); touch();
    }
  });
  $("#sortByNumber").addEventListener("click", () => { draft.players.sort((a, b) => a.number - b.number); renderPlayers(); touch(); });
  $("#sortByName").addEventListener("click", () => { draft.players.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")); renderPlayers(); touch(); });

  /* ---------- Foto do jogador (v7.2; Placar App 2.0) ----------
     A imagem é reduzida aqui (até 720 × 900 px e ~400 KB; WebP/PNG se tiver transparência, senão JPG) e guardada em Base64
     no Firebase (placar/photos/…). O enquadramento (zoom/posição/recortada) e a versão ficam no cadastro do time. */
  const PHOTO_OK = ["image/png", "image/jpeg", "image/webp"];
  const photoTmp = new Map();   // jogador -> { d, v } (a foto que acabou de ser enviada, para mostrar sem baixar de novo)
  let photoPid = null;
  const phPlayer = () => (draft ? draft.players.find((x) => x.id === photoPid) : null);
  const phOv = $("#photoModalOverlay");

  function renderPhotoModal() {
    const p = phPlayer(); if (!p) return;
    const ph = p.photo;
    $("#photoModalTitle").textContent = `Foto — ${App.pad2(p.number)} ${p.name}`;
    const img = $("#phImg");
    img.hidden = !ph; $("#phEmpty").hidden = !!ph;
    $("#phBg").style.background = `linear-gradient(165deg, ${draft.primaryColor || "#0057ff"}, ${draft.bgColor || "#0c0f14"})`;
    $("#phBg").style.display = ph && ph.cutout ? "block" : "none";
    if (ph) {
      img.setAttribute("style", photoImgStyle(ph));
      const tmp = photoTmp.get(p.id);
      if (tmp && tmp.v === ph.v) img.src = tmp.d;
      else { img.removeAttribute("src"); window.PlacarPhotos.get(draft.id, p.id, ph.v).then((d) => { if (d && phPlayer() === p) img.src = d; }); }
    }
    $("#phPickText").textContent = ph ? "Trocar foto…" : "Escolher foto…";
    $("#phCutout").checked = !!(ph && ph.cutout);
    [["phZoom", "zoom", 100, "%"], ["phX", "x", 50, "%"], ["phY", "y", 50, "%"]].forEach(([id, k, d, u]) => {
      const el = $("#" + id); el.disabled = !ph; el.value = ph && ph[k] != null ? ph[k] : d; $("#" + id + "V").textContent = el.value + u;
    });
    $("#phCutout").disabled = !ph; $("#phRemove").disabled = !ph;
  }
  const openPhoto = (pid) => { photoPid = pid; renderPhotoModal(); phOv.classList.add("open"); };
  const closePhoto = () => { phOv.classList.remove("open"); photoPid = null; renderPlayers(); };
  $("#playersTableBody").addEventListener("click", (e) => { const b = e.target.closest("[data-photo]"); if (b) openPhoto(b.dataset.photo); });
  $("#phDone").addEventListener("click", closePhoto);
  phOv.addEventListener("mousedown", (e) => { if (e.target === phOv) closePhoto(); });

  /** Garante que o time e o jogador já existem no servidor antes de enviar a foto. */
  function saveNow() { return new Promise((res) => socket.emit("teams:save", draft, (r) => { if (r && r.ok && !draft.id) { draft.id = r.team.id; loadedKey = r.team.id; } res(r); })); }

  $("#phFile").addEventListener("change", async (e) => {
    const file = e.target.files[0]; e.target.value = "";
    const p = phPlayer(); if (!file || !p) return;
    if (!PHOTO_OK.includes(file.type)) { App.toast(`“${file.name}” não é uma imagem aceita. Use PNG, JPG ou WebP.`, "err", 5200); return; }
    try {
      $("#phInfo").textContent = "Preparando a foto…";
      const r = await window.PlacarPhotos.prepare(file);
      const cur = p.photo || {};
      const sv = await saveNow();
      if (!sv || !sv.ok) throw new Error("Salve o time antes (digite o nome).");
      const v = Date.now();
      await Promise.race([window.PlacarPhotos.put(draft.id, p.id, r.dataUrl, v), new Promise((_, rej) => setTimeout(() => rej(new Error("O Firebase não respondeu. Confira a internet e as regras do banco (guia).")), 20000))]);
      p.photo = { cutout: r.cutout, zoom: cur.zoom || 100, x: cur.x == null ? 50 : cur.x, y: cur.y == null ? 50 : cur.y, v };
      photoTmp.set(p.id, { d: r.dataUrl, v });
      await saveNow();
      renderPhotoModal();
      $("#phInfo").textContent = (r.cutout ? "Foto com transparência detectada: marcada como recortada. " : "Foto com fundo: aparece como está no quadro. ") + (r.to[0] !== r.from[0] ? `Reduzida de ${r.from[0]}×${r.from[1]} para ${r.to[0]}×${r.to[1]} px.` : "");
    } catch (err) { $("#phInfo").textContent = ""; App.toast(err.message, "err", 5200); }
  });
  const phFrame = () => { const p = phPlayer(); if (!p || !p.photo) return null; return p.photo; };
  $("#phCutout").addEventListener("change", (e) => { const ph = phFrame(); if (!ph) return; ph.cutout = e.target.checked; renderPhotoModal(); touch(); });
  [["phZoom", "zoom", "%"], ["phX", "x", "%"], ["phY", "y", "%"]].forEach(([id, k, u]) => $("#" + id).addEventListener("input", (e) => {
    const ph = phFrame(); if (!ph) return;
    ph[k] = Number(e.target.value); $("#" + id + "V").textContent = e.target.value + u;
    $("#phImg").setAttribute("style", photoImgStyle(ph)); touch();
  }));
  $("#phRemove").addEventListener("click", async () => {
    const p = phPlayer(); if (!p || !p.photo) return;
    if (!(await App.confirm(`Remover a foto de "${p.name}"?`, { title: "Remover foto", okText: "Remover", danger: true }))) return;
    try {
      await saveNow();
      await window.PlacarPhotos.remove(draft.id, p.id);
      photoTmp.delete(p.id);
      p.photo = null; await saveNow(); delete p.photo; renderPhotoModal(); renderPlayers();
    } catch (err) { App.toast(err.message, "err"); }
  });

  /* ---------- Lista: selecionar / novo / excluir / duplicar ---------- */
  $("#teamList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-team]");
    if (b) loadDraft(App.findTeam(b.dataset.team));
  });
  $("#teamSearch").addEventListener("input", renderList);
  $("#newTeamBtn").addEventListener("click", () => { loadDraft(null); $("#teamName").focus(); });

  $("#deleteTeamBtn").addEventListener("click", async () => {
    if (!draft || !draft.id) return;
    if (!(await App.confirm(`Excluir o time "${draft.name}"? Esta ação não pode ser desfeita.`, { title: "Excluir time", okText: "Excluir", danger: true }))) return;
    const id = draft.id;
    if (window.PlacarPhotos) window.PlacarPhotos.removeTeam(JSON.parse(JSON.stringify(draft))).catch(() => {});   // apaga as fotos do Firebase
    socket.emit("teams:delete", id, () => {
      App.toast("Time excluído.", "ok");
      draft = null; loadedKey = null;
      App.renderPage("times");
    });
  });
  $("#duplicateTeamBtn").addEventListener("click", () => {
    if (!draft || !draft.id) return;
    const copy = JSON.parse(JSON.stringify(draft));
    copy.id = null; copy.name = draft.name + " (cópia)";
    copy.players = copy.players.map((p) => { const { photo, ...rest } = p; return { ...rest, id: App.generateId() }; }); // a foto fica no time original
    loadDraft(copy);
    doSave();
  });

  /* ---------- Página ---------- */
  function render() {
    // escolhe o time a mostrar: o que já estava em edição, senão o primeiro
    if (!draft) {
      loadDraft(App.teams[0] || null);
    } else if (draft.id && !App.findTeam(draft.id) && !saving) {
      loadDraft(App.teams[0] || null);
    }
    $("#teamEditor").hidden = false;
    renderList();
  }
  App.registerPage("times", { render });
})();
