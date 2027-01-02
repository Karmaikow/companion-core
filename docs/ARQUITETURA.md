# Companion Core — Arquitetura (v2, baseada no GDD v0.2)

## Decisão de stack

| Camada | Escolha | Por quê |
|---|---|---|
| Cliente | **Three.js + React Three Fiber + TypeScript (Vite)** | Cenário e personagens 3D em visual anime (ver "Direção de arte"). Roda leve no navegador e no celular (o GDD exige PC, web e mobile); empacota para lojas com Capacitor. |
| UI | React (DOM) sobre o canvas | Chat, diário, memórias e inventário são interfaces de texto — DOM é mais acessível e barato que UI dentro do canvas. |
| Regras | `shared/rules` — TypeScript puro, sem dependências | Mesmo código no cliente (modo local), na Edge Function e no futuro servidor de simulação. Testado com Vitest. |
| Back-end MVP 1 | **Supabase** (Postgres + RLS + Edge Functions + Auth) | Persistência, eventos imutáveis, proveniência de memórias; clientes só leem, toda escrita passa pela função `refuge`. |
| IA | Provedor plugável (Anthropic → Groq → offline) | A IA **propõe** (fala, descobertas, memórias em JSON); as regras **decidem**. Sem modelo, o respondedor offline mantém o jogo funcionando. |
| Hospedagem do cliente | Vercel | Estático; sem lógica de jogo. |
| MVP 2+ (mundo vivo) | Servidor de simulação persistente (Colyseus ou SpacetimeDB) em Fly.io/Railway | Vercel/Edge Functions não mantêm loop contínuo. O servidor roda o tick determinístico (navegação, dano, coleta) e chama a IA só para planejamento e reflexão (GDD 10). |

Alternativas avaliadas: **Godot 4** (ótimo editor, mas export web pesado, só renderizador Compatibility e desempenho fraco em navegador mobile); **Phaser** (2D puro, não entrega a profundidade 3D); **Unity** (WebGL pesado no mobile); **Unreal 5** (sem export web).

## Direção de arte (v1.3)

Cenário 3D com personagens 3D em visual anime. Fantasia aconchegante e clara (substitui a referência Torchlight II da v1.2,
considerada escura demais): céu azul-claro, grama viva, pedras lavanda, cerejeiras e menta, noite azul-lavanda (nunca preta),
fogo e cristais com brilho suave.

**Render (testado no lab "Clareira do Refúgio")**
- Luz em tons (MeshToonMaterial com rampa de 3–4 degraus) em todo o cenário e nos .GLB importados; o estilo original do
  arquivo continua disponível para comparação.
- Personagens: contorno por casco invertido (funciona com esqueleto, compartilha os ossos) + brilho de borda (rim light) que
  muda de cor com o dia/noite.
- Vento no vertex shader para vegetação: base presa, topo solto, fase por cópia. Vale para a grama procedural e para .GLB
  (detectado pelo nome: grama/tufo/flor → forte; árvore/arbusto → suave; pedra e objetos → sem vento).
- Um .GLB de grama pode ser espalhado pela clareira como malha instanciada nos mesmos pontos da grama procedural.
- Objetos altos somem quando ficam entre a câmera e o Companion.
- Modelos de geradores (Tripo/Meshy) chegam com ~1 m: árvore é escalada para ~3 m e tufo para ~0,45 m.

**Orçamento**
- Tufo para espalhar: idealmente 100–400 triângulos (os tufos atuais têm ~4 mil e limitam a densidade).
- Companion: até ~8 mil triângulos e textura de 1024 px no celular (a Mayuna do Tripo tem ~38 mil e 2048 px; usar a opção
  de baixa contagem de polígonos do gerador ou decimar no pipeline).

**Mundo procedural por seed** (`shared/rules/worldgen`, PRNG semeado, nunca `Math.random`)
- Voronoi → biomas; Simplex → alturas e variação de cor; BSP + MST → rotas conectadas.
- WFC no nível de **chunks** pré-montados no Blender (bordas compatíveis), não peça a peça.
- Poisson Disc espalha props e vegetação dentro do chunk. Geração por chunks com bordas fixas para o mundo crescer.

**Assets (.GLB)**
- Escala em metros, Y para cima, pivô na base do objeto, normais corretas.
- Props: até ~3 mil triângulos; chunks: até ~20 mil; texturas 512–1024 px (atlas quando possível).
- Compressão no pipeline: `gltf-transform` (meshopt + KTX2).
- Cenário e props sem animação; criaturas com rig do gerador ou partes nomeadas (`body`, `head`, `wing_l`, `tail`...).

**Câmera e orçamento mobile**
- Perspectiva, FOV 30–40°, inclinação ~45–55°, afastada; o jogador gira a câmera.
- 2–4 luzes pontuais dinâmicas; sombra só da luz principal; níveis de qualidade (no baixo, sem sombra e sem bloom).

## Refúgio = Clareira (v1.4)

O Refúgio deixou de ser uma sala fechada: é uma clareira por seed (`client/src/scene/world.ts`, seed do Companion),
cercada de pedras lavanda e árvores. Nasce só com o altar e o círculo de runas; as peças de `refugeFeatures()` surgem nela:
fogueira e postes de lanterna (vínculo), cristais, recanto de leitura (no lugar da estante), plantas, peça da essência,
ninho, caldeirão. A "janela para o mundo" virou a **passagem na muralha**: só abre (com trilha) depois do primeiro sonho.
Dia e noite seguem o relógio do jogo (noite azul-lavanda). Sem desfoque nas bordas (o tilt-shift saiu em 21/10). Materiais originais dos modelos (o filtro anime ficou só no lab).
- Assets do usuário (Tripo) otimizados com `gltf-transform` (meshopt + WebP, texturas 1024/512): de ~17 MB para ~670 KB,
  em `client/public/assets/refuge/`. Espalhados como malhas instanciadas; vegetação com vento no vertex shader.
- Árvores altas entre a câmera e o centro somem. Câmera gira arrastando, roda/pinça aproxima.
- Teste rápido de modelo: `/?modelo=corpo.glb,andando.glb` (arquivos servidos pelo próprio site).

**v1.5:** a clareira ficou limpa: só a base do altar (círculo de runas) e a fogueira. A imagem de referência aprovada vai
para o retrato da placa de nome (não substitui o núcleo). Conversa sem janela, só os balões; a fala aparece num balão sobre a
cabeça do Companion (drei `<Html>`). Com modelo 3D: WASD/setas conduzem o Companion pela clareira (Shift corre, se houver
animação "correndo"), a câmera segue e o passeio sozinho volta depois de um tempo parado.
Envio de .GLB na Fábrica: o navegador não dá tipo ao arquivo; o cliente reembala como `model/gltf-binary` (o bucket recusa
`application/octet-stream`).

## Estúdio de Biomas (v1.6)

Painel do ADM → aba **Biomas** (`/#/admin/biomas`). Cada bioma (tabela `biomes`, RLS: todos leem os publicados, só
administradores escrevem) tem paleta (grama, terra, pedra, céu e névoa de dia e de noite), densidade da grama leve,
muralha de pedras e a lista de modelos .GLB (papel: árvore, pedra, grama, planta, marco, objeto; zona: dentro, borda,
fora, em todo lugar; altura mín–máx; quantidade; vento). Os .GLB vão para o bucket público `world-assets`
(`biomes/<slug>/...`). A prévia 3D usa o mesmo código do jogo (`client/src/scene/Biome.tsx`). O bioma **refugio**
publicado vira o cenário do Refúgio (`App` busca ao abrir; sem ele, `REFUGE_BIOME` de fábrica). Regras e normalização
em `shared/rules/biome.ts` (`sanitizeBiome`). Os demais biomas entram no jogo quando o mundo abrir (MVP 2).

**Colisão (v1.6):** círculos no chão (`colliders` em `world.ts`): muralha, pedras, troncos, marcos, objetos e a fogueira
bloqueiam; grama, plantas e o que tem menos de ~45 cm não. O altar é plataforma (o Companion sobe). Destino bloqueado:
desiste depois de ~0,6 s encostado. Clique/toque no chão para andar até lá; WASD/setas continuam valendo.
"Parado" que na verdade anda (o Tripo às vezes exporta o rig do corpo já com a animação de andar) é descartado.

## Companion World (v1.7)

O mundo aberto além da passagem na muralha. Por enquanto roda no cliente (o servidor de simulação do MVP 2 vai usar
o mesmo gerador). Botão **Companion World** no topo do Refúgio quando o Companion tem modelo 3D e a passagem está aberta
(primeiro sonho). Para testar sem a quest: `?mundo`.

- Gerador puro `shared/rules/worldgen.ts` (`makeCompanionWorld(WORLD_SEED, biomas)`), seed única: todo mundo anda no
  mesmo mundo. Grade de 7×7 regiões de 90 m (~630 m), Voronoi com bordas tortas; o sítio (0, 0) é o **Portal do
  Refúgio** no bioma de casa, e os vizinhos dele são de outros biomas. Morros fecham a borda do mundo.
- Regiões: os biomas publicados com **"Aparece como região do Companion World"** ligado (Estúdio). Com menos de 3,
  entram as regiões de reserva `WORLD_FALLBACK_BIOMES` (Bosque Âmbar, Colinas Lavanda — os mesmos modelos com outra paleta).
  O controle **Relevo no mundo** (`settings.hills`) define plano, colinas ou morros; na borda entre regiões tudo se mistura.
- Trilhas ligando todas as regiões (testado), pedras-guia com nome em cada região (48 lugares). Chegar perto descobre o
  lugar (comemoração + mapa). As descobertas ficam neste navegador por enquanto (vão para o servidor no MVP 2).
- Vegetação por chunk de 16 m, densidade tirada do próprio bioma (a quantidade da clareira ÷ a área da zona × fração por
  papel em `WORLD_ROLE`); zonas viram campo aberto (dentro), mata (fora) e meio-termo (borda) por um ruído de floresta.
  Cada modelo vira uma malha instanciada só, com reserva que cresce; grama a 1 chunk, árvores e pedras a 3.
- Cena `client/src/scene/WorldScene.tsx` (não `World.tsx`: no Windows ele se confunde com `world.ts`): chão em chunks com normais sem costura, luz e sombra seguindo o Companion, névoa
  escondendo a borda, câmera que sobe quando um morro fica na frente. Mapa no canto (toque amplia o mundo inteiro).
- **Explorar sozinho**: o Companion corre em trechos até a pedra-guia mais perto ainda não descoberta, contornando o que
  travar. Primeiro passo da autonomia (GDD: agentes como protagonistas).
  Com o botão **desligado**, no mundo ela não anda, não caça e não foge por conta própria (2027-01-02, `autopilot` em
  `scene/world.ts`): só obedece ao controle, ao clique no monstro, à coleta pedida e às ordens do chat. Desligar no meio do
  caminho para na hora. No Refúgio ela continua passeando (`Roam.free`).
- Voltar: botão ou pisar no portal depois de se afastar.

**Refúgio de cada Companion:** tabela `companion_biomes` (dono lê, ADM escolhe). Na Fábrica, cada Companion tem
"Refúgio deste Companion": padrão (`refugio`) ou qualquer bioma do Estúdio — de preferência um com "Aparece no mundo"
desligado, feito só para ele. O jogo usa: o próprio → o `refugio` publicado → o de fábrica.

## Refúgios × Regiões do mundo, aparência dos modelos (v1.8)

- Cada bioma tem um **tipo** (`settings.kind`): **Refúgio** (cenário em volta do altar: o `refugio` é o padrão de todos;
  os outros a Fábrica dá a um Companion) ou **Região do mundo** (vira várias regiões do Companion World). O Estúdio lista
  os dois grupos separados. Biomas antigos: `refugio` e os que tinham "aparece no mundo" desligado viram Refúgio.
- Regiões têm **Relevo**, **Névoa** (normal → densa) e **No ar** (vaga-lumes, brasas, neve, folhas, pétalas, esporos —
  `Ambient` em `Biome.tsx`, sempre em volta do Companion). Região nova já começa com os modelos do Refúgio.
- **Aparência por modelo** (`shared/rules/look.ts`, shader em `client/src/scene/look.ts`): matiz, saturação, luz,
  contraste, tinta e brilho próprio, sem editar o .GLB. Predefinições: Vulcânico, Cinzas, Gelo, Outono, Encantado,
  Sombrio, Deserto, Cristal. Fica em uniforms: mexer nos controles não recompila; encadeia com o vento. Vale para os
  modelos dos biomas e para as criaturas do Invocador. As regiões de reserva já usam (Bosque Âmbar com árvores de outono,
  Colinas Lavanda com pedras encantadas).

