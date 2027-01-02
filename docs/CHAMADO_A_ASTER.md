# Chamado à Áster: NPCs e Defesa de Áster

NPCs da cidade, dos arredores e do mundo, criados no Administrador (aba **Chamado à Áster**). Lore militar em
`DEFESA_DE_ASTER_DOUTRINA.md` (rev. 1.0); a batalha em `GUERRA_DE_ASTER.md`. Regras: `shared/rules/npcs.ts`.
Tela: `client/src/ui/NpcStudio.tsx`.

## A ficha
Nome, raça, título, quem é, **pergunta especial** (abre a história com amizade), missões, modelo 3D, falas soltas,
conversa com respostas, ações, reação ao jogador, relações com outros NPCs e área.
Militares têm a mais: divisão, patente, arma, escudo, habilidades da Forja, função na batalha, anel, setor, nível, recuo
e gritos. Trocar a divisão já sugere o anel e a função da doutrina.

## Decisões
- **Conversa em árvore escrita, não IA ao vivo.** Não gasta cota por jogador, funciona sem IA, e uma missão nunca abre ou
  deixa de abrir por causa de uma resposta inventada. A IA pode ajudar o ADM a *escrever* a conversa (etapa 5).
- **Sem servidor para simular.** Quem está à vista sai do relógio e do clima, iguais para todos (`npcHereUntil`).
  Uma visita começa quando hora e clima batem e dura os minutos marcados, mesmo que a chuva pare antes.
- **Amizade, conversa e missão valem só no servidor** quando entrarem no jogo: o cliente manda a resposta escolhida, e o
  servidor confere a árvore publicada.
- **Modelo sem rig**, como na Fábrica: esqueleto humano + pacote de animações, guardados em `world-assets/npcs/<slug>/`.

## No jogo
- Rotina em `shared/rules/npcLife.ts`: o tempo de cada NPC é cortado em trechos (ir até um ponto, fazer uma ação), e tudo
  sai do nome dele e do relógio. Todos os jogadores veem o mesmo destino; o desvio de parede é de cada aparelho.
- Cena em `client/src/scene/Npcs.tsx` (cidade, arredores e mundo). No mundo, X e Z contam da pedra-guia da região.
  Sem modelo 3D, não aparece. Até 150 por vez, os mais perto.
- **Dois jeitos de desenhar.** Os 8 mais perto (até 12 m) têm o corpo completo (`walkerBody.ts`, o mesmo dos outros
  jogadores), com sombra, nome e cumprimento. Os outros são **tropa** (`crowd.ts`): de cada modelo sai uma malha de ~1.800
  triângulos e uma textura com os ossos de cada animação, e a placa desenha todas as cópias de uma vez. Serve também para
  os monstros da guerra.
- Conversa em `client/src/ui/NpcTalk.tsx`: por enquanto só texto, com amizade zero. Resposta que abre missão avisa que
  ela ainda não está aberta (etapa 4).
- Medido na prévia, cópias da Mayuna (18 mil triângulos) na praça, custo por quadro (código + placa): 0 = 11 a 13 ms,
  20 = 13, 60 = 14, **150 = 17**. Antes da tropa, 20 custavam 17 a 19. O ganho depende de haver poucos modelos
  diferentes: cada modelo é um desenho a mais. Paradas raras de ~1 s na prévia, com 20 ou com 150, sem conta longa do
  código no momento: causa não achada.

## Modelos 3D

- O .GLB do Tripo vem pesado (Cavaleiro Pesado: 670 mil triângulos, 20 MB). Antes da aba:
  `node scripts/emagrecer-modelo.mjs entrada.glb saida.glb 20000` (arma: 3000). Sai sem compressão, porque o editor de rig
  não abre arquivo comprimido. Personagem de mãos vazias, em T; arma em arquivo separado.
- Armadura com saia, em T: o editor tomava o vão entre as placas pela axila e punha os ombros na cintura. O jogo confere o
  encaixe (`client/src/m2m/armorFit.ts`) e, se errou, acerta as juntas e manda ligar a pele de novo (`ui/RigEditor.tsx`).
- De braços abertos o corpo é mais largo que alto e era tomado por bicho (andava de lado): `facingYaw` olha as mãos.
- Braços para baixo com saia larga (Guarda): a axila é o vão mais comprido, e a saia ao lado das mãos é devolvida ao corpo
  (`bodyBesideArms`), senão esticava a cada golpe.
