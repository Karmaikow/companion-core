# Nitidez e resolução

O 3D é desenhado com N pixels por ponto da tela (`dpr`) e o navegador estica o resto. Código: `client/src/scene/AdaptiveResolution.tsx`
(quanto desenhar) e `client/src/scene/PostFx.tsx` (brilho, vinheta, tom e suavização, iguais nas três cenas).

## Faixas
| Aparelho | Piso | Teto |
|---|---|---|
| Computador | 1 | 1,75 ou o da tela |
| Computador, qualidade leve | 0,6 | 1 |
| Toque (celular, tablet) | 1,3 | 2, até 1,6 milhão de pixels |
| Toque, qualidade leve | 1,2 | 1,75, até 1,2 milhão de pixels |

A qualidade leve entra em celular com até 6 núcleos ou depois de o 3D cair naquela aba (`SafeStage.tsx`).

## Por que o celular mudou (2027-01-02)
Fotos de um celular de 2576×1159 (920×414 pontos, 2,8 pixels por ponto) mostravam cada ponto do 3D com ~4 pixels da tela: a
qualidade leve ia de 0,6 a 1. Medido numa AMD integrada, 920×414, tempo da placa por quadro:

| Cena | 0,6 | 1,2 | 1,3 | 1,75 |
|---|---|---|---|---|
| Refúgio | 1,7 ms | 3,7 ms | 4,1 ms | 6,1 ms |
| Cidade | 1,8 ms | — | — | 5,2 ms |

Na cidade a 1,75, SMAA médio no toque custa 5,2 ms contra 6,9 ms do ULTRA (o computador segue no ULTRA).

## Ajuste automático (`nextResolution`)
- Baixa depois de duas janelas seguidas (~1,5 s) abaixo de 42 quadros; sobe acima de 50.
- Se baixar não der 8% a mais de quadros, o limite não é a placa (economia de bateria a 30, processador): volta à nitidez de
  antes e fica 45 s sem tentar.

## Conferir num aparelho
- **Monitor de FPS**: modo GOD → Poderes (fica ligado neste aparelho), ou `?medir` no endereço sem ser Administrador. Mostra FPS,
  o quadro mais lento, a resolução e a qualidade (`scene/perfMeter.ts`, `ui/FpsMeter.tsx`).
- `?dpr=1.5` fixa a resolução. `?q=low` / `?q=high` força a qualidade.
- Só em desenvolvimento: `?toque` finge um aparelho de toque.

## Habilidades pesadas no toque (2027-01-02)
Os efeitos do catálogo (`vendor/threejs-vfx`) calculam ruído simplex várias vezes por pixel. No toque, `snoise` lê um cubo
pronto de 64³ (`core/fastNoise.js`: mesmo simplex, outros gradientes, repete a cada 12 unidades; 0,5 MB, ~50 ms para montar no
computador). Só nos materiais que usam `sharedUniforms`; o computador segue com o cálculo. Medido na AMD integrada, 1480×828, ms
de placa a mais que o efeito custa:

| Efeito | Calculado | Pronto |
|---|---|---|
| Prisão de Bolhas | 7,1 a 15,9 | 2,6 a 4,4 |
| `brinelock` | 1 a 2,9 | 0,6 a 1,1 |
| `hourglass` | 7,4 | 0,9 |
| `pistondrive` | 4,7 a 10,9 | 1,6 |
| `rime` | 4,9 a 8,4 | 4,1 |

`?ruido=cheio` volta ao cálculo no toque; `?ruido=pronto` liga no computador.

## Voltar ao jogo depois de minimizar (2027-01-02)
O Android pode limpar a placa com o navegador minimizado. Texturas em canvas guardadas na placa voltavam pretas: agora são
criadas com `willReadFrequently` (memória comum). Perder a placa minimizado, ou até 5 s depois de voltar, não derruba mais a
qualidade para leve (`wasAway`, `SafeStage.tsx`). Não foi possível repetir o preto no computador: conferir num celular.