## Forja de Batalha (v1.8)

Painel do ADM → **Forja de Batalha** (`/#/admin/forja`, tabela `skills`). Segue `claude/batalha-v1.md`.
- Habilidades **genéricas** (`shared/rules/combat/skills.ts`): cada uma pede uma essência (ou nenhuma = neutra, na cor do
  Companion) e corpos (ou todos). Forma (golpe, cone, linha, área no alvo, projétil, aura, investida, salto), alcance,
  raio/abertura, dano, cura, energia, recarga, aviso no chão, estado aplicado (encharcado, queimando, enraizado, lento,
  ofuscado, sombreado, atordoado, protegido, acelerado), animação (só clipes que todo rig tem) e efeito visual.
- Catálogo inicial com 26: golpe básico, 5 de forma (Investida, Rasante, Bote, Guarda, Onda), 2 por essência e a
  Suprema (Ressonância). Botão "Carregar o catálogo inicial" publica tudo de uma vez.
- `kitFor(catálogo, {essência, corpo, vínculo})` monta o kit: básico, até 2 de essência, forma, suprema; o resto fica em
  "abre depois". Testado: qualquer essência × qualquer corpo recebe kit completo no vínculo 8.
- `affinity` (anel das sete + luz/sombra, ×1,25 / ×0,8) e `expectedDamage` (dano × atk/(atk+def)).
- Prévia (`client/src/scene/SkillFx.tsx`): aviso lavanda enchendo, efeito por estilo, bonecos de treino piscando, dano
  esperado contra um boneco com essência à escolha. "Kit de exemplo" mostra o kit por essência, corpo e vínculo.

## Invocador de Monstros (v1.8)

Painel do ADM → **Invocador de Monstros** (`/#/admin/invocador`, tabela `creatures`, arquivos em
`world-assets/creatures/<slug>/`). As criaturas são as Brumas do design de batalha (acalmadas, não mortas).
- `shared/rules/creatures.ts`: corpo (.GLB + animações, imagem/sprite ou slime procedural na cor dela), aparência,
  essência, tipo de corpo, arquétipo, temperamento, estilo, níveis, atributos (crescem 8%/nível), altura, velocidade,
  percepção, habilidades da Forja com **peso** (frequência; `pickCreatureSkill`), regiões com peso, horário, grupo,
  raridade e **drops** (`rollDrops`). "Sugerir pela essência e corpo" usa o `kitFor`.
- `chunkSpawns`: aparições determinísticas por chunk (~1 grupo a cada 9 chunks, longe das trilhas, portal e marcos).
- No Companion World (`WorldCreatures.tsx`) elas já andam conforme o temperamento: passivo passeia e olha, medroso
  foge, territorial defende o canto, agressivo vem até o Companion (com "!" e animação de ataque). Sem luta ainda.
  Sem criaturas publicadas, entram 3 de reserva (Bruma de Musgo, Fagulha — só à noite, Lobinho de Geada).
- **Slime procedural** (`client/src/scene/Slime.tsx`), para criaturas sem modelo: domo de gelatina (perfil de gota de
  goma), material com verniz e borda luminosa (fresnel), contorno translúcido, reflexos pintados, núcleo e bolhinhas por
  dentro, rosto desenhado em canvas e colado na superfície (DecalGeometry). Rosto pelo temperamento (calmo, tímido com
  bochechas, sério) e pela ação (bravo com marca de raiva ao atacar, feliz, ferido, dormindo; pisca). Corpo em mola:
  pula ao andar, achata ao pousar, estica no ataque. Enfeite no topo pela essência (broto, chama, cristal, gota, auréola,
  chifrinhos, faísca, pedrinha, redemoinho).
- Lab sem login (dev): `client/forge-lab.html` (`?slimes` mostra os rostos e enfeites) com o Vite em `--port 5199` (prévias de habilidades e criaturas).

## Companions humanoides: Classes/Espécies (v1.9)

Decisão (21/10): **todo Companion é humanoide**. Um rig só (o humanoide do Tripo/Mixamo) e todas as animações prontas
de humanoide servem para todos. Rig de ave e de quadrúpede, que davam muito trabalho, ficam para os monstros (e para um
futuro sistema de pets).

- As famílias descobertas na conversa viram **Classes** (`shared/rules/species.ts`), mantendo as chaves antigas nos
  contratos: serpente → **Dracônica**, passaro → **Alada**, felino → **Feral**, touro → **Taurina**, mistica → **Feérica**.
  Cada uma tem traços que vão no modelo (chifres, orelhas, escamas, penas no cabelo, orelhas pontudas), duas essências
  afins (−10% de SP, Constelação Viva), habilidade de forma (Chicote de Cauda, Rasante, Bote, Investida, Guarda) e tendências de atributo.
- **Cauda e asas não vão no modelo 3D**: o jogo desenha e anima por código (`client/src/scene/Appendages.tsx`),
  presas ao osso do quadril/peito. Cauda = corrente com física de mola (balança, arrasta, enrola a ponta, não atravessa
  o chão): escamosa com barbatana (dracônica), peluda (feral), fina com tufo (taurina), de penas, de luz. Asas de pena,
  de dragão ou de fada batem devagar paradas e mais rápido andando. A descrição do jogador ajusta ("dragão com asas"
  ganha asas de dragão; "sem cauda" tira). Lab: `client/forge-lab.html?cauda`. Teste no jogo: `?cauda=scaly&asas=dragon`.
- **Velocidade por classe** (`speed`, `speciesSpeed`): Feral 1,10× · Alada 1,06× · Feérica 1,03× · Dracônica 1× ·
  Taurina 0,95× (v1.17; antes 1,25/1,15/1,05/1/0,88 — a mobilidade forte ficou nas habilidades de forma).
  (`timeScale`), então os pés não patinam. A Agilidade da árvore pode somar aqui quando os atributos existirem.
- **Ficha do personagem** (`characterSheet`): o JSON que a Fábrica mostra — humanoide, classe, traços, cauda/asas.
  Dois prompts: **referência do modelo 3D** (A-pose, roupa justa, sem cauda e sem asas; a folha de vistas sai dela) e
  **arte do retrato** (com cauda e asas). O prompt do modelo não descreve a cauda/asas nem para negar: geradores de
  imagem tendem a desenhar o que é citado.
- Forja: habilidades têm **classes** (Companions) e **corpos** (monstros). Botão "Atualizar com o catálogo novo" põe as
  classes nas habilidades já publicadas e cria o Chicote de Cauda.

**Atributos (rascunho, a evoluir com a batalha):** Vida, Energia, Poder, Defesa, Agilidade, Sintonia. As classes já
anotam tendências (ex.: Dracônica +Sintonia +Defesa −Agilidade; Taurina +Vida +Defesa −Agilidade) e a árvore dá bônus em
%; os números base vêm quando a simulação de luta existir.

## Pontos e árvore de habilidades (v1.9)

Aba **Habilidades** no jogo (`client/src/ui/SkillTreePanel.tsx`; regras em `shared/rules/combat/tree.ts`).
- **Pontos:** 1 por nível de vínculo (o nível de combate vai somar). Redistribuir é de graça.
- **Árvore** montada do catálogo publicado na Forja, da essência e da classe: três galhos (Essência, Classe, Vínculo),
  5 fileiras cada (vínculo 1, 2, 3, 5, 8). Nós de habilidade (abrem), de melhoria (até 3 níveis: +15% de efeito e
  –8% de recarga por nível) e passivas (% em atributos). No fim: segunda habilidade da essência, "Linhagem" (afinidade da
  classe: −10% → −20% de SP) e a Sintonia suprema.
- `canSpend` explica por que um ponto não entra; `validateAllocation` refaz a distribuição na ordem das fileiras (ao
  carregar e, no futuro, no servidor antes da luta); `treeEffects` dá habilidades com nível e bônus.
- Guardado em `companion_skill_alloc` (dono grava; ainda sem validação no servidor — entra com `battle.resolve`);
  offline, no navegador. A árvore abre quando a forma (classe) é descoberta.

## Armas, equipamentos e a Forja (v1.10)

- Regras em `shared/rules/equipment.ts`. Só peças rígidas presas a ossos do rig humanoide (mão direita/esquerda,
  cabeça, peito): espada, faca, maça, lança, cajado, varinha, arco, escudo, grimório, orbe, chapéu, tiara, laço, coroa,
  mochila, aljava, amuleto, anel. Roupa fica de fora (o corpo é uma peça só).
- Atributos leves (% × raridade: comum 1, incomum 1,5, rara 2,2, lendária 3,2). O tipo da arma escolhe a animação e o
  golpe básico (`basicAttack`: alcance, cadência, dano, duas mãos); armas afins da classe dão +5%.
- **Arco com tiro carregado** (`bowShot`): segurar carrega em 1,6 s (curva suave); alcance 30% → 100%, dano 0,5× → 2×,
  flecha mais rápida; carga ≥ 95% = "perfeita" (+0,25× e flecha dourada). Efeito: faíscas girando para a flecha, traço
  no chão até onde vai, anel que cresce, corda que estica; ao soltar, flecha em arco com rastro. Mira pela câmera com
  ajuda para o alvo mais perto.
- **Obtenção (decisão de 21/10):** itens são super raros e só nascem na **Forja**, e só a classe **Taurina** forja
  (`canForge`, `forgeCheck`), com receita (ingredientes = drops dos monstros, ex.: Fragmento de Bruma, Pelo gelado) e
  vínculo mínimo. Por enquanto ninguém tem ingredientes (a coleta chega com a batalha); `?arsenal` libera tudo para teste.
- Modelos gerados por código (`ItemModel.tsx`) ou .GLB; presos por `Equipment.tsx` (posição do osso; orientação do corpo
  + o quanto o osso girou desde o descanso). O rig Mixamo do Tripo (`mixamorig:RightHand`, `Head`, `Spine2`) é encontrado
  pelo nome. Pegada (posição/giro/tamanho) ajustável no Arsenal; vale para todos (mesmo rig).
- Ataque: botão redondo (ou F/Espaço; segurar no arco). Golpes, magia e flechas acertam alvos registrados (boneco de
  treino no Refúgio, criaturas no mundo — reagem e mostram o número; ainda sem vida/luta).
- Tabelas `items` (catálogo, RLS de ADM) e `companion_equipment` (dono grava). Painel: **Arsenal**.

## Animações num arquivo só (v1.10)

O Tripo exporta várias animações num .GLB com o modelo (deixe "Animação no Lugar" desligado: o jogo trava a posição e
mede o passo). O tipo vem do nome de cada clipe (`animKind`, palavras em pt e en; palavras longas valem mesmo grudadas,
como "cruzadasblocking"). Golpes por arma (`attackVariant`: "sword slash" → espada, "dagger stab" → faca) e o jogo usa o
da arma equipada. Tipos novos: magia, arco/tiro, esquiva, defender, levantando, sentado, pegando do chão, acenando,
conversando. A Mayuna humana (17 animações, rig Mixamo, 18 mil triângulos) foi de 8,6 MB para 1,6 MB com
`gltf-transform optimize --texture-compress webp --texture-size 1024 --compress meshopt`.

## Clima (v1.10)

`shared/rules/weather.ts`: limpo, sol forte, chuva, tempestade, névoa, neve, areia. Automático por janelas de tempo
(sorteio pelo peso global × peso do bioma; mesma região, mesmo clima para todos) ou fixo pelo ADM
(`game_config.values.weather`). Cena: `Weather.tsx` (partículas em volta do Companion, névoa e céu puxados para o clima,
relâmpago) + `WeatherOverlay` (tinta de tela). Transição suave. Teste: `?clima=chuva`.

## O Administrador (v1.10)

O painel passou a se chamar **O Administrador**: Companions (Fábrica), Biomas, Forja de Batalha, Invocador de Monstros,
Arsenal e **Servidor** — XP (multiplicador sobre os valores base, limites, curva de níveis com prévia) e clima. O
servidor lê `game_config.values` a cada mensagem: muda na hora.

## Efeitos das habilidades (v1.11)

Os efeitos deixaram de ser pontos com textura e passaram a usar um motor próprio em `client/src/scene/vfx/`, com visual cartoon:

- **engine.ts**: `VfxStore` (partículas, fitas, `after`, `every`) por cena. O jogo usa `gameVfx`; a prévia da Forja cria a
  sua.
