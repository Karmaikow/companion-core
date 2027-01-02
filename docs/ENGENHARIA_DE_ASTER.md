# Engenharia de Áster: máquinas procedurais

Resumo de trabalho do GDD "Corpo de Engenheiros de Áster" v1.0 (proposta, 2027-01-01): **o jogador fornece os recursos, os
engenheiros constroem a solução.** Fantasia medieval rúnica: metal trabalhado, cristal e runa acesa, sem cara de steampunk.

## O que já existe
- **Regras:** `shared/rules/machines.ts` (peças, peso, preço, semente) e `npcBattle.ts` (encomenda, obra, tiro, sucata).
- **Desenho:** `client/src/scene/machineBody.ts`, todo por código. Pronta, a máquina vira 4 malhas (corpo e runas, da base e da cabeça).
- **Onde:** campo de treino (Administrador → Chamado à Áster → Defesa de Áster). Materiais de mentira, nada é gravado.
- **Família:** torreta rúnica. 2 chassis, 2 bases, 6 módulos (3 armas e 3 extras), 3 acabamentos e 2 comportamentos: o MVP do GDD.

| Encomenda | O que faz |
|---|---|
| Lança-runas | muitos tiros leves |
| Canhão de impacto | golpe em área, recarga lenta |
| Emissor de gelo | pouco dano, deixa a horda pela metade da velocidade |

## Regras
- **Função + semente recriam a máquina** (`loadMachine`): é só isso que se guarda. Campo mexido à mão é ignorado.
- **A base limita o peso:** fixa 10, patas 7. Patas articuladas dão uns passos atrás do alvo; a fixa aguenta mais.
- **Materiais são itens que já existem:** Pedra de Ferro, Minério de Cobre e Cristal Safira.
- **Obra no campo:** 6 s + o peso, por engenheiro; dois montam no dobro da velocidade, e comandante vale por dois. Sem engenheiro
  de pé, para. A obra já pode ser atacada. Até 3 máquinas de pé.
- **Engenheiro:** obra primeiro, depois o portão, depois máquina avariada (2% por segundo).
- **Recuperação:** inteira devolve tudo; danificada, 60%; destruída, um quarto e nenhum cristal.
- Medido (15 NPCs, 3 hordas, 6 lutas): com 20 monstros na primeira horda a tropa perdia todas e, com 3 máquinas, venceu 5 de 6.

## Falta
- No jogo de verdade: entregar materiais do inventário e guardar máquinas. É economia, então é ação da função `refuge`, com
  teste primeiro, e tabela nova só com aprovação.
- Autômato auxiliar e aranha reparadora; depois reconhecimento e golem.
- Energia, graus de material, progressão em 5 estágios, ordens de Tavius e a suprema "Exército de Uma Lebre".

## Decisões em aberto (do GDD)
Estoque próprio ou da campanha · engenheiro segue o jogador ou fica no posto · a máquina expira por tempo, energia ou ambos ·
quantas por jogador · projetos salvos · Tavius jogável, companheiro ou apoio.