- **O que ele leva** (`gear`, regras em `NPC_GEAR`): arma, escudo e mochila, um .GLB por lugar (mão direita, mão esquerda,
  costas), com tamanho, onde a mão segura e "virar de ponta-cabeça" (as espadas do Tripo vêm com a ponta para baixo). Entram
  no esqueleto (`scene/npcGear.ts`), então a tropa de longe também aparece armada. Medido: 150 NPCs de 5 modelos, 17 a 19 ms
  por quadro armados e 15 ms sem arma (cidade vazia: 12).
- Encaixes conferidos: Guarda espada 0,72 e escudo 0,5; Arqueiro arco 0,8; Engenheiro
  machado 0,62 (segura 0,33) e mochila 0,36; Cavaleiro Pesado marreta 0,7 (segura 0,55, senão tapa o rosto).
- **Posição de carregar** (`scene/gearPose.ts`): parado, andando e correndo, cada tipo tem uma posição em relação ao corpo, com um
  pouco do balanço da mão: arco de pé com a flecha para a frente, escudo de pé virado para fora, cajado quase na vertical com o
  pé no chão, espada e martelo com a ponta para a frente e para fora. Antes o item girava com o punho (o arco deitava e o cajado
  entrava no peito). No golpe, espada, martelo e machado seguem o punho. Vira mais uma faixa de cada animação, calculada uma vez
  por modelo (~10 ms) e guardada; por quadro não custa nada a mais. A inclinação da aba (`tilt`) vale um terço nas armas da mão
  direita fora do golpe. A mochila acompanha só 45% do giro do peito: o osso gira mais que as costas e ela subia no
  ombro na corrida.
- Falta: a arma ainda não muda o golpe no mundo (não há combate de NPC); na prévia da aba o Golpe já segue a arma.

## Doutrina × jogo
- Os três anéis já existem no mapa com os mesmos nomes: Campos Cinzentos, Trincheiras Rúnicas e Labirinto Prismático
  (`aster.ts`). Falta construir neles: postos de vigia, plataformas de artilharia, marcos rúnicos, quartéis.
- Alerta 0 a V (`alertLevel`) sai da guerra que já está nas regras: Suspeita = Fúria acima da metade; Alerta = guerra
  anunciada; Cerco = em andamento; Ruptura = portão caído; Último Farol = cristal abaixo de 25%.
- Derrota da guerra: **só o cristal a zero** (decidido em 2027-01-01).

| Divisão | Anel | Função na batalha |
|---|---|---|
| Guarda | Cidade e portões | segura o portão e chama os monstros para si |
| Infantaria Pesada | Trincheiras | fica na frente dos feridos |
| Patrulheiros (arqueiros) | Labirinto | avisam da horda antes, atiram e recuam |
| Artilharia | Trincheiras | dano em área de longe, indefesa de perto |
| Guardiões Arcanos | Labirinto | barreira: o portão ou o cristal leva menos dano |
| Engenharia | Trincheiras | devolve vida a portões e torres, não ataca |
| Cavalaria | Campos, na frente | corre para o portão mais fraco |
| Cavalaria Pesada | Trincheiras | investida que derruba, demora a repetir |

### Vida e comportamento (`shared/rules/npcBattle.ts`, proposta de 2027-01-01)
- **HP** sai da divisão, do nível (+8% cada) e da patente (+6% cada); a ficha pode fixar um valor (`military.hp`, 0 = automático).
- **Ninguém controla NPC um a um:** cada um age pela função da ficha (tabela acima) e pela **ordem geral** (Defender, Avançar,
  Recuar), pensada para ser do Marechal na guerra.
- **Ferido** (`retreatAt`) recua para dentro, recupera 4% por segundo e volta com 70%. Com a cidade invadida, ninguém recua.
- **HP zero = caído**, fora daquela luta; não morre.
- Monstros: brigam com quem está perto (o Guarda atrai), batem no portão e, com ele no chão, vão ao cristal.
- Barreira: 30% a menos de dano no portão por guardião, até 60%. Conserto: 0,6% da vida do portão por segundo por engenheiro.
- **Campo de treino** (Administrador → Defesa de Áster): a batalha só na tela de quem abriu, sem gravar. 15 NPCs contra 3
  hordas de 12, 15 e 18 costuma dar vitória com alguns caídos; a partir de 20 por horda a cidade perde. A horda usa
  Booh, Tobbyas e Baby Ashey, porque os Fendidos ainda não têm modelo 3D.
- Falta para a guerra de verdade: os quatro portões no mapa dos arredores, os jogadores na luta, a vida compartilhada no
  servidor e as habilidades da Forja (`skills`), que a batalha ainda não usa.

