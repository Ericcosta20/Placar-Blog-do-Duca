/**
 * FORMAÇÕES TÁTICAS (v7.0) — usado pelo servidor (validação), pelo painel (campo de arrastar) e pela arte /arte/campo.
 * ---------------------------------------------------------------
 * Cada formação é uma lista de FILEIRAS, do goleiro ao ataque: "4-4-2" = goleiro + 4 + 4 + 2.
 * O campo é desenhado na horizontal: o goleiro fica à esquerda e o ataque à direita.
 *   slotsOf(id) → [{ i, row, x, y, role }]   (x e y em % do campo; i = posição na lista de jogadores)
 * A escalação guarda só os ids na ordem dos slots: match.home.formation = { id: "4-4-2", slots: [idDoGoleiro, idLE, ...] }.
 * Futsal: formações de 5 jogadores (goleiro + 4). O campo vira quadra automaticamente (modality = "futsal").
 * Para criar outra formação, é só acrescentar uma linha em LIST (nada mais precisa mudar).
 */
(function (root) {
  const LIST = [
    // ---- campo (11 jogadores)
    { id: "4-4-2", modality: "campo", rows: [1, 4, 4, 2] },
    { id: "4-3-3", modality: "campo", rows: [1, 4, 3, 3] },
    { id: "4-2-3-1", modality: "campo", rows: [1, 4, 2, 3, 1] },
    { id: "4-1-4-1", modality: "campo", rows: [1, 4, 1, 4, 1] },
    { id: "4-5-1", modality: "campo", rows: [1, 4, 5, 1] },
    { id: "4-3-1-2", modality: "campo", rows: [1, 4, 3, 1, 2] },
    { id: "3-5-2", modality: "campo", rows: [1, 3, 5, 2] },
    { id: "3-4-3", modality: "campo", rows: [1, 3, 4, 3] },
    { id: "5-3-2", modality: "campo", rows: [1, 5, 3, 2] },
    { id: "5-4-1", modality: "campo", rows: [1, 5, 4, 1] },
    // ---- futsal (5 jogadores: goleiro + 4)
    { id: "1-2-1", label: "Losango (1-2-1)", modality: "futsal", rows: [1, 1, 2, 1] },
    { id: "2-2", label: "Quadrado (2-2)", modality: "futsal", rows: [1, 2, 2] },
    { id: "3-1", label: "3-1", modality: "futsal", rows: [1, 3, 1] },
    { id: "1-1-2", label: "1-1-2", modality: "futsal", rows: [1, 1, 1, 2] },
    { id: "4-0", label: "Linha de 4 (4-0)", modality: "futsal", rows: [1, 4] },
  ].map((f) => ({ ...f, label: f.label || f.id, size: f.rows.reduce((a, b) => a + b, 0) }));

  const byId = (id) => LIST.find((f) => f.id === id) || null;
  const isFutsal = (id) => { const f = byId(id); return !!f && f.modality === "futsal"; };

  /** Nome curto da função de cada vaga (só para dica na tela; ninguém precisa preencher posição). */
  function roleOf(f, rowIdx, n, k) {
    if (rowIdx === 0) return "GOL";
    const last = f.rows.length - 1;
    if (f.modality === "futsal") return n === 1 ? (rowIdx === last ? "PIV" : "FIX") : n === 2 ? "ALA" : "FIX";
    if (rowIdx === 1) { if (n >= 4) return k === 0 ? "LE" : k === n - 1 ? "LD" : "ZAG"; if (n === 5) return "ZAG"; return "ZAG"; }
    if (rowIdx === last) return "ATA";
    const midRows = last - 1;
    return rowIdx === 2 && midRows >= 2 ? "VOL" : "MEI";
  }

  function slotsOf(id) {
    const f = byId(id);
    if (!f) return [];
    const out = []; let i = 0;
    const cols = f.rows.length;
    f.rows.forEach((n, r) => {
      const x = cols === 1 ? 50 : 8 + (84 * r) / (cols - 1);
      for (let k = 0; k < n; k++) {
        const y = n === 1 ? 50 : 14 + (72 * k) / (n - 1);
        // fileiras com 2 jogadores ficam mais juntas ao centro
        const yy = n === 2 ? (k === 0 ? 33 : 67) : y;
        out.push({ i: i++, row: r, x: Math.round(x * 10) / 10, y: Math.round(yy * 10) / 10, role: roleOf(f, r, n, k) });
      }
    });
    return out;
  }

  /** Limpa uma formação vinda do painel: só ids que são titulares, sem repetir, no tamanho certo. */
  function sanitize(formation, starterIds) {
    const f = formation && byId(formation.id);
    if (!f) return { id: "", slots: [] };
    const ok = new Set((starterIds || []).map(String)), seen = new Set();
    const slots = [];
    for (let i = 0; i < f.size; i++) {
      const v = formation.slots && formation.slots[i] != null ? String(formation.slots[i]) : null;
      if (v && ok.has(v) && !seen.has(v)) { slots.push(v); seen.add(v); } else slots.push(null);
    }
    return { id: f.id, slots };
  }

  /** Distribui os titulares nas vagas, na ordem da escalação (o 1º vai para o goleiro). */
  function autoAssign(id, starterIds) {
    const f = byId(id); if (!f) return { id: "", slots: [] };
    return sanitize({ id, slots: (starterIds || []).slice(0, f.size) }, starterIds);
  }

  /** Troca um jogador por outro na mesma vaga (substituição). */
  function replace(formation, outId, inId) {
    if (!formation || !Array.isArray(formation.slots)) return formation;
    const i = formation.slots.indexOf(outId);
    if (i !== -1) formation.slots[i] = inId;
    return formation;
  }

  const api = { LIST, byId, isFutsal, slotsOf, sanitize, autoAssign, replace };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Formations = api;
})(typeof window !== "undefined" ? window : globalThis);
