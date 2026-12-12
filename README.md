# Placar App 2.0

Placar, relógio, escalação, eventos, linha do tempo, pênaltis, classificação, fim de jogo e mais — **sem servidor**.
Painel e artes rodam em páginas estáticas no **GitHub Pages** e conversam em tempo real pelo **Firebase Realtime Database**.

**Versão atual: 2.0.0.** Traz para cá as novidades da escalação 7.0 a 7.2 (placares Fino/TV/Lateral, início de jogo, bolinha de gol em outros jogos, campo tático, **foto do jogador no gol**), deixa o **nome do local** livre (Estádio, Campo, Quadra…) e **remove áudio e PDF** para o app ficar leve.

## Como funciona

```
 celular do painel                       Firebase                        artes (overlays)
 index.html  ──grava estado──▶  Realtime Database  ──escuta──▶  arte/placar/, arte/…
 (motor do placar roda aqui)     placar/stateJson                (cada uma é uma página)
```

- O **painel** (`index.html`) carrega o motor (`js/engine.js`): é a mesma lógica que rodava no servidor Node (placar, relógio, eventos, desfazer, pênaltis…). Cada alteração é gravada no Firebase.
- As **artes** só leem o Firebase e se atualizam sozinhas. O relógio corre localmente em cada arte, a partir de *rodando/pausado + segundos + horário de início* (hora do servidor do Firebase), então não fica travado nem depende do painel mandar um “tique” por segundo.
- Nada de `npm start`, porta 3000 ou Wi-Fi em comum. Só internet.

## Publicar (uma vez)

1. **GitHub**: crie um repositório e envie *todo o conteúdo desta pasta* (Add file → Upload files).
2. **Settings → Pages → Deploy from a branch** → branch `main`, pasta `/ (root)` → Save. Em 1–2 min o endereço aparece (`https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`). Esse é o **painel**.
3. **Firebase Console → Authentication → Sign-in method**: ative **E-mail/senha**. Em **Users → Add user**, crie o seu usuário (e-mail e senha). Não há tela de cadastro no painel: só entra quem você criou. Confira também se `SEU-USUARIO.github.io` está em *Settings → Authorized domains*.
4. **Firebase Console → Realtime Database → Regras**, cole e publique:
   ```json
   {
     "rules": {
       "$sala": {
         ".read": "$sala.matches(/^placar(_.*)?$/)",
         ".write": "auth != null && $sala.matches(/^placar(_.*)?$/)",
         "presence": { "$id": { ".write": "$sala.matches(/^placar(_.*)?$/)" } }
       }
     }
   }
   ```
   Qualquer pessoa pode **ler** (é o que as artes precisam, sem senha); só quem está **logado** grava. Vale para `placar` e para salas (`placar_quadra2`…). `presence` deixa as artes aparecerem como conectadas no Dashboard.
5. Abra o painel e entre com o e-mail e a senha. No **Dashboard** deve aparecer “Conectado ao Firebase”. A configuração do Firebase está em `js/firebase-config.js`.

## Endereços das artes

Relativos ao painel (veja também Dashboard → artes):

| Arte | Endereço |
|---|---|
| Escalação | `…/arte/` |
| Placar e relógio | `…/arte/placar/` |
| Eventos animados | `…/arte/eventos/` |
| Linha do tempo | `…/arte/linha-do-tempo/` |
| Pênaltis | `…/arte/penaltis/` |
| Fim de jogo | `…/arte/fim-de-jogo/` |
| Classificação | `…/arte/classificacao/` |
| Informativos | `…/arte/informativos/` |
| Início de jogo | `…/arte/inicio-de-jogo/` |
| Campo tático | `…/arte/campo/` |
| Patrocinadores | `…/arte/patrocinadores/` |

No aplicativo de transmissão, adicione cada uma como **página da web / navegador** com fundo transparente, 1920×1080.
**Atenção:** só funciona em programas que aceitam uma página da web como sobreposição (como o OBS). Confirme se o aplicativo que você usa no celular tem essa opção — o Placar App não consegue desenhar sobre a imagem sozinho.