### Formação (pedido de Didi, 2027-01-02)
De fora para dentro: **cavalaria** (8,6 m do portão), **infantaria** (6,8), **guarda** (5,2), **arqueiros** (3,4) e **magos** (1,7).
Engenheiros ficam espalhados, junto das máquinas, e vão ao portão para consertar. Engenheiro e mago recuam para trás da muralha
quando um monstro chega a 4,2 m; arqueiro cede terreno e segue atirando de dentro. O arco alcança 15 m (eram 11), porque agora atira
de trás. Medido (tropa de 15, 3 hordas, 5 lutas): vence todas com 15 monstros na primeira horda e perde com 20; com máquinas vence
20; com o Alto Comando vence 40 e perde com 50.

### Alto Comando (GDD "As Cinco Lendas" v0.2)
Fichas prontas em `docs/npcs/alto-comando.json` (conferidas por teste); entram no banco pelo Administrador. Lore, falas e
segredos são proposta do GDD. **A origem do Aurelion não se resolve:** nem a resposta secreta dele confirma nada.

| Quem | Setor | Função | Aura (`COMMAND_AURAS`) |
|---|---|---|---|
| Aurelion, Grande Marechal | todos | protege aliados | Farol Inabalável, 13 m: +15% de golpe, -10% de dano, cura 0,6%/s |
| Eryndor, feérico | Norte | barreira, magia de gelo | Vigília de Inverno, 8 m: monstros 30% mais lentos |
| Brakkor, taurino | Sul | segura o portão | Pele de Montanha, 8 m: aliados levam 15% menos dano |
| Tavius, leporino | Leste | monta e conserta | Mãos Ligeiras, 9 m: obra 30% e máquinas 15% mais rápidas |
| Shiori, kitsune | Oeste | atira de longe | Vento do Horizonte, 8 m: golpes 20% mais rápidos |

- Só Comandante e Marechal têm aura (`military.aura`). Desenho em `client/src/scene/CommandAura.tsx`, sem luz de verdade.
- No Alto Comando o alcance vem da arma: arco 15 m, magia 10 m, corpo a corpo 2 m.
- Nível 11 para os comandantes e 14 para o Marechal. Medido (tropa de 15, 3 hordas, 5 lutas): com os cinco, vence todas com 40
  monstros na primeira horda e perde todas com 60; sem eles, já perdia com 20. Com nível 20 nada chegava ao portão.
- Encaixes: Aurelion espada 0,62 (segura 0,12, inclina 25) e escudo 0,6; Brakkor martelo 0,72 (0,45); Tavius chave 0,6 (0,25).
- O GDD dá um machado ao Brakkor, mas o modelo é um martelo: vale o modelo até decidir. O arquivo `Comandante_Leste` é a Shiori.
- **Caudas da Shiori** (`shared/rules/tails.ts`, `scene/foxTails.ts`): começa cada guerra com uma e ganha outras, até nove, enquanto
  está de pé; a nona chega com 85% da guerra (na de 38 min, uma nova a cada ~4 min). Caída, para de ganhar. Cada cauda além da
  primeira dá +4% de ataque (proposta). O arquivo tem UMA cauda (item `cauda` da ficha, preso no quadril); o jogo cria as outras num
  leque, num desenho só, e o balanço é feito na placa. No campo de treino o ritmo segue a duração da luta. Na cidade aparece uma.
  Falta ligar à guerra de verdade, quando o servidor mandar o estado dela (`tailsAt` já recebe o tempo).
- Arco da Raposa Ilusória e cauda: `client/public/assets/npcs/shiori-*.glb` (Tripo; 290 e 90 KB). A corda do arco é desenhada à parte.
- Falta: as habilidades e supremas de cada um e as missões pessoais.

### Máquinas
Torretas rúnicas montadas pelos engenheiros: ver `ENGENHARIA_DE_ASTER.md`.

Patentes: Recruta, Soldado, Cabo, Sargento, Tenente (propostas), Capitão, Comandante de Setor e Marechal (da doutrina).

## Etapas
- [x] 1. Regras, aba no Administrador, rig humano para NPC
- [x] 2. Tabela `npcs` no banco (aplicada em 2027-01-01) e `npcs` no `/api/catalog`
- [x] 3. NPCs no jogo: aparecem, andam, falam no balão, conversam entre si e abrem a conversa no clique
- [ ] 4. Conversa no jogo, amizade e missões dadas por NPC (servidor: ação nova, teste primeiro)
- [ ] 5. IA ajudando o ADM a escrever falas e conversas
- [ ] 6. Batalha: [x] as 8 funções, HP e campo de treino · [ ] no mapa dos arredores
- [ ] 7. Construções dos anéis e Alto Comando
