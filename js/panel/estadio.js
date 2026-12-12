/**
 * PARTIDA — LOCAL DO JOGO (v6.1; Placar App 2.0): dados opcionais em texto (nome, apelido, onde fica, capacidade…)
 * e, novidade da 2.0, o NOME do local é escolhido por você: Estádio, Campo, Quadra, Ginásio, Arena ou o que quiser.
 * Esse nome aparece no painel, na arte de informativos e no resumo. (Sem fotos do local nesta versão.)
 */
(() => {
  const { $, $$, escapeHtml, socket } = App;
  if (!$("#stadiumCard")) return;

  const DEFAULT_LABEL = "Estádio";
  const label = () => (App.state && App.state.stadium && App.state.stadium.label) || DEFAULT_LABEL;
  App.stadiumLabel = label;
  /* troca o texto de tudo que foi marcado com data-sd-label (títulos, botões, menus do painel) */
  App.applyStadiumLabel = () => {
    const l = label();
    $$("[data-sd-label]").forEach((el) => { if (el.textContent !== l) el.textContent = l; });
  };

  const FIELDS = [
    ["name", "Nome", "Ex.: Estádio Municipal"], ["nickname", "Apelido", "Ex.: A Fortaleza"], ["location", "Onde fica", "Cidade — UF / bairro"],
    ["owner", "De quem é", "Prefeitura, clube…"], ["capacity", "Capacidade", "Ex.: 12.500"], ["inauguration", "Inauguração", "Ex.: 12/03/1975"],
    ["record", "Recorde de público", "Ex.: 14.203 (1998)"], ["surface", "Piso / gramado", "Natural / sintético / taco"], ["dimensions", "Medidas (m)", "105 × 68"], ["attendance", "Público do jogo", "Se souber"],
  ];
  $("#stadiumGrid").innerHTML = FIELDS.map(([k, l, ph]) => `<div class="of-line sd-line" data-key="${k}"><label for="sd_${k}">${l}</label>
    <input type="text" id="sd_${k}" data-f="${k}" maxlength="90" placeholder="${escapeHtml(ph)}" autocomplete="off"></div>`).join("");

  function renderStadium() {
    const d = App.state.stadium;
    if (!d) return;
    const lb = label();
    $$("#stadiumGrid input").forEach((inp) => { if (document.activeElement !== inp && inp.value !== (d[inp.dataset.f] || "")) inp.value = d[inp.dataset.f] || ""; });
    const li = $("#sd_label");
    if (li && document.activeElement !== li && li.value !== lb) li.value = lb;
    $$("#sdChips button").forEach((b) => b.classList.toggle("active", b.dataset.lb === lb));
    App.applyStadiumLabel();
    const on = !!d.visible;
    const btn = $("#stadiumShowBtn");
    btn.classList.toggle("btn-danger", on); btn.classList.toggle("btn-primary", !on);
    btn.setAttribute("aria-pressed", on);
    btn.querySelector("span").textContent = on ? `Tirar do ar: ${lb}` : `Mostrar no ar: ${lb}`;
    $("#stadiumLivePill").hidden = !on;
    const filled = FIELDS.filter(([k]) => d[k]).length;
    $("#stadiumDetails").querySelector("summary").textContent = filled ? `Dados — ${lb} (${filled} preenchidos)` : `Dados — ${lb}`;
  }
  $("#stadiumGrid").addEventListener("change", (e) => {
    const inp = e.target.closest("input[data-f]");
    if (inp) socket.emit("stadium:set", { [inp.dataset.f]: inp.value });
  });
  $("#sd_label").addEventListener("change", (e) => socket.emit("stadium:set", { label: e.target.value.trim() }));
  $("#sdChips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-lb]");
    if (b) socket.emit("stadium:set", { label: b.dataset.lb });
  });
  $("#stadiumShowBtn").addEventListener("click", () => socket.emit("stadium:setVisible", !App.state.stadium.visible));
  $("#stadiumClearBtn").addEventListener("click", async () => {
    if (await App.confirm("Apagar os dados preenchidos? (O nome escolhido para o local fica. Dá para voltar atrás no botão de desfazer.)", { title: "Limpar dados do local", okText: "Limpar", danger: true })) socket.emit("stadium:clear");
  });

  App.renderStadium = renderStadium;
})();
