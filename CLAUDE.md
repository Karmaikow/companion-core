# Companion Core

ARPG/MMORPG de navegador: React + React Three Fiber (three r180), regras em TypeScript puro, Supabase (Postgres + Edge
Function `refuge`) e Vercel. Responder e escrever textos do jogo, comentários e commits em **português do Brasil**.

## Comandos
- `npm run dev` · `npm test` · `npm run build` (inclui o `tsc`). Rodar teste e build antes de cada commit.
- `npm run conteudo` confere os catálogos publicados (criaturas, itens, habilidades, biomas). Só lê.

## Onde fica cada coisa
- `shared/rules/`: regras puras (dano, loot, missões, coleta). Sem React, sem rede, sem `Math.random` direto: o sorteio entra
  por parâmetro. É o mesmo código no cliente e no servidor.
- `supabase/functions/refuge/`: o servidor. `rules/` ali dentro é **cópia gerada** (`npm run sync:rules`): não editar.
- `client/src/scene/`: 3D · `client/src/net/`: presença e mundo compartilhado · `client/src/ui/`: telas.
- `docs/`: a especificação de cada sistema. **Ler a do sistema antes de mexer e atualizar no mesmo commit.**
  Começar por `ARQUITETURA.md`; rede em `MMO_SOCIAL.md`; coleta em `ECOS_DA_TERRA.md`; confiança em
  `AUTORIDADE_DO_SERVIDOR.md`.

## Regras do projeto
1. **O servidor decide o que vale.** Item, Lumes, XP, loot, troca e missão só mudam na função `refuge`, e o cliente só pede. Todo
   campo que vem do cliente é suspeito: validar tipo, faixa e se bate com o catálogo. Escrita que dá ou tira algo precisa ser
   atômica (função SQL ou `update` com condição) e repetível sem duplicar (`request_id`).
2. **Código crítico (rede, banco, economia): plano e teste primeiro.** Escrever o teste da regra antes da mudança.
3. **Banco:** nunca apagar nem alterar sem a pessoa aprovar aquela mudança. Migração nova só acrescenta.
4. **Aparência:** mudança visual precisa de aprovação. Mostrar antes e depois.
5. **Desempenho:** medir antes e depois. No mundo aberto, luz é `<BudgetLight />`, nunca `<pointLight />`.
6. **Git:** uma branch por assunto e um commit por melhoria. A pessoa faz o merge.

## Skills do projeto (`.claude/skills`)
- `companion-conteudo`: criar ou revisar criatura, loot, item, missão.
- `companion-desempenho`: travada, fps baixo, memória.
- `companion-publicar`: publicar a função `refuge` ou uma migração.
- `threejs-gltf-loading` e `rpg`: referência externa (ver `ORIGEM.md`). Se discordarem deste arquivo, vale este.
