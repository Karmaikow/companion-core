---
name: companion-conteudo
description: Cria ou revisa conteúdo do Companion Core (criaturas, tabelas de loot, itens, missões, habilidades) no formato do jogo e confere se nada aponta para algo que não existe. Usar quando pedirem monstro novo, drop, missão, item, balanceamento de loot ou quando um drop ou uma missão não funciona.
---

# Conteúdo do Companion Core

O conteúdo publicado mora no banco (tabelas `creatures`, `items`, `skills`, `biomes`) e é editado no Admin. O código em
`shared/rules` traz os padrões de fábrica e a limpeza de cada formato.

## Passos
1. Ler o formato no código, não de memória: `CreatureDef` e `sanitizeCreature` (`creatures.ts`), `ItemDef` e `sanitizeItem`
   (`equipment.ts`), `MissionDef` e `sanitizeMission` (`missions.ts`), habilidades em `combat/skills.ts`.
2. Rodar `npm run conteudo` para ver os nomes que existem e os problemas de hoje.
3. Montar o conteúdo e passar pela função `sanitize…`. Ela corrige valores em silêncio: comparar a saída com a entrada. O que
   mudou estava fora da faixa.
4. Conferir as ligações: drop → item, habilidade da criatura → habilidade publicada, bioma da criatura → bioma publicado,
   objetivo de missão → criatura ou material que existe.
5. Loot: calcular o ganho médio por derrota (`chance × (min + max) / 2`) e comparar com criaturas do mesmo nível.
6. Entregar para a pessoa publicar no Admin. **Gravar no banco só com aprovação explícita daquela mudança.**
7. Depois de publicado, esperar ~5 min (cache do catálogo) e rodar `npm run conteudo` de novo.

## Cuidados
- O drop é ligado ao item pelo **nome ou slug** (`findItem`). Nome digitado diferente vira material solto, sem erro.
- `slug` é a identidade: trocar quebra bestiário, bolsa e missões de quem já joga. Mudar só o nome.
- Item sem `tier` é T1 de propósito.
- Dois conteúdos com o mesmo `vfx.catalogue` ficam com o mesmo visual.