### Mais de um jogo ao mesmo tempo (salas)
Abra o painel e as artes com `?sala=quadra2` no final (ex.: `…/arte/placar/?sala=quadra2`). Cada sala é um placar separado (`placar_quadra2` no banco). Sem `?sala`, usa `placar`.

## Novidades da 2.0
- **Placares novos** (Arte → Placar → Modelo): Clássico, Fino, TV e Lateral. **Início de jogo** (`…/arte/inicio-de-jogo/`), **Campo tático** (`…/arte/campo/`, formação de campo e futsal, escolhida na aba Escalação) e **bolinha de gol** nos Outros jogos.
- **Foto do jogador no gol**: *Times* → abra o time → botão **Foto** na linha do jogador. A imagem é reduzida no próprio navegador (até 720 × 900 px, ~400 KB; WebP/PNG se for recortada, JPG se tiver fundo) e guardada em Base64 no Firebase (`placar/photos`). Ajuste **zoom e posição** para o rosto caber no quadro 4:5 (fotos largas ou quadradas seguem o mesmo padrão).
  Em **Arte → Eventos → Gol com foto do jogador**: liga/desliga (desligado, ou jogador sem foto, mostra o cartão de gol de sempre), posição, entrada, tempo, tamanho e o que aparece (time, escudo, número, minuto). Em **Fundo da foto**: degradê das cores do time, cor lisa ou imagem sua (para fotos recortadas; foto com fundo usa o próprio fundo). Botões de teste na mesma seção.
  Dica de foto: busto, rosto centrado, ~800 × 1000 px, PNG sem fundo ou JPG.
- **Nome do local**: na aba *Partida*, bloco do local, escolha **Estádio, Campo, Quadra, Ginásio, Arena** ou escreva o seu. Vale no painel, na arte de informativos e no resumo.
- **Removido**: sons/áudio, soundpad e a fonte de áudio; PDF/impressão do resumo (o resumo continua em **TXT**).

## Login (1.1)
- Ao abrir o painel (`index.html`) aparece a tela **Entrar** (E-mail e Senha). Sem login o painel fica oculto e o motor nem inicia.
- A sessão fica salva no aparelho (Firebase Auth, persistência local). **Sair** fica em *Configurações → Conta*.
- As páginas em `/arte/` **não** carregam o login e leem o banco publicamente: Camera Live / CameraFi continuam funcionando sem senha.

## Patrocinadores (1.1)
Aba **Patrocinadores** no painel e arte em `…/arte/patrocinadores/` (fundo transparente, só imagens e tempo vazio por enquanto; texto fica para depois).
- **Galeria**: envie PNG, JPG ou WebP (reduzidos a no máx. 700 px e guardados em Base64 no próprio Realtime Database — sem Firebase Storage). Até 40 imagens. Dê um nome a cada patrocinador.
- **Playlist (rascunho)**: blocos de *logo* ou *vazio*, com tempo em segundos e zoom; reordenar e excluir. O rascunho é salvo sozinho, **mas só vai ao ar** em **Atualizar no ar / Salvar playlist**. Até 60 blocos.
- **Aparência**: bloco de tamanho fixo (largura/altura), posição (9 pontos), fundo sólido opcional, margens, espaço interno, cantos, *contain/cover*, animação de entrada e saída (fade, subir, descer, esquerda, direita, zoom), duração da animação e movimento leve (parado, pulsar, flutuar). Animações só usam opacidade/transform em CSS; nada de vídeo. Nada anima ao abrir ou recarregar a arte.
- **Ao vivo**: pausar/continuar (com tempo restante), próximo, anterior, reiniciar, pular para qualquer bloco, tirar/colocar no ar. Aba *Rascunho* da prévia mostra a playlist em edição só no painel.
- Como funciona: a posição na playlist é calculada a partir de *rodando/pausado + horário de início + deslocamento* (hora do servidor), então todas as artes abertas mostram o mesmo bloco ao mesmo tempo e nada pisca ao recarregar.
- Nós no banco: `placar/sponsors/{meta,images,draft,live,ctl}`.