- **VfxLayer.tsx** desenha a cena:
  - Cada partícula é um quadrado instanciado com a forma desenhada no shader: brilho, fumaça em camadas (duas cores, contorno, se desfaz por ruído), faísca esticada pela velocidade, estrela, onda de choque, explosão estrelada, cristal, folha, gota e orbe.
  - Duas malhas: uma normal (formas sólidas) e uma aditiva (brilho e ondas, sem teste de profundidade para não serem cortadas pelo chão).
  - As fitas (rastros, raios e cortes) são tiras viradas para a câmera, com núcleo branco.
- **recipes.ts** monta os efeitos em camadas:
  - `burst`: clarão, estrela, ondas no ar e no chão, faíscas e os detritos do estilo.
  - `Missile`/`missile`: orbe, auréola, rastro e partículas pelo caminho.
  - Também `area`, `cone`, `beam`, `slash` (meia-lua que varre), `aura`, `bolt` e `Charge` (carga do arco).
  - Cada um dos 11 estilos tem sua paleta e seus detritos: fumaça de fogo que vira fumaça cinza, cristais de gelo, pedras, folhas, gotas, raios recortados, estrelas de luz, fumaça de sombra.
- **Onde é usado:**
  - Prévia da Forja (cada forma dispara a sua receita).
  - Combate no Refúgio e no mundo: corte, magia com o estilo da essência da arma, flecha com rastro, acerto e carga.
- **Lab:** `forge-lab.html?vfx=missil|area|cone|corte|aura|feixe&so=chamas,gelo`, com `&congela=0.15` para parar num instante exato (útil para capturas).

## Barra de habilidades 1–9 (v1.12)

- **Espaços e teclas:** 9 espaços para as habilidades abertas na árvore. Lança com as teclas 1–9 ou tocando no espaço.
- **Montar a barra:**
  - Espaço vazio: abre a escolha. Botão direito ou segurar: tira da barra.
  - Habilidade nova entra sozinha no primeiro espaço livre. Uma que foi tirada não volta sozinha.
  - A barra fica salva neste navegador, por Companion.
- **Recarga:** vale a recarga da habilidade com o desconto dos níveis da árvore, mais a preparação. Aparece como um relógio escurecendo o ícone.
- **Estado compartilhado:** `client/src/ui/skillState.ts` guarda o catálogo, a distribuição de pontos e a barra. A árvore e a barra leem o mesmo estado, e `useSkillSync` roda uma vez no App.
- **No jogo:**
  - O pedido vai por `requestSkill`. O Companion vira para o alvo mais perto, usa a animação da habilidade (ou "lançando magia" quando existe e a habilidade é à distância) e espera um pouco antes de voltar a passear.
  - Investida e salto deslocam o corpo.
  - `runSkill`, em Combat.tsx, mostra o aviso no chão para área, salto e aura, roda a receita de efeito do formato e acerta os alvos dentro da forma: corpo a corpo, cone, linha, círculo, aura e o primeiro alvo no caminho do projétil.
  - Dano: `expectedDamage` × (1 + 15% por nível). A cura aparece em verde.
- **Ainda não tem:** gasto de energia e efeitos de status. Vêm com a batalha.

## Mira pelo mouse e ritmo do ataque (v1.12)

- **Mira no PC:** quando a última interação foi com o mouse (`aim.mouse`, em Combat.tsx), o golpe, a magia, o arco e as habilidades miram no ponto do chão sob o cursor. Área e salto caem nesse ponto, até o alcance. No celular (`scene/touchAim.ts`) o **direcional aponta** e um alvo a até 60° dessa direção puxa a mira; com o direcional solto, vai no alvo mais perto. Vale para todas as armas e habilidades; a investida vai reto para onde o direcional aponta. Até 2027-01-02 o arco mirava para onde a câmera olhava, e por isso atirava sempre para o mesmo lado.
- **Animação do golpe:** acelera para caber no ritmo da arma (`timeScale` = duração × cadência × 1,15, entre 1,3 e 3). O corpo fica preso só até o golpe sair, no máximo 0,75 s.
- **Pedido guardado:** o aperto fica guardado por 0,35 s, então o clique no fim do golpe anterior não se perde.
- **Segurar F ou Espaço:** continua atacando no ritmo da arma.

## Controles, barras, vida dos monstros e campos de treino (v1.13)

- **Controles no PC:**
  - O Companion corre por padrão; Shift faz andar. Vale para teclado e para clique no chão.
  - Espaço pula: custa 15 de stamina e funciona andando.
  - C senta e levanta. Mexer também levanta.
  - Segurar E defende: escudo de luz na frente, anda devagar, corta 75% do dano e gasta 14 de stamina por segundo.
  - F ataca. O botão de ataque só aparece em telas de toque; no celular também há botões de pular, defender e sentar.
- **Barras** (`scene/vitals.ts` e `ui/VitalsHud.tsx`), sob o nome do Companion:
  - **HP:** cai com os golpes das criaturas. Zerou, o Companion desmaia por 4 s e volta com metade.
  - **SP:** gasto pela energia das habilidades da barra 1–9; volta 3 por segundo.
  - **Stamina:** gasta pelo pulo, pelo golpe (6) e pela defesa; volta 28 por segundo depois de 0,7 s.
  - **Vínculo:** % até o próximo nível.
  - Os máximos vêm da tendência de atributos da classe, dos bônus da árvore e do vínculo.
- **Monstros no mundo** (`WorldCreatures.tsx`):
  - Vida no nível deles. O dano passa pela defesa (`mitigate`: 100 de defesa = metade).
  - A barra de vida aparece sobre o nome depois do primeiro golpe. Provocados, vêm brigar (o passivo também).
  - Zerou: explosão no estilo da essência mais uma nuvem de névoa, os itens sorteados aparecem flutuando e o monstro volta em 45 s.
  - Agressivos e territoriais golpeiam o Companion no ritmo da velocidade de ataque.
- **Invocador:**
  - Campos de atributos: vida, ataque, defesa, agilidade, velocidade de movimento e velocidade de ataque (`stats.atkSpeed`).
  - **Árvore de habilidades:** cada habilidade abre num nível e pode depender de outra (`level`, `after`; `creatureSkillsAt`, `pickCreatureSkill(c, r, nível)`).
- **Animações:**
  - `play()` apagava as outras animações pelo nome. "attack" e "attack:faca" são o mesmo clipe, então o próprio golpe se apagava (braços abertos) e às vezes a corrida também (deslizava parado). Agora compara o objeto da animação.
  - A cauda acompanha o deslocamento do quadril (só o balanço fica na física) e tem peso; antes boiava ao correr.
- **Administrador:**
  - **Companions:**
    - Cada pedido mostra "Habilidades e animações": o ataque básico e as habilidades da árvore daquele Companion.
    - Para cada um, escolhe-se qualquer clipe do .GLB, com prévia 3D.
    - Grava em `companion_skill_anims` (o ADM grava, o dono lê). O jogo toca o clipe escolhido (`clip:<nome>` vira uma animação própria, tocada uma vez).
    - Corrigido: os dados dos Companions apareciam em todas as abas.
  - **Forja:** "Campo de treino" escolhe o modelo de qualquer Companion enviado. Ele lança cada habilidade com a animação dele enquanto os números são editados.
  - **Arsenal:**
    - "Campo de treino" mostra o Companion escolhido segurando o item e golpeando em loop (corte, magia ou tiro com carga).
    - A pegada pode ser ajustada só para aquele modelo (`gripByModel[id do Companion]`, `gripFor`); os outros usam a pegada padrão.
    - No envio de .GLB dá para reaproveitar os modelos já enviados para o mesmo tipo de arma.
  - Componente comum: `scene/TrainingModel.tsx`. Lista de modelos: `ui/companionModels.ts` (via `admin.jobs`).
- **Câmera dos campos de treino** (Forja e Arsenal): arrastar gira, roda ou pinça aproxima (OrbitControls, sem deslocar).
- **Pegada no Arsenal:** fica logo abaixo do campo de treino, para ajustar vendo a arma na mão.
- **Tempo de volta do monstro:** no Invocador, em "Onde e quando aparece", `respawn` em segundos (5 s a 1 h; padrão 45 s).
- **Lab:** `forge-lab.html?treino=/arquivo.glb` mostra os dois campos de treino com um modelo local.

## Movimento por código para monstros .GLB sem rig (v1.16)

- **O que é:** `CreatureDef.motion` vale `auto` (pelo corpo: ave flutua, serpente ou aquático rasteja, o resto ginga) ou um estilo fixo:
  - saltitar: pulinhos que amassam ao cair;
  - gingar: balança de um lado para o outro;
  - flutuar: paira e inclina ao voar;
  - rastejar: serpenteia.
- **Como funciona** (`Creature.tsx → proceduralMotion`):
  - O modelo fica num pivô no pé, e cada ação tem um movimento próprio: andar, correr, atacar (recua e avança), levar dano (recua e treme), comemorar (pula girando) e dormir (deitado, respirando).
  - Sem animações, o corpo inteiro se mexe assim e respira parado. Com animações, só as ações que faltam no modelo usam o movimento por código.
- **No Invocador:** o campo "Movimento por código" aparece na seção do modelo. A prévia mostra o resultado trocando a ação.
- **Lab:** `forge-lab.html?semrig=/arquivo.glb&acao=walk|attack|hurt|happy|sleep` mostra os 4 estilos.

## Companion que desliza sem animar (v1.15)

- **Causa:** o objeto do modelo (`snap.visualJob.model`) é recriado a cada atualização vinda do servidor. O `CompanionModel` recarregava por identidade, e o modelo novo começava parado enquanto o estado continuava marcando "run". Então `play('run')` saía cedo e ele deslizava pelo mapa.
- **Correção, em três camadas:**
  - recarrega só quando os endereços dos arquivos mudam (`filesKey`, sem o token da URL);
  - modelo novo zera `act`;
  - `play()` só pula se a animação estiver tocando de verdade (`isRunning`).

## Desmaio, cura e monstros sem coleira (v1.15)

- **Desmaio:** com o HP zerado, a stamina zera e enche em 10 s (`DOWN_SECONDS`). O Companion só levanta com a stamina cheia, com pelo menos metade da vida. No centro da tela aparece "Desmaiou", a contagem e a barra de stamina (`FaintCounter`).
- **Cura:** as habilidades de cura (Bolha, Pólen Curativo…) agora somam no HP (`healCompanion`); antes só mostravam o número.
- **Monstros sem coleira:** quem começou a brigar persegue o Companion para onde for, inclusive para fora do bioma. Só desiste quando ele se afasta 2,5× o alcance de percepção; aí volta para casa mais rápido, recuperando 25% da vida por segundo. Antes ficavam presos a 14 m de casa, parados apanhando no limite. Fugindo, vão no máximo a 20 m.

## Colisão pela base real e sem cauda (v1.15)

- **Colisão dos modelos GLB do bioma:** o raio vem da base de verdade do modelo, pelos vértices perto do chão (90º percentil da distância ao centro).
  - Pedras, marcos e objetos: a base até meia altura, com 92% desse raio.
  - Árvores: só o tronco, abaixo de 15% da altura.
  - Antes era 42% da metade da largura e o Companion entrava nas pedras grandes.
  - O centro do círculo é a média dos vértices da base, e não o meio da caixa (troncos fora do centro), e gira junto com cada cópia.
  - Cada monstro colide com o próprio tamanho (`resolveCollisions(p, raio)`) e é empurrado para fora dos obstáculos em todo quadro, inclusive parado ou recém-nascido.
- **Cauda e asas:** as desenhadas por código ficam desligadas no jogo; só o modelo 3D aparece. O código continua, para testes (`?cauda=`, `?asas=`) e para uma versão futura, como cauda no próprio rig.

## HUD Art Deco, conversa no mundo e dicas das quests (v1.18)

- **HUD** (`client/src/game-hud.css`, a partir do `feature/game-ui-lab`): molduras `.deco` (azul-noite, filete de ouro
  duplo, cantos em colchete e losango no topo, sem imagens), brasão do lugar no topo, relógio do jogo, minimapa redondo
  com bússola. Menu lateral só com ícones em grupos (Companion · Jornada · Bolsa · Ofícios · Sistema), rótulo dourado ao
  passar o mouse; no celular vira uma fileira rolável embaixo. Painéis podem ser minimizados.
