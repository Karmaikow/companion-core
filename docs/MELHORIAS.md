# Lista de melhorias

Pedidos da criadora do jogo (2026-12-30). Marcar `[x]` ao publicar. "Hoje" foi conferido no código e na cidade publicada.

## Se localizar
- [ ] *(refeito no estilo da referência dela na branch `mapas`, falta aprovar)* **Mapa do mundo**: ficamos perdidos, sem saber onde estamos. *Hoje:* minimapa redondo sem nomes, sem destino e sem os
  lugares importantes (portal, Estrada para Áster).
- [ ] *(idem)* **Mapa da zona de combate** (arredores de Áster). *Hoje:* não existe; o mapa só aparece no Companion World.
- [ ] *(idem)* **Mapa da cidade**, com lojas, escolas e Casa dos Ecos. *Hoje:* não existe. A cidade já tem a posição de cada lugar
  (marcadores), então o mapa pode sair direto dela.

## Tela
- [ ] **Interface menor em tela estreita** (a janela de ~680 px do teste). *Hoje:* a ficha e as duas barras de baixo ocupam
  boa parte da altura.
- [ ] **O mesmo no celular.**
- [ ] **Testar outros modos de câmera.** *Hoje:* um só, de cima, que gira e aproxima. Atrás de prédio ela fica tapada.

## Mundo
- [ ] **Terminar a zona de combate** antes da cidade. *Hoje:* há relevo, fosso e pontes; o que falta está em
  `GUERRA_DE_ASTER.md` (fases A a F, nenhuma marcada).
- [ ] **Terminar as estruturas da cidade.** *Hoje:* muralha, ruas, 23 casas iguais e 8 prédios. O Bar tem marcador e não tem prédio.
- [ ] **Texturas da cidade.** *Hoje:* o chão entre as ruas é uma cor lisa.
- [ ] **Sombras e efeitos de imagem.** *Hoje:* sombra do sol, brilho, vinheta e suavização de bordas. Faltam, por exemplo,
  sombra de contato nos cantos e nuvens passando. Medir o custo (`companion-desempenho`).

## Personagens
- [ ] **Animação de coleta** (farm).
- [ ] **Melhor forma de rig e de criar 3D.** Pesquisar o que há hoje e comparar com o atual (Mesh2Motion na Fábrica,
  `autorig-companions.md`; modelos do Tripo) usando um personagem do jogo.

## Achado em teste
- [ ] Engasgos de até 3,7 s ao trocar de mapa.
- [ ] Teto de derrotas sem luta: conferir a aparição do monstro no servidor (`AUTORIDADE_DO_SERVIDOR.md`, itens 1 e 2).

## Ordem sugerida
1. Os três mapas, num componente só. 2. Interface em tela pequena. 3. Câmera. 4. Imagem (sombras e chão da cidade).
5. Animação de coleta. 6. Pesquisa de rig e 3D, antes de produzir os modelos que faltam. 7. Cidade e zona de combate.
