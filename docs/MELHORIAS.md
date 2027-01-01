# Lista de melhorias

Pedidos da criadora do jogo (2026-12-30). Marcar `[x]` ao publicar. "Hoje" foi conferido no código e na cidade publicada.

## Se localizar
- [x] **Mapa do mundo**, **da zona de combate** (arredores) e **da cidade**: folhas ilustradas, com nomes, destino, distância e
  a posição do Companion (2026-12-31). Falta ver num celular de verdade. Para mais nitidez: arte sem letreiros e maior.

## Tela
- [x] **Interface menor em tela estreita** (2026-12-31): na janela pequena a ficha
  encolhe, menu e conversa viram botões e as 9 habilidades cabem inteiras.
- [x] **O mesmo no celular** (2026-12-31; falta ver num celular de verdade): passeando sobra pouca coisa
  na tela, perto de um recurso o botão grande vira "Coletar" e na luta aparecem habilidades e a vida do alvo.
- [x] **Outros modos de câmera** (2026-12-31; falta ver na luta e num celular de verdade): livre, aventura e
  tática (Ajustes → Tela, ou T), e a câmera desvia dos prédios da cidade. Na livre, rente a algumas casas,
  a visão ainda pode ficar tapada por instantes. Depois de jogar, decidir se ficam os três ou um só.

## Mundo
- [ ] **Terminar a zona de combate** antes da cidade. *Hoje:* há relevo, fosso e pontes; o que falta está em
  `GUERRA_DE_ASTER.md` (fases A a F, nenhuma marcada).
- [x] **Terminar as estruturas da cidade** (2027-01-01, branch `cidade-estruturas`): ruas calçadas, pé da Torre com espelho d'água, arcos,
  lampiões de cristal, canteiros, feirinha, casas de telhados variados, Bar e Hotel. Ver "Estruturas de Áster" em
  `ARQUITETURA.md`. O Bar tem painel (branch `painel-bar`). Falta: painel do Hotel e da Guilda (hoje são só os prédios) e ver num celular de verdade.
- [ ] **Texturas da cidade.** Chão da cidade feito (2026-12-31): calçada em volta dos prédios, terra com capim e
  praça de lajes. O chão dos arredores continua liso.
- [ ] **Sombras e efeitos de imagem.** Feito na cidade (2026-12-31): sombra de contato ao pé dos prédios e sombra do sol até 24 m
  (eram 16). Falta: nuvens passando, e a sombra de contato nos outros mapas.

## Personagens
- [x] **Animação de coleta** (2026-12-31, branch `animacao-coleta`): golpe, som, lascas e tremor do recurso no mesmo instante;
  ferramenta presa certo na mão; o material voa até a Companion. Ver "O golpe da coleta" em `ECOS_DA_TERRA.md`.
- [x] **Melhor forma de rig e de criar 3D** (2026-12-31, branch `rig-pele`): continua malha do gerador + Mesh2Motion, agora com
  conserto da pele (cabelo e roupa presos aos braços). Ver `autorig-companions.md`. Vale também para os
  bichos (rabo, asa, pelo). A Mayuna, o MVP e os dois Tobbyas Von já usam o modelo corrigido.

## Achado em teste
- [ ] Engasgos de até 3,7 s ao trocar de mapa.
- [ ] Teto de derrotas sem luta: conferir a aparição do monstro no servidor (`AUTORIDADE_DO_SERVIDOR.md`, itens 1 e 2).

## Ordem sugerida
1. ~~Os três mapas~~ (feito). 2. Interface em tela pequena. 3. Câmera. 4. Imagem (sombras e chão da cidade).
5. Animação de coleta. 6. Pesquisa de rig e 3D, antes de produzir os modelos que faltam. 7. Cidade e zona de combate.