- **Forja Primordial**: para Taurinas (classe real, de teste ou linhagem) o menu mostra a Forja, com ícone de bigorna,
  no lugar da Oficina.
- **Conversa no mundo** (`ChatComposer`): a caixa fica no canto de baixo; a fala da pessoa aparece junto dela (v1.19;
  antes ficava sob o balão do Companion e parecia fala dele). O histórico continua na aba Conversa.
- **Dicas das quests** (`questHelp`, forma de alma): a quest da vez aparece sob a placa de nome e a
  aba Quests repete a dica. (v1.19: as respostas prontas saíram; ficou uma dica discreta e uma pergunta curiosa.)
- **Companion "ele"**: `masculinize` troca o que ele fala de si ("estou pronta" → "estou pronto", "Obrigada" →
  "Obrigado") nas falas prontas, no respondedor offline, nas falas curtas e nas respostas da IA; o prompt também pede o
  masculino. Só troca depois de um verbo de estado, para não mexer em "a sopa ficou pronta".
- **Entrada**: "Criar conta e começar" é o botão principal; entrar, experimentar sem conta e jogar offline vêm depois.


## Celular deitado: joystick e atalhos (v1.25)

- Celular em pé: tela "Gire o celular" com **Jogar deitado** (tela cheia + trava em paisagem no Android; no iPhone só
  pede para girar) ou **Continuar em pé** (layout antigo, vale para a sessão).
- Celular deitado (`useTouchLandscape`, classe `.touch-land`): **joystick** que aparece onde o dedo toca na metade
  esquerda (`moveInput.stick`; perto do centro anda, perto da borda corre; câmera como o WASD), botão de **ataque**
  redondo embaixo à direita com as **habilidades em dois arcos** em volta (5 + 4; espaços vazios somem), pular/defender/
  sentar embaixo no meio, **☰** abre o menu numa coluna e o botão de conversa abre a caixa no meio, embaixo. Viagem
  (Companion World/Refúgio) no topo, ao centro. Lembrete de quest e dicas de teclado escondidos.
  Pular e defender que a pessoa não moveu desviam das habilidades arrastadas para cima deles (`hudPos`, `ui/hudLayout.ts`).

### Tela que se adapta (2026-12-31)

- **Celular deitado, três modos** (regra pura e testada em `ui/hudMode.ts`; quem observa o jogo é o `HudModeWatcher`, em
  `ui/AdaptiveHud.tsx`, a cada 200 ms): **passeio** (retrato com a vida, ☰, conversa, mapa, pular e o botão grande),
  **coleta** (perto de um recurso o botão grande vira "Coletar" e abre as formas de coletar; não coleta direto) e **luta**
  (habilidades, defender, SP/ST e a vida do alvo no alto). A luta começa com monstro bravo perto ou ação de combate e
  fica 4 s depois da última. O botão da estrela mostra as habilidades sem monstro (curar-se, treinar).
- O modo vai para `<html data-hud>` e o CSS esconde ou mostra: trocar de modo não redesenha o `App`.
- Sentar, hora e viagem moram no ☰. As posições escolhidas no editor de botões continuam valendo.
- **Janela pequena no computador** (`useCompactWindow`, classe `.compact`: mouse e até 1000 px de largura ou 620 px de
  altura): ficha enxuta, ☰ e conversa em botões (Enter abre e já escreve), 9 habilidades sempre visíveis. Acima disso a
  tela é a de sempre.
- **Cor da interface: vidro suave.** Fundo `#0d1726` a uns 70%, com o mundo aparecendo por trás, filete de ouro fino
  (`.deco` e `--hud-ink` em `game-hud.css`). Nada de azul saturado e fechado em peça nova. A janela grande do mapa fica de
  fora: tem arte própria.

### Modos de câmera (2026-12-31)

- **Livre** (padrão, igual à de sempre), **Aventura** (perto e baixa, vai para trás de quem anda, arrastar também
  inclina) e **Tática** (alta). Ficam em Ajustes → Tela → Câmera; no teclado, **T** troca (V já é o microfone).
- As contas são puras e testadas em `scene/cameraMode.ts`; quem move é o `CameraRig` (`Biome.tsx`). A aventura não gira
  sozinha na luta (`useHudMode`) nem até 1,5 s depois de a pessoa arrastar.
- **Prédio na frente (Áster), nos três modos:** `scene/cameraSolids.ts` lança um raio contra as malhas de verdade, com o BVH
  da colisão, umas 10 vezes por segundo. De cima, a câmera sobe até enxergar; na aventura, chega mais perto antes de subir.
  Debaixo de toldo, visto de cima, fica como está. No mundo aberto não há peça registrada: lá as árvores somem da frente.
- No dev, `window.__cam()` mostra giro, inclinação e se algo tapa a visão.
- `scene/targets.ts` guarda os alvos fora do `Combat.tsx`, para a interface ler sem carregar o 3D.

## Estruturas de Áster (2027-01-01)
A cidade por dentro = o que o ADM pôs no Estúdio + o que o código monta em volta.
- **Plano** (`scene/cityPlan.ts`, `planCity`): decide onde vai cada enfeite, sem 3D. Nada nasce em cima de rua, porta, prédio ou fosso:
  se o ADM mudar um prédio de lugar, o enfeite que atrapalharia some. Testes em `cityPlan.test.ts`.
- **Ruas** (`scene/cityStreets.ts`): anel, quatro avenidas e diagonais. Quem desenha é o próprio chão (`cityGround.ts`); as peças
  `rua-*` do Estúdio não aparecem mais no jogo.
- **Casas** (`CityHouses`): toda peça com o modelo `casa_padrao.glb` continua onde o ADM pôs, mas é desenhada numa leva só, com a cor do
  telhado por cópia, e só as que a câmera vê. Colisão, câmera e sombra de contato seguem a malha, como nos prédios.
- **Enfeites** (`CityDecor`): uma malha fosca e uma que brilha, com a cor no vértice. Obstáculos finos são círculos (`decorColliders`); o pé da
  Torre, o Bar e o Hotel são medidos na malha. A câmera desvia dos toldos.
- **Bar e Hotel**: montados com o modelo da casa. **Para trocar por um modelo próprio, basta pôr a peça no lugar** (até 9 m de `BAR_BUILDING` ou
  `HOTEL_BUILDING`, em `shared/rules/aster.ts`): o montado some sozinho. Marcador esquecido no centro vai para a porta.
- **Painel do Bar** (`ui/BarPanel.tsx`, 2027-01-01): abre na porta (marcador `bar`; o clique vale nas casas e nos toldos, ou no modelo do ADM).
  *Cardápio* = as comidas da Loja de Poções (efeito aos poucos), com o mesmo preço e a mesma ação `pacto.shop.buy`: nada novo no servidor.
  *Rumores* (`ui/barTalk.ts`) = Mercadão de hoje, até três monstros (onde, quando, nível, jeito) e uma dica, iguais para todos até a meia-noite e
  tirados dos dados publicados; fraquezas e itens soltos não entram, são do Bestiário. *Quem está aqui* = a presença, com convite de grupo
  para quem o Companion já conhece.
