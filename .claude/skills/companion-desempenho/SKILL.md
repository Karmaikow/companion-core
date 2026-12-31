---
name: companion-desempenho
description: Diagnostica travadas, fps baixo e uso de memória no 3D do Companion Core (React Three Fiber, WebGL) medindo CPU, placa de vídeo e shaders. Usar quando o jogo travar, engasgar, ficar lento, borrado ou pesado no celular, e antes de adicionar luz, efeito ou modelo ao mundo.
---

# Desempenho do Companion Core

Medir, achar o gargalo, corrigir um só, medir de novo no mesmo carregamento. Repetir 3 vezes ou mais: o clima e a luta mudam o custo.

## Como medir
- O painel do navegador do app roda a ~1 fps, então `requestAnimationFrame` não serve de medida. Pegar o store do R3F
  (`_roots.get(canvas).store.getState()`), usar `setFrameloop('never')` e chamar `advance(t)` quadro a quadro. Devolver
  `'always'` no fim.
- Placa: `EXT_disjoint_timer_query_webgl2` em volta do `advance`. O tempo de relógio mistura CPU e placa e engana.
- Travada: olhar o **pior** quadro e quanto `gl.info.programs.length` cresceu. Shader novo no meio do jogo é a causa mais comum.
  Comparar as `cacheKey` dos programas com o mesmo nome mostra o que mudou.
- Desenhos e triângulos: `gl.info.autoReset = false`, `reset()`, um quadro, ler.
- Chaves: `?dpr=1.25` fixa a resolução; em dev, `window.__dpr` e `window.__noCull`.

## O que já nos custou caro
- **Luz entrando ou saindo** recompila todos os materiais iluminados (quadros de 0,7 a 6 s). Usar `<BudgetLight />`.
- **`compileAsync` não basta** sem `KHR_parallel_shader_compile`: só compila no primeiro desenho. E precisa mirar um render
  target, porque o jogo desenha numa imagem intermediária (ver `catalogueRuntime.js`).
- **Malha instanciada não é cortada por cópia.** Usar `instanceCulling.ts`.
- **`ImageBitmap` não é liberado sozinho.** Passar o modelo por `fitTextures`.
- **Resolução abaixo de 1** no computador borra e serrilha.

## Ainda pesa
Recursos de coleta desenhados por código (centenas de peças soltas), texturas sem compressão de placa (KTX2) e modelos que
compilam na primeira vez que aparecem.

Relatar aparelho, cena, antes e depois, e dizer o que não foi testado num aparelho de verdade.
