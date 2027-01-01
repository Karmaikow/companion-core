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
| Patrulheiros | Campos | avisam da horda antes, atiram e recuam |
| Artilharia | Trincheiras | dano em área de longe, indefesa de perto |
| Guardiões Arcanos | Labirinto | barreira: o portão ou o cristal leva menos dano |
| Engenharia | Trincheiras | devolve vida a portões e torres, não ataca |
| Cavalaria | Labirinto | corre para o portão mais fraco |
| Cavalaria Pesada | Trincheiras | investida que derruba, demora a repetir |

Patentes: Recruta, Soldado, Cabo, Sargento, Tenente (propostas), Capitão, Comandante de Setor e Marechal (da doutrina).

## Etapas
- [x] 1. Regras, aba no Administrador, rig humano para NPC
- [ ] 2. Tabela `npcs` no banco (`20270101150000_npcs.sql`, **ainda não aplicada**) e `npcs` no `/api/catalog`
- [ ] 3. NPCs no jogo: aparecem, andam, falam no balão, conversam entre si; medir com 20 na cidade
- [ ] 4. Conversa no jogo, amizade e missões dadas por NPC (servidor: ação nova, teste primeiro)
- [ ] 5. IA ajudando o ADM a escrever falas e conversas
- [ ] 6. Batalha: as 8 funções, começando na guerra de treino
- [ ] 7. Construções dos anéis e Alto Comando