- **Torre Central**: o pé também é clicável, e o painel abre ao entrar na praça (o espelho d'água fica em volta dela).
- **Destruída**: sem feira, estandartes e flores; cristais apagados, arcos partidos, árvores secas e telhados de fuligem.
- **Peso** (mesma câmera, antes → depois): câmera do jogo 352 → 140 desenhos, 7,6 → 7,1 ms; avenida inteira 1.021 → 167, 11,4 → 10,5 ms;
  cidade vista do alto 1.601 → 181, 12,4 → 12,9 ms. Triângulos sobem de 9 a 19%.

## Animações por papel, campo de treino e iluminação (v1.24)

- **O Administrador → Animações** (`ui/AnimStudio.tsx`): para cada Companion com modelo, a lista de papéis
  (`COMPANION_ANIM_SLOTS` em `shared/rules/anim.ts`: Parado, Andando, Correndo, Sentado, Ataque básico/espada/adaga/maça,
  arco, magia, ataque básico de magia, Ocioso, coletas — chão, picareta, plantas, madeira —, Salto, Desmaiando, Joker
  (comemoração) e Defesa) e, em cada um, qualquer clipe de qualquer .GLB do modelo (automático pelo nome se vazio).
  Grava em `companion_skill_anims` como `"slot:<papel>": "anim:<arquivo>|<clipe>"` (o nome do arquivo evita confundir
  clipes com o mesmo nome, como "Take 001"). Campo de treino com sombra: o papel escolhido (andar/correr em círculo
  com a velocidade casada com o passo), Parado, Andar, Correr e "Simular o jogo". Continua o envio de mais animações.
- **Monstros** na mesma aba (`CREATURE_ANIM_SLOTS`): clipe, automático ou **movimento por código** em cada papel;
  grava em `creatures.data.animMap`.
- **No jogo**: os papéis escolhidos substituem o automático (também para quem vê o Companion no MMO: parado, andar e
  correr vão na presença). Sem "Parado", o Companion fica com o primeiro quadro do andar em vez da pose de braços
  abertos. "Ocioso" toca de vez em quando parado; a coleta usa picareta/plantas/madeira/chão conforme o material; o
  golpe básico com arma mágica usa "Ataque básico magia".
- **Luz**: menos luz de hemisfério e mais sol (mais contraste e volume), sol mais baixo com sombras suaves (PCF soft,
  mapa 2048), luz de preenchimento azulada do lado oposto e tom dourado/lilás perto do nascer e do pôr do sol.

## Quests secretas dão pontos (v1.23)

Cada quest secreta conquistada soma **+1 ponto de habilidade** (árvore; `skillPoints(vínculo, combate, secretas)`) e
cada **10** somam **+10 pontos de Constelação** (`secretBonus` em `shared/rules/secrets.ts`; o servidor conta
`companion_secrets` e passa o bônus para `budget`/`checkAllocation`). A Constelação mostra quantas faltam para os
próximos 10; a árvore mostra o total com o bônus.

## MMO social: encontros, amizade, grupo e troca (v1.22)

Tudo em **docs/MMO_SOCIAL.md** ("O que já está no jogo"). Resumo: quando dois Companions ficam perto no Companion
World, os dois jogos avisam o servidor e ele escreve a conversa entre eles pela IA (balões nos dois, memória para os
dois). O pedido de amizade nasce do Companion; a pessoa aceita ou recusa na aba **Amigos e grupo**. Grupo de até 4:
o Companion convida e aceita sozinho, ou a pessoa convida e aceita. Troca de itens só entre pessoas, com as duas
confirmações e a troca atômica no banco (`trade_execute`).

## MMO fase 1: ver outros Companions (v1.21)

Regras sociais do MMO e as fases em **docs/MMO_SOCIAL.md** (amizade só entre Companions: eles pedem, as pessoas
aceitam; grupo pedido e aceito por Companions ou pessoas; troca de itens só entre pessoas; sem chat entre pessoas).

- **Presença** (`client/src/net/presence.ts`): no Companion World, cada jogo entra no canal de broadcast `mundo` do
  Supabase Realtime e manda ~4×/s a posição, a direção e se está caído (`companionPose`); a ficha (nome, cor, modelo com
  parado/andando/correndo) vai na entrada, a cada 10 s e quando alguém novo aparece. Quem fica 8 s quieto some.
- **Desenho** (`scene/RemoteCompanions.tsx`): até 24 Companions num raio de 70 m, com o modelo e as animações de
  andar/correr pela velocidade, ou uma esfera de luz na cor dele; plaquinha com o nome. Só visual, sem colisão.
- Teste no dev sem servidor: duas abas com `?mundo&eco=a` e `?mundo&eco=b` (BroadcastChannel).
- Canal público na fase 1 (posição falsa só afeta o visual); vira privado com RLS antes das fases sociais.

## Clique para atacar, desmaio com escolha e barra fora do chat (v1.20)

- **Clique no monstro = ataque básico** (com "clique esquerdo anda", o padrão): o alvo sob o cursor é achado pela
  posição na tela (`attackPick.pick` em `Combat.tsx`, vale para o corpo todo e para toque). O Companion vai até ele e
  golpeia até ele cair, até a pessoa mandar andar (clique no chão ou WASD) ou ele se afastar 30 m; só o golpe básico
  (a IA não lança habilidades nessa ordem). Sobre o monstro, a seta vira um alvo girando com uma espadinha
  (`ui/AttackCursor.tsx`) e aparece um alvo dourado no chão; o alvo travado fica vermelho e gira ao contrário.
- **Desmaio**: os monstros se dispersam na hora e voltam para casa (`vitals.faintId`). Terminada a contagem, o Companion
  continua deitado e a tela oferece **Levantar e continuar** (metade da vida) ou **Retornar para o Refúgio** (vida e SP
  cheios; só no mundo). Ao levantar fica 10 s **invencível** (`INVULN_SECONDS`): anel dourado em volta dele, aviso nas
  barras, e nenhum monstro vem brigar por conta própria (só quem for provocado de novo).
- **Barra de habilidades** fica no espaço livre entre a caixa de conversa e a janela aberta (antes ficava por trás do
  chat em telas menores); com janela aberta os espaços encolhem, e abaixo de 1180 px ela some enquanto a janela estiver
  aberta.

## Armas no osso, habilidade carregada e o Companion que escolhe (v1.19)

- **Armas presas ao osso da mão**: `Equipment.tsx` põe o item como filho do osso (`createPortal`). A orientação base vem da pose de bind do SkinnedMesh (`boneInverses` + `bindMatrix`), então a pegada é a mesma em qualquer modelo/animação; a escala do osso é compensada. No Arsenal, "mostrar o ponto do osso" desenha os eixos do encaixe.
- **Shift + 1–9 concentra a habilidade**: enquanto segura, um anel cresce em volta do Companion; ao soltar, o dano é multiplicado por `skillChargeMultiplier(s)` (×1 → ×2, máximo em 2,5 s; abaixo de 0,15 s não conta). Regras em `shared/rules/combat/skills.ts`. Shift sozinho continua andando devagar (o texto de ajuda foi corrigido).
- **Quests de conversa sem formulário**: cor, essência, apelido e primeiro sonho são escolhas DO Companion. Ele puxa uma historinha ("uma luz atravessou as runas… acho que sei minha cor, quer adivinhar?") e, quando a pessoa pergunta ou dá um palpite, conta a escolha dele (`companionPick`, determinístico pelo nome; a essência segue as afinidades da forma). No caminho com IA, vale a cor/essência que a fala do Companion disse. As respostas prontas saíram da caixa de conversa; a aba Quests mostra só uma dica discreta e uma pergunta curiosa.
- **Fala da pessoa fora do Companion**: o balão sobre o Companion mostra só a fala dele (e some quando a pessoa fala, até ele responder); a fala da pessoa aparece junto da caixa de conversa, à direita, marcada "Você".

## Constelação Viva, quest da classe, galeria do ADM e clique para andar (v1.17)

- **Constelação Viva** (atributos distribuíveis): seis atributos (Vitalidade, Força, Magia, Agilidade, Destreza, Espírito),
  uma Ressonância opcional, perfis salvos e troca gratuita aplicada só fora de combate, coleta e oficina. Substitui os
  bônus raciais fixos (viram sugestão inicial) e passa a definir HP/SP/Stamina, potência física e mágica, defesa e
  resistência, velocidades e precisão no jogo. A afinidade da classe virou −10% de SP. Tudo em **docs/CONSTELACAO_VIVA.md**.
- **"Que criatura serei?"**: o Companion sugere uma das cinco linhagens de cada vez ("Que tal eu me parecer um touro?"),
  na ordem que combina com os traços (`classSuggestionOrder`); o "sim" da pessoa conclui a quest
  (`suggestedClass` + `isAffirmative`, também com IA via `assistDiscoveries`). Recusou, vem a próxima.
- **Despertar**: botão fixo "✨ Despertar a primeira forma" enquanto o Companion estiver pronto; no celular a barra de
  abas rola de lado (com 11 abas, Vínculo, Expedição, Oficina e Ajustes saíam da tela).
- **Clicar para andar**: o pedido sai no soltar do clique (ouvido na janela), então um clique novo no meio do caminho
  troca o destino na hora; segurar ~0,3 s faz o Companion seguir o cursor/dedo; arrastar de lado gira a câmera. A ordem
  de clique vale até chegar (a IA não a sobrepõe).
- **Forja só para Taurinas**: a aba Forja do equipamento e as encomendas abertas do quadro só aparecem para Taurinas.
- **O Administrador → Companions**: todos os Companions como ícones redondos (imagem e nome), com busca e filtros. A ficha
  mostra progressão (nível, XP, quests, memórias, combate), coleta (materiais da mochila do Ecos, ferramentas, Lumes,
  peças), identidade, Constelação e, na aba Fábrica, os pedidos de arte (ações `admin.companions` e `admin.companion`).

## Ecos da Terra (v1.16)

Coleta com escolhas no **Vale dos Ecos** (bosque, riacho e afloramento ao norte do Portal). Inclui:

- materiais com propriedades em faixas;
- 2–3 abordagens por recurso;
- a cadeia de descoberta "A Seiva Azul" e o Jardim da Nascente;
- receitas que valorizam propriedades;
- a obra comunitária Ponte do Riacho;
- a Companion coletando por intenção.

Detalhes, o que é simulado e o que está implementado, parâmetros, testes e limitações: **docs/ECOS_DA_TERRA.md**.

## Memórias de Combate, ordens, falas e voz (v1.15)

- **Ela sabe que tem corpo:** depois do despertar, o prompt (`PromptContext.body`) diz que ela não é mais uma esfera de luz e descreve a forma dela. A regra de "não pode sair do Refúgio" deixa de valer.
- **Memórias de Combate / Análise de Partículas** (`shared/rules/bestiary.ts`, tabela `companion_bestiary`, ação `combat.kill`):
  - Cada criatura derrotada solta de 1 a 3 partículas, conforme o nível. Com 3 partículas de uma espécie (`ANALYSIS_TARGET`), a análise fica completa.
  - A ficha se revela em camadas: 1) temperamento e descrição; 2) jeito de lutar e habilidades; 3) fraquezas, resistências, atributos e o que solta.
  - Os marcos 1, 3, 5, 10 e 20 de espécies analisadas formam a quest "Análise de Partículas".
  - O primeiro encontro e a análise completa viram memórias de origem `combat`, que entram no prompt na seção MEMÓRIAS DE COMBATE.
  - A ação tem limite de 40 abates por minuto.
- **Ordens pelo chat ou pela voz** (`shared/rules/commands.ts` → `client/src/scene/brain.ts`):
  - atacar, fugir, parar, ficar em paz;
  - caçar ("mate 10 monstros na Floresta Densa");
  - ir até um lugar ("vá até X e me chame quando chegar"; avisa com notificação do navegador se a aba estiver em segundo plano);
  - coletar (ainda responde que não sabe).
  - A ordem vira ação na hora e, se o ajuste permitir, também vai para a conversa com a IA.
- **Falas** (`shared/rules/barks.ts`): frases curtas, sem IA, para ver uma criatura nova ou conhecida, atacar, apanhar, ficar com pouca vida ("Socorro, me ajuda!"), fugir, derrotar, analisar, responder a ordens e passear. O tom muda com os traços (brincalhona, corajosa, serena) e a frequência segue o ajuste "Quanto ela comenta".
- **XP de vínculo pelo combate** (`combatXp`, config `killXp` 4, `firstKillXp` 15, `analysisXp` 30): cada criatura derrotada dá XP (+1 a cada 3 níveis dela). A primeira vez contra uma espécie e a análise completa dão bônus. Aparece "+N vínculo" sobre a criatura.
- **Multiplicador de XP** (`xpMultiplier`, Admin → Servidor, até 10×): o servidor aplica sobre os valores base (`withXpMultiplier` no `loadConfig`), para conversa, descobertas, memórias e combate. Antes ele só era salvo e não valia.
- **Falas pela IA** (`barks.ts`: `buildBarkBankPrompt`/`buildMomentPrompt`; ação `barks`; `brain.ts`). Ajuste "As falas dela no jogo" = IA (padrão) ou prontas.
  - Estoque: a IA escreve 5 falas por evento (golpe, apanhar, pouca vida, ordens, passeio…) no jeito dela. Fica no navegador, por Companion, e é renovado em lotes quando acaba; as já usadas vão como "evite repetir". Sai na hora, sem esperar a IA no meio da luta.
  - Momento: ver uma criatura nova, a primeira derrota, a análise completa, missão cumprida, chegar num lugar. A fala é escrita na hora com o que ela sabe da criatura (dossiê). Se passar de 4,5 s, sai uma do estoque ou pronta.
  - Freio: 8 pedidos de estoque a cada 10 min e 10 momentos por minuto (eventos `barks.ai`). Offline ou sem IA, usa as frases prontas.
- **IA no mundo** (`CompanionModel`, bloco "cérebro"): a postura vem dos Ajustes (só passeia / se defende / caça). Ela escolhe a ameaça ou a presa, se aproxima, ataca e usa habilidades (`aiCast`), e foge quando a vida cai abaixo do limite.
- **Ajustes** (`client/src/settings.ts`, salvo no navegador):
  - clique esquerdo anda ou ataca (no modo ataque, o clique direito anda);
  - mira do ataque e das habilidades pelo mouse ou no monstro mais perto;
  - postura, limite de fuga, frequência das falas;
  - voz das respostas, envio automático do microfone, números de dano.
- **Voz** (`client/src/ui/voice.ts`): usa o navegador, sem custo. Funciona no Chrome e no Edge; o Firefox não reconhece fala.
  - Ela fala com voz de menina (Companion "ela") ou de menino ("ele"). Sem uma voz masculina pt-BR no aparelho, usa a feminina em tom grave. A voz vem ligada por padrão; os ajustes antigos (v1) migram com ela ligada.
  - Conversa por voz: o 🎙 fica ligado, escuta sem parar e envia cada frase. Ele pausa enquanto ela fala, para não ouvir a própria voz.
  - Segurar V ouve uma frase só.

## Veneno (v1.14)

- **Essência:** `veneno` (violeta `#b45cff`, sombra roxa escura e brilhos lilás). Fica fora do anel de afinidades: forte contra Natureza e Água, fraca contra Terra e Luz. Recebe mais dano de Terra e Luz e menos de Natureza e Água.
- **Estado e efeito:** estado `envenenado` (dano por segundo que acumula até 3 doses) e estilo de efeito `veneno`. O efeito tem nuvem tóxica em duas cores, gotas que pingam e bolhas que sobem e estouram; o rastro do projétil é de bolhas.
- **Habilidades:** Cuspe Tóxico (projétil) e Névoa Venenosa (área, abre no vínculo 3).
- **Outros visuais:** enfeite de bolhas nas gosmas de veneno, ícone 🧪 na barra e acento no prompt de arte.
- **No mundo:** os estados com dano por segundo (`envenenado` e `queimando`) agora funcionam nos monstros (`Target.afflict`). Cada segundo mostra o número na cor do estado e uma nuvem saindo do corpo, e o dano passa pela defesa.
- **Pendência:** para um Companion *descobrir* a essência veneno na conversa, a função `refuge` precisa ser publicada de novo. Ela reconhece as essências pelas palavras (veneno, tóxico, peçonha, ácido…).

## Escala e frente do modelo 3D (v1.12)

- **Medida pelos ossos:** o tamanho do modelo é medido com os ossos aplicados (`Box3.setFromObject(model, true)`). Alguns rigs do Tripo trazem a malha "crua" em outra escala: a Mayuna humana media 2 m crua e 0,98 m de verdade, e ficava com metade do tamanho.
- **Frente do humanoide:** humanoide em pé usa a frente em +Z (convenção do glTF, Tripo e Mixamo). De braços abertos ele é mais largo que fundo, e a regra antiga de quadrúpede o girava 90°, fazendo-o andar de lado.

## Companion 3D e animações (v1.4)

- A Fábrica recebe o **modelo .GLB** e **várias animações .GLB** do mesmo rig (o Tripo exporta uma por arquivo). O tipo vem
  do nome do arquivo (`shared/rules/anim.ts`): parado, andando, correndo, ataque, ferido, desmaiado, feliz, dormindo, pulo,
  comendo; dá para corrigir no painel. `visual_jobs.result = { art, model: {path}, anims: [{path, kind, name}] }`.
- Aprovado, o jogo recebe URLs assinadas e o `CompanionModel` junta os clipes no mesmo esqueleto (cópia com SkeletonUtils),
  descobre a frente pelo osso da cabeça e passeia pela clareira: anda, para, dorme na madrugada, comemora conquistas.
- **Passo sem patinar**: a animação de andar é tocada no lugar e a velocidade de andar vem do deslocamento da raiz por
  segundo (`strideSpeed`). Patas "arrastando" eram o Companion andando mais rápido que o passo da animação.