## Fotos: como funciona e o que custa
- O cadastro do time guarda só o enquadramento; a imagem fica em `placar/photos/<time>__<jogador>`. A arte do gol baixa só as fotos dos dois times da partida (uma de cada vez, com cache no aparelho) e a foto de quem marcou aparece quando chega — se não vier, mostra o cartão de gol normal.
- Sem Firebase Storage (exige plano pago). Tudo cabe no plano gratuito para dois times com foto; dezenas de times com foto vão pesar na cota.
- **Backup:** *Banco de Dados → Baixar banco de dados* leva as fotos junto (mesmo formato da escalação 7.2); importar devolve as fotos ao Firebase. Fotos importadas de backups grandes são reduzidas e enviadas uma a uma (pode levar um tempo).
- Qualquer pessoa com o endereço da arte consegue ler as imagens (leitura pública, como o resto dos dados).

## Trazer os dados da versão de computador
**Banco de Dados** → arraste o `.zip` do app antigo, a pasta `data` ou o backup `.json` (Banco de Dados → Baixar banco de dados, na versão antiga). Escolha o que importar (times, partida, aparência, classificação…) e confirme. Escudos muito grandes são reduzidos a 512 px.

## O que mudou em relação à versão de computador
- **Funciona igual:** placar e modelos, relógio, escalação, campo tático, reservas, eventos (com foto no gol), linha do tempo, pênaltis, início e fim de jogo, classificação, outros jogos, arbitragem/VAR, local do jogo (texto), módulos visíveis, desfazer/refazer, visuais salvos, resumo em TXT.
- **Não existe:** áudio, PDF e **fotos do estádio/local** (só texto). Foto do jogador só no **gol** (substituição, contagem de gols e atraso entre placar e foto ficam para depois).
- **Dados:** vivem no Firebase (não em arquivos). Use *Baixar banco de dados* antes de jogos importantes. O painel também guarda uma cópia no aparelho para abrir sem internet.
- **Dois painéis abertos:** o último a alterar vale; o outro acompanha.

## Limitações honestas
- Não feche o painel no meio do jogo: é ele que aplica gols, cartões e trocas (o relógio, porém, continua certo nas artes).
- Contas são criadas à mão no Firebase Console (não há cadastro nem “esqueci a senha”).
- Testado com o Firebase **simulado** e navegador automatizado (Chromium); **não** foi testado contra o seu banco real nem em aparelho real/Camera Live. A foto do gol depende da internet do aparelho que mostra a arte.
- Imagens (patrocinadores e fotos) ficam em Base64 no Realtime Database: use imagens leves.
- *Duplicar time* não copia as fotos dos jogadores.
- Fontes de texto vêm do Google Fonts (precisam de internet).

## Para quem for mexer no código
- `engine-src/` guarda o motor (lógica do servidor da escalação 7.2 sem áudio/PDF + `entry.js` + adaptadores). `js/engine.js` é **gerado** — depois de mexer em `engine-src/`: `npm install` e `npm run build`.
- Testes: `python3 -m http.server 8099` na pasta *acima* desta e, com Playwright, `BASE=http://localhost:8099/placar-app-v2.0/ node test/e2e.js` (também `e2e2` a `e2e5`; o `e2e5` cobre fotos, local, campo tático, início de jogo e placares). Usam `test/mock-firebase.js`.

## Histórico
- **2.0.0** — novidades da escalação 7.0–7.2 (placares Fino/TV/Lateral, início de jogo, bolinha, campo tático, foto do jogador no gol), nome do local editável; áudio e PDF removidos.
- **1.1.0** — login por e-mail e senha; módulo Patrocinadores.
- **1.0.0** — primeira versão sem servidor (GitHub Pages + Firebase).
