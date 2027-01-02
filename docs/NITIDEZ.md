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