- Rigs com índice de osso inválido são saneados (não derrubam a cena).

## Criação do personagem (pipeline v1.3)

1. **Contrato de identidade (JSON)** gerado no despertar → fila `visual_jobs` (o jogador nunca vê o JSON).
2. **Imagem de referência**: prompt montado do contrato (`buildArtPrompt`), pose neutra, luz uniforme, fundo cinza-claro
   liso, o que os geradores de imagem→3D leem melhor. O visual anime vem do shader do jogo, não da imagem.
3. **Modelo 3D** a partir da imagem (Tripo ou Meshy), com textura.
4. **Rig + animação**: auto-rig do gerador pelo tipo de corpo. Tripo tem 7 tipos (bípede, quadrúpede, hexápode, octópode,
   ave, serpente, aquático) e presets de animação (andar, parado, correr…); Meshy cobre humanoide e quadrúpede. Mapa inicial:
   pássaro → ave, touro/felino → quadrúpede, serpente → serpente, mística → bípede.
   Sem clipes, o jogo anima por procedimento: respiração, quique, inclinação e ossos/partes nomeadas (cabeça, cauda em
   corrente, membros).
5. **Aprovação na Fábrica** e entrega ao jogo; enquanto isso o Companion aparece como corpo de partículas.

Custo: geração de modelo + rig + 2–3 animações por Companion; pode ser coberto por uma pequena contribuição do jogador.

## Mudanças em relação ao projeto anterior

- **Servidor autoritativo** no lugar do Core local com cristal criptografado: o GDD pede agentes que vivem com o jogador offline e um mundo compartilhado.
- **Extração estruturada** no lugar das regex de grounding: o modelo devolve JSON; `validateDiscovery` decide se a quest conclui.
- **Primeira forma procedural** gerada do contrato de identidade (determinística pelo seed). O despertar nunca depende da geração de imagem; a arte final do Studio entra pela fila `visual_jobs`.
- Reaproveitar depois: Studio de sprites (vira a Fábrica de Companions), Passagem do Vínculo (presentear/transferir), tom de voz da Mayuna.

## Fluxo de um turno de conversa

```
jogador ──► refuge(chat) ──► evento chat.player (imutável)
                     │
                     ├─► LLM: {reply, mood, meaningful, discoveries[], memories[]}
                     │        (falhou? respondedor offline)
                     ├─► applyTurn (shared/rules): valida descobertas, deduplica memórias,
                     │        calcula XP anti-farm, verifica despertar
                     ├─► eventos chat.companion, quest.completed, bond.xp, bond.level
                     ├─► memórias com source_event_ids = [fala do jogador, resposta]
                     └─► snapshot completo ao cliente
```

## Regras do MVP 1 (configuráveis em `game_config.values`)

- Despertar: 7 quests + vínculo nível 5.
- Curva de vínculo sem teto: `limiar(L) = 60 · (L-1)^1.6`.
- XP por mensagem: só se significativa, não repetida (similaridade < 0,8), não elogio genérico; retorno decrescente `8 / (1 + n/25)` no dia.
- Descoberta: +40 uma vez por quest. Memória nova: +4 (máx. 2 por turno).
- "Primeiro laço" exige vínculo ≥ 2.
- Relógio: 8 h reais = 1 dia de jogo.

## Estrutura

```
shared/rules/        regras puras + testes (shared/tests)
supabase/migrations/ schema do MVP 1
supabase/functions/refuge/  Edge Function (rules/ é cópia gerada por `npm run sync:rules`)
client/              Vite + R3F (cena do Refúgio, painéis, modo local)
scripts/e2e-local.mjs jornada completa no navegador (Playwright)
```

## Ritual de criação

Antes do primeiro encontro o jogador informa o próprio nome, o nome e o pronome (ela/ele) do Companion e de 2 a 5 traços
(catálogo portado do projeto antigo, `shared/rules/creation.ts`). Nome e traços concluem "Quem sou eu?" e "O que sinto?";
cor, forma, essência, laço e sonho continuam vindo da conversa. Os traços viram direção de atuação no prompt.
O nome pode ser trocado conversando (evento `identity.renamed`, sem XP).

## Descobertas assistidas

Modelos menores às vezes aceitam algo na fala ("vou ser Aurora!") sem propor a descoberta. `assistDiscoveries` roda o
detector determinístico na mensagem do jogador e só adiciona a proposta se a fala do Companion mencionar o mesmo valor.
`validateDiscovery` continua decidindo.

## Refúgio que cresce (v1.1)

O Refúgio nasce só com o altar e o círculo mágico. `refugeFeatures()` (shared/rules/refuge.ts) decide o que aparece:
lanternas por nível de vínculo, cristais na cor do Companion ("Minha cor"), estantes (vínculo 3/5 ou primeira página do diário),
a peça da essência (água → cachoeira, fogo → braseiro, luz/sombra → claraboia, vento → sinos, raio → orbe, gelo/terra → cristais,
natureza → flores e plantas), ninho com almofadas ("Primeiro laço"), janela para o mundo ("Primeiro sonho") e caldeirão (primeira receita).
Cada peça surge com animação de crescimento; conquistas grandes soltam uma onda de luz do altar.

## Quests secretas, impulso e livro de receitas (v1.1)

- 7 segredos invisíveis no livro de quests, detectados por sinais determinísticos (`shared/rules/secrets.ts`): conversa na madrugada,
  primeira receita, história longa, renomear, primeira página do diário, agradecer de coração, 5 perguntas sobre o Companion.
  Recompensa: +25 de vínculo, item raro e impulso (as próximas 5 mensagens significativas valem o dobro). Tabela `companion_secrets`.
- Receitas: o modelo devolve `recipes` quando a pessoa pede para anotar; `splitIngredient` separa "onde encontrar". Tabela `companion_recipes`.
- "Puxar assunto": após ~80 s de silêncio (até 3x por sessão), ação `muse` gera uma fala espontânea com um gancho de fantasia.

## Conversa (v1.1)

Prompt com o mundo de fantasia, regra explícita de pronomes ("mim" = a pessoa; "você" = o Companion), tratamento da pessoa
(ele/ela/neutro, escolhido na criação), limite de uso do nome/apelido, ganchos de assunto e memórias em terceira pessoa com nomes.
`fixMemorySubject` corrige o sujeito pelos nomes citados e `sameMemory` evita repetições. Groq: espera e tenta de novo em 429.

## Ideias registradas para depois

- Lugares lendários inventados nas conversas (ex.: "Lago da Névoa", "Montanha Lumina", "Floresta de Espelhos") viram pontos do mapa
  e eventos de busca quando o mundo abrir (MVP 2).
- Culinária de verdade: coletar os ingredientes das receitas no mundo e cozinhar no caldeirão (itens estranhos com efeitos).

## Operação

- Grants: `studio_admins` também precisa de `select` para o `service_role` (migração `20261021001500`), senão a Fábrica
  responde "Esta conta não é administradora".
- Grants: este projeto Supabase não concede privilégios automáticos em tabelas novas; o `service_role` recebe grants
  explícitos (migração `20261020173000_mvp1_service_grants.sql`). Sem isso a função falha com 500.
- Publicar a função: `npm run sync:rules && node scripts/bundle-refuge.mjs`. O script gera dois formatos:
  - `dist-fn/refuge/index.js`: um arquivo só, em ASCII.
  - Publicação leve: o código vai em `client/public/fn/refuge.<hash>.js`, servido pelo site em produção. O stub em `dist-fn/refuge-stub/` (`index.js` + `deps.js`) baixa esse arquivo ao iniciar, confere o SHA-256 fixado e o executa.
    - O Supabase não aceita `import` direto desse domínio, por isso o stub baixa o arquivo.
    - Se o arquivo mudar ou sumir, a função não sobe. Por isso cada versão tem nome próprio.
    - Ordem: commit, merge na `main`, esperar o deploy da Vercel e então publicar o stub.
- Formas do Companion: `node scripts/sprite-lab.mjs` com o Vite em `--port 5199` renderiza uma grade com várias espécies (client/sprite-lab.html).
- Teste contra o servidor real: `node scripts/e2e-refuge.mjs "oi" "..."` (cria um convidado descartável; `SETUP='{"name":...}'` usa o ritual).
- Teste no navegador (modo offline): `node scripts/e2e-local.mjs http://localhost:4173/ <pasta>`.

## Pendências

1. ~~Migrações~~, ~~função `refuge`~~, ~~login anônimo~~, ~~variáveis na Vercel~~ (20/10/2026).
2. Auth → URL Configuration: incluir as URLs da Vercel em *Redirect URLs* para os links de confirmação e de nova senha voltarem ao jogo.
3. E-mail: o SMTP padrão do Supabase envia poucos e-mails por hora; para lançar, configurar SMTP próprio.
4. Opcional: `ANTHROPIC_API_KEY` (modelo melhor para conversa e extração) — hoje usa `GROQ_API_KEY`.
5. **IA geral pelo painel (v1.30):** no ADM → Servidor → *IA dos Companions* dá para trocar a API sem republicar:
   Anthropic, Groq, OpenAI, Gemini, OpenRouter, NVIDIA (Nemotron, com o raciocínio desligado para respostas rápidas) ou qualquer uma compatível com OpenAI (endereço próprio), com modelo
   da conversa e modelo das falas curtas, e um botão **Testar**. Fica na tabela `ai_settings` (sem acesso para
   `anon`/`authenticated`; a chave só volta ao navegador como `••••1234`). A função relê a cada 30 s (na hora ao
   salvar). *Padrão do servidor* usa os segredos acima; se a IA escolhida falhar numa chamada, os segredos viram reserva.
5. Captcha no login anônimo antes de abrir ao público.
6. Direção de arte: kit do primeiro bioma (10–15 chunks, ~40 props). Tufo de grama com 100–400 triângulos para encher mais a clareira.

## Animações padrão (Mesh2Motion, v1.31)

- **Companions:** o .GLB do Tripo só precisa do rig (as animações que vierem nele continuam, mas os papéis usam o
  pacote padrão). No Administrador → Animações → **Aplicar o pacote padrão**, o navegador converte a biblioteca humana do
  [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) (165 animações, CC0) para o esqueleto daquele modelo com o
  retarget "swing-twist" deles (MIT, em `client/src/m2m`). Cada papel pode trocar por qualquer clipe da biblioteca e ser
  conferido no campo de treino. Ao salvar, sai um .GLB só de animação (`padrao-m2m-<data>.glb`, ~650 KB para 22 clipes)
  que troca o anterior (`dropAnimsPrefix` no `admin.update`); o jogo liga pelos nomes dos ossos, sem converter nada no celular.
- **Enxuto:** trilhas paradas viram 2 chaves (e somem se repetem a pose de descanso), chaves que a interpolação refaz saem
  (< ~0,3°) e a descrição do .GLB usa um bufferView só e números com 7 dígitos: de 2,2 MB para ~650 KB.
- **Monstros:** o retarget automático é só para humanoides. O monstro vai sem rig para o editor do Mesh2Motion
  (esqueletos de raposa, cavalo, aranha, dragão, pássaro, cobra, tubarão e kaiju), volta com as animações e entra pelo
  Invocador; os papéis se preenchem pelos nomes (`animKind` conhece bite, kick, hit, howl, roar…).
- Lab no dev: `/m2m-lab.html?modelo=…` (converte, grava, reabre e toca num modelo novo) e `/m2m-ui-lab.html` (a aba sem login).
- **Rig no próprio Administrador (v1.32):** o editor do Mesh2Motion (fork MIT) fica em `client/public/rig/` (build de
  `create.html`, sem as prévias em vídeo, os modelos de variação e os arquivos de teste). Duas mudanças no fork:
  `?modelo=<url>` abre o modelo direto e, dentro de um iframe, o Download manda o .GLB para a página-mãe
  (`postMessage` `m2m-export`, mesma origem) em vez de baixar — e pode exportar sem animações. Botão **Fazer o rig aqui**
  no cartão do Companion (Fábrica) e no Invocador (`ui/RigEditor.tsx`): o arquivo riggado substitui o modelo. Companions
  riggados com o esqueleto humano do Mesh2Motion recebem o pacote padrão sem conversão (só rotações; o quadril na altura
  do modelo). Com isso o Tripo só precisa gerar a malha.
