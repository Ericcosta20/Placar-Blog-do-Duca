// Placar App 2.0 — foto do jogador (Firebase), cartão de gol, nome do local, campo tático, início de jogo.
//   node test/e2e5.js   (precisa do Playwright e de um servidor estático; imagens de teste em IMG=pasta com cutout.png, wide.jpg, bg.png)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:8099/placar-app-v2.0/";
const IMG = process.env.IMG || path.join(__dirname, "img");
const SHOTS = process.env.SHOTS || "";
let fails = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "FALHOU ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  const mock = await require("./mock-db-node").attach(ctx);
  await ctx.addInitScript(() => { try { if (!localStorage.getItem("__mockuser") && location.pathname.indexOf("/arte") < 0) localStorage.setItem("__mockuser", JSON.stringify({ email: "eric@teste.com", uid: "u1" })); } catch (e) {} });
  const errs = []; const watch = (p, n) => { p.on("pageerror", (e) => errs.push(n + ": " + e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load|net::ERR/.test(m.text()) && errs.push(n + " console: " + m.text())); };
  const panel = await ctx.newPage(); watch(panel, "painel");
  await panel.goto(BASE); await panel.waitForFunction(() => typeof App !== "undefined" && App.state, null, { timeout: 8000 });

  /* ---- times e fotos pelo painel (modal de foto) ---- */
  const mk = (name, short, color) => ({ name, shortName: short, primaryColor: color, players: Array.from({ length: 12 }, (_, i) => ({ id: short + i, number: i + 1, name: i === 0 ? "Cristiano Ronaldo dos Santos Aveiro" : name + " Jogador " + (i + 1), position: "" })) });
  for (const t of [mk("Azul FC", "AZU", "#1d4ed8"), mk("Verde EC", "VER", "#15803d")]) await panel.evaluate((t) => new Promise((r) => App.socket.emit("teams:save", t, r)), t);
  await panel.waitForFunction(() => App.teams.length === 2);
  await panel.evaluate(() => App.go("times")); await panel.waitForTimeout(500);
  await panel.click('#teamList [data-team]'); await panel.waitForTimeout(500);
  const tid = await panel.evaluate(() => App.teams.find((t) => t.shortName === "AZU").id);
  await panel.evaluate((tid) => document.querySelector(`#teamList [data-team="${tid}"]`).click(), tid); await panel.waitForTimeout(400);
  const upload = async (idx, file) => {
    await panel.click(`#playersTableBody tr:nth-child(${idx}) [data-photo]`);
    await panel.setInputFiles("#phFile", path.join(IMG, file));
    await panel.waitForFunction(() => /transparência|Foto com fundo/.test(document.getElementById("phInfo").textContent), null, { timeout: 10000 });
    const info = await panel.evaluate(() => document.getElementById("phInfo").textContent);
    await panel.click("#phDone"); await panel.waitForTimeout(300);
    return info;
  };
  const i1 = await upload(1, "cutout.png"); ok(/transparência/.test(i1), "foto recortada detectada: " + i1.slice(0, 80));
  const i2 = await upload(2, "wide.jpg"); ok(/fundo/.test(i2), "foto larga com fundo aceita: " + i2.slice(0, 90));
  const dump = await mock.dump(panel);
  const photos = (dump.placar || {}).photos || {};
  const keys = Object.keys(photos);
  ok(keys.length === 2 && keys.every((k) => /^[A-Za-z0-9_-]+$/.test(k)), "2 fotos guardadas no Firebase em placar/photos: " + keys.join(", "));
  ok(keys.every((k) => /^data:image\/(webp|png|jpeg);base64,/.test(photos[k].d) && photos[k].d.length < 700 * 1024), "fotos em Base64 leves: " + keys.map((k) => Math.round(photos[k].d.length / 1024) + " KB").join(" / "));
  const teamsJson = JSON.stringify(dump.placar.teamsJson || dump.placar.teams || "");
  ok(!/data:image\/(webp|png|jpeg);base64/.test(teamsJson.replace(/crestDataUrl[^,]*/g, "")), "cadastro dos times no Firebase fica leve (sem imagem das fotos)");
  const meta = await panel.evaluate(() => App.teams.find((t) => t.shortName === "AZU").players.slice(0, 3).map((p) => p.photo && { c: p.photo.cutout, v: !!p.photo.v, hasData: !!p.photo.dataUrl, url: !!p.photo.url }));
  ok(meta[0] && meta[0].c === true && meta[0].v && !meta[0].hasData && meta[1] && meta[1].c === false && !meta[2], "motor guarda só enquadramento e versão: " + JSON.stringify(meta));
  // enquadramento pelo modal
  await panel.click(`#playersTableBody tr:nth-child(1) [data-photo]`); await panel.waitForTimeout(300);
  await panel.evaluate(() => { const z = document.getElementById("phZoom"); z.value = 150; z.dispatchEvent(new Event("input", { bubbles: true })); });
  await panel.click("#phDone"); await panel.waitForTimeout(1200);
  ok(await panel.evaluate(() => App.teams.find((t) => t.shortName === "AZU").players[0].photo.zoom === 150), "zoom do enquadramento salvo");

  /* ---- partida + cartão do gol ---- */
  const ids = await panel.evaluate(() => App.teams.map((t) => ({ id: t.id, sn: t.shortName, p: t.players.map((p) => p.id) })));
  const az = ids.find((x) => x.sn === "AZU"), ve = ids.find((x) => x.sn === "VER");
  await panel.evaluate(([az, ve]) => { App.socket.emit("match:setSide", { side: "home", data: { teamId: az.id, starterIds: az.p.slice(0, 5) } }); App.socket.emit("match:setSide", { side: "away", data: { teamId: ve.id, starterIds: ve.p.slice(0, 5) } }); }, [az, ve]);
  await panel.evaluate(() => { App.patch("modules.eventos", true); }); await panel.waitForTimeout(400);
  const ev = await ctx.newPage(); watch(ev, "eventos"); await ev.setViewportSize({ width: 1920, height: 1080 });
  await ev.goto(BASE + "arte/eventos/"); await ev.waitForFunction(() => document.getElementById("goalPhotoLayer"), null, { timeout: 8000 }); await ev.waitForTimeout(1500);
  ok(await ev.evaluate(() => !document.querySelector(".gp-card")), "ao abrir a arte nenhum cartão aparece");
  await panel.evaluate((az) => App.socket.emit("match:addEvent", { type: "goal", side: "home", playerId: az.p[0] }), az);
  await ev.waitForSelector(".gp-card", { timeout: 6000 });
  await ev.waitForTimeout(1200);
  const gp = await ev.evaluate(() => { const c = document.querySelector(".gp-card"); const i = c.querySelector(".gp-img"); return { op: getComputedStyle(c).opacity, src: (i.getAttribute("src") || "").slice(0, 22), name: c.querySelector(".gp-name").textContent, team: c.querySelector(".gp-team") && c.querySelector(".gp-team").textContent.trim() }; });
  ok(gp.op === "1" && /^data:image/.test(gp.src), "cartão do gol com foto vinda do Firebase visível: " + JSON.stringify(gp));
  if (SHOTS) await ev.screenshot({ path: path.join(SHOTS, "v2-gol-cutout.png") });
  ok(await ev.evaluate(() => document.querySelector(".gp-name").getBoundingClientRect().width <= 1000), "nome muito longo cabe no cartão");
  // jogador com foto larga
  await ev.waitForTimeout(6800);
  await panel.evaluate((az) => App.socket.emit("match:addEvent", { type: "goal", side: "home", playerId: az.p[1] }), az);
  await ev.waitForSelector(".gp-card", { timeout: 6000 }); await ev.waitForTimeout(1200);
  if (SHOTS) await ev.screenshot({ path: path.join(SHOTS, "v2-gol-wide.png") });
  // gol de jogador SEM foto: cartão normal
  await ev.waitForTimeout(6800);
  await panel.evaluate((ve) => App.socket.emit("match:addEvent", { type: "goal", side: "away", playerId: ve.p[0] }), ve);
  await ev.waitForTimeout(1500);
  ok(await ev.evaluate(() => !document.querySelector(".gp-card") && /GOL/.test(document.body.innerText)), "jogador sem foto: aparece o cartão de gol de sempre");
  // opção desligada
  await panel.evaluate(() => App.patch("customization.eventos.goalPhoto", false)); await ev.waitForTimeout(8000);
  await panel.evaluate((az) => App.socket.emit("match:addEvent", { type: "goal", side: "home", playerId: az.p[0] }), az); await ev.waitForTimeout(1500);
  ok(await ev.evaluate(() => !document.querySelector(".gp-card")), "opção desligada: cartão de sempre");
  await panel.evaluate(() => App.patch("customization.eventos.goalPhoto", true));
  // fundo por imagem (Firebase) em foto recortada
  await panel.evaluate(async (dataUrl) => { const v = Date.now(); await window.PlacarPhotos.putBg(dataUrl, v); App.patch("customization.eventos.goalPhotoBgFile", String(v)); App.patch("customization.eventos.goalPhotoBg", "image"); }, "data:image/png;base64," + fs.readFileSync(path.join(IMG, "bg.png")).toString("base64"));
  await ev.waitForTimeout(8000);
  await panel.evaluate(() => App.socket.emit("eventos:testGoal", "home"));
  await ev.waitForSelector(".gp-card", { timeout: 6000 }); await ev.waitForTimeout(1200);
  const bgS = await ev.evaluate(() => getComputedStyle(document.querySelector(".gp-pbg")).backgroundImage.slice(0, 40));
  ok(/url\("data:image/.test(bgS), "fundo por imagem (Firebase) aplicado: " + bgS);
  if (SHOTS) await ev.screenshot({ path: path.join(SHOTS, "v2-gol-bgimg.png") });
  // nada anima ao recarregar
  await ev.reload(); await ev.waitForTimeout(2000);
  ok(await ev.evaluate(() => !document.querySelector(".gp-card")), "recarregar a arte: nenhum cartão");

  /* ---- nome do local (Estádio / Campo / Quadra) ---- */
  await panel.evaluate(() => App.go("partida")); await panel.waitForTimeout(400);
  await panel.click('#sdChips [data-lb="Quadra"]'); await panel.waitForTimeout(600);
  ok(await panel.evaluate(() => App.state.stadium.label === "Quadra"), "nome do local trocado para Quadra");
  const hd = await panel.evaluate(() => [...document.querySelectorAll("[data-sd-label]")].filter((e) => e.offsetParent !== null).map((e) => e.textContent));
  ok(hd.length >= 1 && hd.every((t) => t === "Quadra"), "painel mostra 'Quadra' em " + hd.length + " lugar(es) visíveis");
  ok(/Quadra/.test(await panel.evaluate(() => document.getElementById("stadiumShowBtn").textContent)), "botão do local fala 'Quadra'");
  await panel.fill("#sd_label", "Ginásio do Zé"); await panel.press("#sd_label", "Tab"); await panel.waitForTimeout(500);
  ok(await panel.evaluate(() => App.state.stadium.label === "Ginásio do Zé"), "nome livre aceito: Ginásio do Zé");
  await panel.click('#sdChips [data-lb="Quadra"]'); await panel.waitForTimeout(300);
  await panel.fill("#sd_name", "Quadra da Escola"); await panel.press("#sd_name", "Tab"); await panel.waitForTimeout(300);
  await panel.evaluate(() => { App.socket.emit("stadium:setVisible", true); });
  const inf = await ctx.newPage(); watch(inf, "informativos"); await inf.goto(BASE + "arte/informativos/"); await inf.waitForTimeout(2500);
  const infTxt = await inf.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  ok(/QUADRA/.test(infTxt) && !/ESTÁDIO/.test(infTxt) && /Quadra da Escola/i.test(infTxt), "arte de informativos usa QUADRA no título: " + infTxt.slice(0, 80));
  await panel.evaluate(() => App.go("arte")); await panel.waitForTimeout(500);
  ok(await panel.evaluate(() => /Quadra/.test(document.getElementById("arteNav").innerText) && !/Estádio/.test(document.getElementById("arteNav").innerText)), "menu da aba Arte também troca o nome");
  await panel.evaluate(() => App.go("partida"));

  /* ---- campo tático e início de jogo (novidades da 7.x) ---- */
  await panel.evaluate((az) => { App.socket.emit("match:setFormation", { side: "home", id: "4-4-2" }); App.socket.emit("fieldcard:set", { visible: true, side: "home" }); }, az);
  await panel.waitForTimeout(600);
  const f = await ctx.newPage(); watch(f, "campo"); await f.setViewportSize({ width: 1920, height: 1080 }); await f.goto(BASE + "arte/campo/"); await f.waitForTimeout(2500);
  const fTxt = await f.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  ok(await f.evaluate(() => !!document.querySelector(".cp-card, #cpCard") ) && /AZUL|Azul/i.test(fTxt), "arte do campo tático mostra o time: " + fTxt.slice(0, 60));
  if (SHOTS) await f.screenshot({ path: path.join(SHOTS, "v2-campo.png") });
  await panel.evaluate(() => { App.socket.emit("startcard:setVisible", true); }); await panel.waitForTimeout(500);
  const s = await ctx.newPage(); watch(s, "inicio"); await s.setViewportSize({ width: 1920, height: 1080 }); await s.goto(BASE + "arte/inicio-de-jogo/"); await s.waitForTimeout(2500);
  const sTxt = await s.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
  ok(/AZUL|Azul/i.test(sTxt) && /VERDE|Verde/i.test(sTxt), "cartão de início de jogo mostra os times: " + sTxt.slice(0, 70));
  if (SHOTS) await s.screenshot({ path: path.join(SHOTS, "v2-inicio.png") });
  // modelos de placar novos
  const pl = await ctx.newPage(); watch(pl, "placar"); await pl.setViewportSize({ width: 1920, height: 400 }); await pl.goto(BASE + "arte/placar/");
  for (const lay of ["fino", "tv", "lateral"]) {
    await panel.evaluate((l) => App.patch("customization.placar.layout", l), lay); await pl.waitForTimeout(900);
    const t = await pl.evaluate(() => document.body.innerText.replace(/\s+/g, " ")); ok(/AZU|AZUL/i.test(t), "placar modelo " + lay + " mostra o jogo: " + t.slice(0, 40));
    if (SHOTS) await pl.screenshot({ path: path.join(SHOTS, "v2-placar-" + lay + ".png") });
  }
  /* ---- backup leva as fotos e a importação devolve ---- */
  await panel.evaluate(() => App.go("banco")); await panel.waitForTimeout(400);
  const [dl] = await Promise.all([panel.waitForEvent("download", { timeout: 8000 }).catch((e) => { console.log("erros ate aqui:", JSON.stringify(errs)); throw e; }), panel.click("#dbExportBtn")]);
  const bk = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  const withPh = bk.teams.find((t) => t.shortName === "AZU").players.filter((p) => p.photo && /^data:image/.test(p.photo.dataUrl)).length;
  ok(withPh === 2, "backup baixado leva as 2 fotos (formato da escalação 7.2): " + withPh);
  ok(!/audio|pdf/i.test(JSON.stringify(Object.keys(bk.state.customization))), "personalização sem blocos de áudio");

  console.log("erros de console:", JSON.stringify(errs));
  ok(errs.length === 0, "sem erros de JavaScript nas páginas");
  console.log(fails ? "\nFALHAS: " + fails : "\nTUDO OK");
  await b.close(); process.exit(fails ? 1 : 0);
})();
