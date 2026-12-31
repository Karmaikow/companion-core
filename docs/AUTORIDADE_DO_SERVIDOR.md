# Autoridade do servidor

Quem decide cada coisa hoje, conferido no código em 2026-12-30. Atualizar quando uma ação mudar.

## Já é do servidor
| Sistema | Como |
|---|---|
| Sorteio de loot, Lumes e cristais | `actCombatKill` sorteia na função, com `crypto` |
| Monstro e nível de uma derrota | `checkKillClaim`: o monstro precisa existir e o nível fica na faixa dele (o ADM invoca em qualquer nível) |
| Abrir e esvaziar baú | gravação com condição: dois abrindo juntos, só um leva |
| Coleta | ferramenta, tempo mínimo, abundância e mochila conferidos; gravação atômica por `request_id` |
| Reconstrução de Áster | função SQL com `request_id` |
| Itens de teste (`inventory.grant`) e telas do ADM | só administrador |

## O servidor ainda acredita no cliente
| # | O que | Efeito possível | Correção |
|---|---|---|---|
| 1 | **Derrota de monstro** (`combat.kill`): o servidor não sabe se a luta aconteceu | pedir loot, Lumes, XP e progresso de missão sem lutar, até 40 vezes por minuto, sempre com o monstro mais valioso | exigir a aparição (`spawn`): existe naquele ponto, para aquele horário, e não caiu há menos que `respawn` |
| 2 | **Baú sem derrota** (`loot: 'only'`): teto separado, também 40 por minuto | baús à vontade | a mesma aparição do item 1 vale para os dois: um baú por aparição |
| 3 | **Posição** (baú, coleta): vem no próprio pedido | "estar perto" de qualquer lugar | guardar a última posição e limitar a velocidade entre pedidos |
| 4 | **Dano e vida dos monstros**: simulados pelo jogador dono e transmitidos pelo canal público | dano falso na tela dos outros | canal privado com RLS; a solução completa é o servidor de simulação (`ARQUITETURA.md`) |

Ordem sugerida: 1 com 2, depois 3. O item 4 depende de servidor pago.

## Antes de criar uma ação nova
- O que acontece se alguém chamar isto 1.000 vezes, fora do jogo?
- Algum número do pedido vira recompensa? Então ele precisa sair do banco ou do catálogo.
- Repetir o mesmo pedido duplica algo?
- Dois jogadores ao mesmo tempo: quem ganha, e o outro recebe uma resposta clara?