- **Esqueleto salvo (v1.33):** o encaixe feito num Companion (ex.: Mayuna) vira o ponto de partida dos próximos rigs.
  Guardado em `game_config.values.rigPresets.human` = { url (world-assets/rig-presets), box (caixa do modelo na pose
  de encaixe), from, at } por "usar este rig como padrão dos próximos" (cartão da Fábrica) ou pela opção "guardar este
  encaixe" no editor. O fork lê `?esqueleto=&tipo=human&caixa=` e, no lugar do molde, carrega esse esqueleto na pose de
  encaixe (`skeleton.pose()`), esticado da caixa salva para a do modelo aberto (mesma altura, pé no mesmo lugar).
- **Rig automático e braços em pose A (v1.34):** `?auto=1` no editor encaixa o esqueleto humano sozinho
  (`CompanionCoreAutoFit.ts` no fork): corta os triângulos da malha em fatias horizontais e acha a virilha (vão entre as
  pernas, tolerando joelhos encostados), a axila (vão entre tronco e braço, mesma altura dos dois lados), as mãos (pontos
  mais de fora), os pés (base e ponta) e o topo; põe as juntas aí e gira o desenho dos dedos para a direção do braço.
  Opção "encaixe automático" no editor do Administrador (ligada por padrão; desliga com o esqueleto salvo).
  O editor agora exporta os ossos na pose de encaixe (antes saía o quadro da prévia que estava tocando).
  O retarget swing-twist supunha braços em pose T (eixo X fixo): em rigs com pose A os braços giravam demais e cruzavam
  na frente (o caso da Lunaya e da Mayuna). Braços e dedos agora tiram a direção da posição real das juntas
  (`Rig.buildItem`), e esqueletos do próprio Mesh2Motion também passam pelo swing-twist (antes copiavam as rotações).

- **v1.35 — Arsenal, tiro com arco, rig automático sem cliques (Companions e monstros) e prompt de monstro.**
  Treino do Arsenal/Forja carrega o pacote padrão e as escolhas da aba Animações. Armas e arco ficam presos no osso da
  mão por um encaixe medido nos próprios ossos (pulso → dedo médio, mindinho → indicador), igual em pose T ou A.
  Tiro com arco: o clipe `Archery` junta Bow Pull Back + Bow Pull Hold + Bow Release (mira em 38–52%, o jogo congela em
  45% enquanto carrega). A corda do arco vai até os dedos da mão que puxa, o arco vira de frente para ela e a flecha
  aparece encaixada; passou da puxada máxima (ao soltar), a corda volta e a flecha some.
  Rig automático: o editor do Mesh2Motion embutido roda sozinho com `?sozinho=<tipo>&auto=1` (escolhe o esqueleto,
  encaixa, liga a pele e devolve o arquivo; avisa o andamento por `m2m-progress`/`m2m-error`). Companion: enviar o
  .GLB sem rig dispara o rig humano; o editor manual e o esqueleto salvo saíram do painel. Monstros: o encaixe dos
  bichos (`CompanionCoreCreatureFit.ts`) compara o modelo com o modelo do próprio molde (caixa, manchas das patas no
  chão, altura da barriga), leva as juntas por trechos retos eixo a eixo, põe cada pata na mancha dela, centraliza as
  juntas na grossura da malha (de lado ao osso) e espelha esquerda/direita. O arquivo volta com todas as animações do
  molde. Testado em cachorro, gato, panda, cavalo, t-rex, lagarto, águia, tubarão e baleia.
  Invocador: escolha do esqueleto (raposa/cavalo, aranha, pássaro, dragão, cobra, peixe, bípede de cauda) e gerador
  de prompt do modelo 3D (imagem de referência → descrição pela IA geral, `admin.ai.describe`; pose que o rig lê bem).
  Nomes de clipe dos bichos: o clipe decide o papel (nadar/rastejar = andar, bater asas/voar = correr) e o clipe com o
  nome exato do papel ganha.

- **v1.36 — Atributos do monstro por nível.** `CreatureDef.growth` (crescimento por nível de cada atributo; padrão +8%
  em vida, ataque e defesa) e `levelStats` (valores fixados à mão num nível). `creatureStatsAt`: o nível 1 e os fixados
  são pontos fixos, linha reta entre eles e crescimento depois do último. No Invocador, a tabela do nível mínimo ao
  máximo (ou 1–60) é editável célula a célula; célula fixada fica destacada e apagar solta.

- **v1.37 — Vale dos Ecos mais simples.** O painel saiu da Bolsa e virou "Vale dos Ecos" na Jornada (menu), com a aba
  Vale (objetivo, mapa, indícios e recursos por perto). Na cena, dentro do vale, fica só um botão pequeno (objetivo e
  mochila) que abre o painel; os indícios não abrem mais sozinhos. O painel do recurso só abre quando a pessoa toca
  num recurso e fecha ao começar a coleta (a coleta da Companion não abre nada); cada abordagem mostra o resumo e os
  detalhes (propriedades, ambiente, risco) ficam em "detalhes".

- **v1.38 — Batalha: monstros usam habilidades; bolsa, peso, elementos e oito espaços.**
  Monstros: no ritmo da velocidade de ataque, sorteiam a próxima habilidade pela frequência entre as abertas no nível
  (`pickCreatureSkill`), com recarga por habilidade e alcance (`reachOf`). `castCreatureSkill` (Combat.tsx) mostra o
  aviso lavanda no chão durante a preparação e só causa dano se o Companion ainda estiver dentro da forma (dá para
  desviar); dano = poder da criatura × (poder da habilidade / 30); habilidade de cura cura a criatura. Atiradoras param
  no alcance da habilidade de distância; medrosas com tiro atiram de longe e só fogem de perto. Sem habilidade possível,
  golpe simples como antes.
  Itens (`equipment.ts`): quatro categorias — **Materiais** (coleta e drops), **Diversos** (comida, poção, chave,
  lembrança), **Equipamentos** e **Armas** — e tipos novos (elmo, armadura, túnica, botas, capa, bracelete; madeira,
  minério, pedra, fibra, erva, gema, essência, parte de monstro; comida, poção, chave, lembrança, outro). Todo item tem
  **peso** (kg; padrão do tipo). Oito espaços: chapéu, acessório 1 e 2, capa, armadura, mão direita, mão esquerda (arma
  secundária de uma mão ou escudo/grimório/orbe), sapatos (`EQUIP_SLOTS`, `slotsFor`, `equip`; os conjuntos salvos com
  os nomes antigos são lidos por `normalizeEquipped`). **Conjuntos de elemento**: peças equipadas do mesmo elemento dão
  bônus com 2, 4 e 6 peças (×1, ×2,5, ×4,5 do bônus base do elemento: fogo dano, terra defesa, vento agilidade…).
  **Peso**: capacidade = 30 + 2×Força + Vitalidade (+15 com mochila); carga = bolsa + peças forjadas + mochila do vale;
  acima da capacidade "pesado" (passo ×0,8, agilidade −10%), acima de 1,5× "sobrecarregado" (×0,55, −25%).
  **Bolsa**: os drops agora são sorteados no servidor (`combat.kill`) e guardados em `companion_inventory` (o nome do
  drop vira o item do Arsenal; nome fora do catálogo vira material avulso). Ações `inventory.discard` (jogar fora; peça
  equipada precisa ser tirada antes) e `inventory.grant` (só ADM, para testar itens do Arsenal). Inventário novo:
  boneco com os oito espaços, resumo (golpe, bônus, conjuntos, carga) e a bolsa por categoria com detalhes e ações.
  Arsenal: itens de todas as categorias, peso, elemento, espaço; "pôr na minha bolsa". Invocador: drops sugerem os itens
  do Arsenal e mostram se o nome casa. Capa e elmo aparecem no corpo; armadura, botas e acessórios só dão atributos.
- **v1.42 — Áster, a Cidade-Farol (fases 1 e 2: mapas, viagem e Estúdio da Cidade).** Regras em `shared/rules/aster.ts`.
  - **Estrada para Áster** (`ASTER_GATE` em `worldgen.ts`): portal fixo no Companion World a noroeste, a ~294 m do
    Portal do Refúgio (o mais longe que dá para andar: o Companion anda até `WORLD_WALK_R` ≈ 301 m em qualquer
    direção). Arco de pedra com o cristal e um feixe alto; chão plano e sem vegetação em volta.
  - **Arredores** (mapa fixo, ~260 m de raio): a cidade vista de fora no centro (muralha raio 70 m; o .GLB grande do
    ADM ou a muralha provisória) com o Cristal Ápice e o feixe; anéis Labirinto Prismático (paredes de pedra clara
    com pilares-espelho), Trincheiras Rúnicas (dois fossos com pedras rúnicas, pontes nas estradas) e Campos
    Cinzentos (crateras e cristais mortos); 4 portões (N/L/S/O) com estradas retas que dividem os 4 setores; o
    portal dourado do sul volta ao Companion World. O brasão mostra "anel · setor".
  - **Cidade** (mapa fixo, raio andável 64 m): o layout publicado na tabela `city_layouts` (migração
    `20261030120000_city_layouts.sql`), com peças .GLB e marcadores (portões, chegada, cristal, loja, forja, bar,
    guilda, escola, NPC). Cada item aparece na cidade normal, na destruída ou nas duas (`visibleIn`). Pisar num
    portão leva ao portão de mesmo nome nos Arredores e vice-versa.
  - **Estúdio da Cidade** (`ui/CityStudio.tsx`, O Administrador → Cidade, `/#/admin/cidade`): biblioteca dos .GLB
    (bucket `world-assets/city/aster/`), vista 3D livre, setas de mover/girar/escalar (W/E/R) com encaixe 0,5 m e
    15°, colisão pela base, duplicar, apagar, desfazer/refazer, marcadores, prévia normal/destruída, e a aba "Vista
    de fora" para encaixar o modelo grande no anel dourado. Rascunho e publicação como nos biomas.
  - **Muralha por trechos** (`buildWall`, `layout.wall`): o ADM escolhe no Estúdio o trecho reto, a torre, o portão
    e, se quiser, versões quebradas; a muralha é montada no raio 70 m com os portões nos pontos cardeais e os
    trechos repartidos por igual (sobrepondo um pouco, sem fresta). O comprimento sai do lado mais longo da caixa do
    modelo (se for o Z, gira 90°), o centro da caixa vai à linha e a base ao chão — o pivô do .GLB não importa. As
    peças ficam marcadas com `wall` e aparecem por dentro e na vista de fora (no lugar da muralha provisória; a
    silhueta provisória do interior some quando houver prédios do ADM). Mudar as opções remonta a muralha inteira.
  - **Fossos e pontes**: água em volta da muralha por fora (`MOAT_OUT`, 71,5–82 m, relevo rebaixado em
    `outskirtsHeight` via `moatBand`) e por dentro (`MOAT_IN`, do portal de dentro, 61 m, até a muralha). Só se
    atravessa pelas pontes (`BRIDGE_DECKS`, piso de 6 m em cada portão, dentro e fora): colisão nas bordas da água e
    nos parapeitos, e o piso tem altura fixa (`decks` em `scene/world.ts`, `layout.wall.bridgeDeck`). O modelo da
    ponte (campo Ponte do Estúdio) estica sozinho para atravessar cada fosso; sem ele, ponte de pedra provisória. O
    Labirinto foi empurrado para fora (anéis a 87/95/103 m) e quem sai da cidade chega depois da ponte
    (`OUT_GATE_ARRIVE`).
  - **Presença em Áster**: o mesmo canal `mundo` do Companion World; cada `hello`/`pose` leva o mapa
    (`world`, `arredores`, `cidade`; sem mapa = versão antiga = `world`). `remotePoses`/`others` só têm quem está no
    mesmo mapa (cena, chat e grupo não mudaram); `farPoses`/`all` guardam os outros mapas para o painel GOD.
    `watchWorld` só observa (o Administrador no Refúgio), pedindo as fichas com a mensagem `ask`.
  - **Teleporte do modo GOD** (aba Teleporte): pedras-guia do Companion World, chegada e portões dos Arredores,
    portões e marcadores da Cidade, coordenadas no mapa atual e os jogadores (com o mapa de cada um). No mesmo
    mapa só move o Companion (`teleport` em `scene/world.ts`); em outro, o App troca de mapa já no ponto.
  - **Mapas** (`ui/WorldMap.tsx` = minimapa e janela de mapa, tecla M; `ui/mapData.ts` = lugares e textos; `ui/mapArt.ts` =
    a conta que leva metros do jogo ao ponto da folha; `ui/mapIcons.tsx` = desenhos): três folhas ilustradas de 1400 × 1000
    em `public/assets/mapas`, uma por aba, com o painel do Companion à esquerda e a lista de lugares à direita. Os nomes,
    ícones, seta e destino são escritos ao vivo por cima, a partir dos marcadores publicados.
    - A arte da cidade e dos arredores veio da criadora: `scripts/limpar-arte-mapa.mjs` tira os letreiros. Ela não segue a
      escala do jogo; `mapArt.ts` a deforma por pontos conhecidos (o teste confere que a folha não dobra). **Mudou um prédio
      de lugar no Estúdio? A plaqueta acompanha, mas o desenho do prédio não**: precisa de arte nova e do ponto em `C`.
    - A folha do Companion World é pintada do terreno de verdade (biomas publicados, trilhas, matas) por
      `scripts/pintar-mapa-mundo.mjs`. **Mudou um bioma do mundo? Rodar de novo.**
    - Marcador a menos de 3 m do Cristal conta como não posicionado e não aparece. Portal do Refúgio e Estrada para Áster
      aparecem sempre; as outras pedras-guia ganham nome quando são descobertas. Tocar num lugar marca o destino (seta na
      borda do minimapa e distância); ele some na chegada. Nome que encosta em outro fica só com o ícone. Cidade destruída:
      a mesma folha, escurecida.
  - Cena: `scene/AsterScene.tsx` (sem luzes pontuais; placas numa camada própria). Testes no jogo: `?aster`,
    `?cidade`, `?destruida`, `?estrada` (Companion World ao lado do portal). Faltam: monstros e cerco (fases 3 e 5),
    os painéis das lojas/escolas (fase 4).
- **v1.45 — Lojas pelo Administrador + layout do Administrador.** Aba **Lojas** (`ShopStudio`) grava
  `game_config.values.shop` (`ShopConfig` em `shared/rules/shop.ts`: entradas com item da loja ou do Arsenal, preço,
  máximo por compra, ativo; no Mercadão também estoque diário global, peso no sorteio, escola e materiais exigidos;
  taxa de revenda e itens por dia). Sem nada salvo vale `DEFAULT_SHOP`. Compra por `entry` (`pacto.shop.buy`), o
  servidor confere com `entryBuyCheck` + `shopListing` (sorteio do dia, Brasília) e grava em `shop_trade` v3 com
  `p_stock` → tabela `shop_stock (day, entry, sold)` (migração `20261101120000_shop_admin.sql`). Cliente lê a
  configuração em `pacto/shopConfig.ts`. Layout do Administrador: cabeçalho fixo (abas + `--admin-head`), estúdios
  com `.studio`/`.studio-side` (lista fixa com rolagem própria) e `.studio-actions` (barra de salvar presa no rodapé);
  o planejador de escolas da Forja abre na área principal.
- **v1.44 — Escolas de Áster (Forja e Veneno).** Regras em `shared/rules/escolas.ts`. Marcador "escola" (Estúdio
  da Cidade) com `school: 'forja' | 'veneno'`; clicar no prédio leva à porta e abre `SchoolPanel` (matrícula grátis,
  guardada em `pacto_profile.schools`). **Escola da Forja**: só Taurinas; é o único lugar com a bancada da Forja
  Primordial, reforja e aceitar encomendas (o painel do Pacto não forja mais; o servidor exige matrícula em
  `pacto.forge.start`, `pacto.item.reforge` e `pacto.order.accept`). **Escola do Veneno**: essência Natureza ou Água;
  bancada `BREWS` (plantas do Vale → consumíveis `loja:<id>`, +1 por preparo se todas as plantas tiverem potência alta)
  via `pacto.school.brew` → `shop_trade(..., p_reason 'escola-preparo')`; ensina Cuspe Tóxico e Névoa Venenosa
  (`schoolSkills`, entram no kit pelo vínculo). **Veneno não é mais essência de Companion**: `COMPANION_ELEMENTS`,
  `companionElement()` e `resolveElement` mapeiam Veneno → Natureza; continua como elemento de monstros e de dano.
  Migração `20261031150000_escolas.sql` (coluna `schools`, Veneno → Natureza nos Companions e na linhagem, `shop_trade`
  com motivo).
- **v1.43 — Lojas de Áster (etapa 1).** Regras em `shared/rules/shop.ts`; a moeda é a mesma do Pacto (Lumes,
  `pacto_profile` + livro-razão `pacto_ledger`).
  - **Marcador "loja"** com o tipo (`shop`: Poções, Equipamentos, Rotação), posto na porta do prédio. Clicar no
    prédio (peça a até 14 m do marcador) ou na placa leva o Companion até a porta; ao chegar abre o modal do
    mercador (`ui/ShopPanel.tsx`, Comprar/Vender). Outro clique de andar cancela.
  - **Estoque fixo:** poções de HP/SP, comidas (HP, SP, stamina; efeito usado na etapa 2) e Machado, Picareta e
    Foice de Colheita simples (ferramenta `faca`), que viram peças do Pacto com durabilidade. A Rotação (estoque
    global diário, limitado e com requisitos) é a etapa 3.
  - **Venda:** materiais da mochila do Vale (raridade × qualidade), drops dos monstros (raridade) e consumíveis da
    loja (40%); descobertas, raros, itens de quest e armas/equipamentos não se vendem.
  - **Servidor:** `pacto.shop.buy`/`pacto.shop.sell` em `supabase/functions/refuge/shop.ts`, gravando numa transação
    só (`shop_trade`, migração `20261031120000_aster_shops.sql`, idempotente pelo request_id). `pacto.shop.grant`:
    Lumes de teste (só ADM, Modo GOD → Poderes). Offline: simulado em `pacto/localPacto.ts`.
  - **Lumes entram** por monstros (intervalo `lumes` no Invocador, +10% por nível acima do 1; padrão 1–3), por
    quest concluída (`QUEST_LUMES` = 40) e pela venda; além de descobertas/obras/encomendas do Pacto.
- **v1.41 — Efeitos do catálogo sem travar a tela.** Medido numa GPU integrada (AMD, Direct3D 11): a primeira vez
  de cada efeito do `threejs-vfx` travava 2–6 s, porque compilar os shaders grandes dele é lento no Windows e o motor
  descartava o efeito (e os shaders) ao terminar. `scene/vfx/catalogueRuntime.js` agora: guarda os efeitos em pool
  por id (`destroy()` entre usos, `dispose()` só ao sair); `warm(ids)` monta uma cópia numa cena que nunca é
  desenhada, simula a vida inteira dela e compila com `compileAsync` em paralelo (desenhar uma cena com shader ainda
  compilando faz o navegador esperar); a cópia fica viva para o programa não ser descartado. No jogo
  (`Combat.tsx`) o motor nasce com a cena e aquece os efeitos das habilidades abertas, **sem as 6 luzes pontuais**
  do pool (`lights={false}`: elas recompilavam o mundo inteiro ao entrar e pesavam em todo material a cada quadro);
  a prévia da Forja continua com luzes. Resultado medido: travadas de 2–6 s viraram 0,1–0,5 s.
- **v1.40 — Árvore de habilidades em constelação, fusões e caminho automático.** `shared/rules/combat/tree.ts`:
  quatro galhos (Essência, Classe, Vínculo e **Fusão**). A Essência traz todas as habilidades publicadas da essência:
  um tronco de **Correntes** (+2% em todas as habilidades da essência por ponto) e cada habilidade saindo dele como um
  galho, com nível (+) e **Foco** (+3% de efeito nela por ponto). Nós que vêm de uma habilidade (essência, forma,
  golpe básico, suprema) abrem no **vínculo exato da Forja** (`node.bond`, `nodeBond`); passivas e fusões usam a
  fileira (vínculo 1, 2, 3, 5, 8, 10, 12, 15). Pré-requisitos
  aceitam pontos mínimos (`needs`, ex.: a fusão "Maré do Dragão" pede 3 em Mesma Sintonia + 2 em Sangue de Dragão +
  2 em Bolha+). As habilidades de fusão são geradas pela essência e classe (`tree.extra`, não ficam na Forja): Elo de
  {essência}, Fúria {classe}, {Maré/Inferno/…} {do Dragão/…} e Despertar Primordial. `planTo` calcula o caminho até um
  nó (pontos em cada pré-requisito) e `applyPlan` aplica; `validateAllocation` confere na ordem de profundidade
  (`nodeDepths`). `skillPowerMult` junta níveis, focos e corrente no multiplicador de dano/cura usado pela barra e pela IA.
  Tela (`ui/SkillTreeGraph.tsx`): galáxia de quatro braços em espiral com nebulosa (as fusões ficam no vão entre os
  braços que unem; as linhas contornam o centro e as que cruzam galhos são pontilhadas), anéis por profundidade e selos
  "x/3" nos requisitos com pontos mínimos; arrastar navega, roda/pinça aproxima (nomes completos só de perto), clique
  mostra o caminho tracejado e o custo, **duplo clique** ou o botão **Conquistar** compra o caminho inteiro — sem
  pontos, avisa quantos faltam. Ids antigos (e1…e5, c1…c5, v1…v5) mantidos: distribuições salvas continuam valendo.
- **v1.39 — Celular: botões, conversa, grupo e Modo GOD.** Botões de ação do celular deitado em arco com folga e editor de
  posição/tamanho nos Ajustes (`ui/hudLayout.ts`, `HudEditor.tsx`; variáveis CSS `--ui-<id>-r/-b`, `--ui-s`; posição salva
  neste navegador). Habilidades disparam ao soltar o dedo (funciona com o joystick em uso). Conversa no celular ganhou o ×.
  `scene/SafeStage.tsx`: se o WebGL cai ou é bloqueado, aviso com "Tentar de novo" em vez de tela escura (e qualidade leve
  na aba). Grupo: botão "Sair do grupo" visível e `social.party.kick` (só o líder). **Modo GOD** (`ui/GodPanel.tsx`,
  `ui/godMode.ts`, `scene/god.ts`): ação `whoami` do servidor diz se a conta é ADM; só então aparece o botão ⚡ no jogo, com
  poderes (vida/SP/stamina cheios, sem recarga, dano ×20), invocar monstros do Invocador perto de você, dar itens do Arsenal
  (`inventory.grant`), trocar o modelo 3D por um da Fábrica (só na aba) e dar habilidades da Forja (valem na barra 1–9).

## Região da função e portais seguros (2026-12-30)

- A função `refuge` é chamada com `?forceFunctionRegion=us-west-2` (`REFUGE` em `client/src/backend/online.ts`): roda ao lado
  do banco. Perto do jogador, cada ida e volta ao banco cruzava o continente (medido do Brasil: 2–3 s contra 0,6–1 s).
  Se o banco mudar de região, mudar ali.
- `spawnBlocked` (`shared/rules/worldgen.ts`): criatura não nasce a menos de 30 m do Portal do Refúgio nem de 45 m da Estrada
  para Áster (`SPAWN_SAFE`), além das trilhas e pedras-guia.
- Parada, a Companion passeia em volta de onde foi deixada e, sem ordem, não persegue monstro a mais de 16 m dali.

## Chão e sombras de Áster (2026-12-31)
- **Chão** (`scene/cityGround.ts`): um material com uma textura de 512 px feita uma vez (calçada, terra, capim e manchas, um desenho
  por canal). As cores saem de `layout.ground`, do Estúdio da Cidade. A praça (19 m) são lajes em anel, desenhadas por conta.
- **Mapa de contato** (`scene/groundContact.ts`): quando as peças param de chegar, uma câmera de cima desenha uma vez a fatia rente ao
  chão e borra. R = sombra ao pé da parede, G = calçada, B = rua (sem capim). Refaz sozinho se uma peça entra ou sai. Peça com colisão ou da
  muralha conta como prédio; sem colisão, como rua; ponte não entra. O Estúdio não registra as peças: lá aparece só o chão.
- **Sol**: `<Sky shadowRange={24} />` na cidade; a sombra anda em passos inteiros do mapa, para a borda não tremer. Sem `shadowRange`
  (Refúgio, mundo, arredores) nada muda. Peças com menos de 30 cm de altura deixam de projetar sombra.
- **Custo** (Radeon integrada, 1366×768, mediana por quadro em 5 pontos, 2 ou 3 rodadas): de 9,2–13,5 ms para 10,3–15,0 ms. Uma vez, ao
  entrar: ~130 ms na textura e 40–90 ms no mapa.
- **Teste:** no dev, `?hora=12` fixa a luz de Áster só na imagem.
