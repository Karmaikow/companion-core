# Autorig humanoide e animações

O editor Mesh2Motion encaixa o esqueleto e retorna um GLB com pele e ossos. Para Companions, esse arquivo não traz o pacote humano de animações.

Ao concluir o autorig, a Fábrica agora:
1. Abre o GLB riggado e converte o pacote padrão para esse esqueleto.
2. Confere os clipes obrigatórios e verifica movimento ligado à malha em andar/correr.
3. Envia o modelo e o pacote de animações antes de publicar a atualização.
4. Atualiza os 20 papéis em companion_skill_anims, preservando as outras escolhas.
5. Publica o modelo e o pacote na mesma atualização do visual_job, retirando o pacote padrão anterior da lista.

As escolhas e o visual_job ficam em tabelas separadas: as duas gravações não são uma transação única. Se a publicação falhar, a Fábrica tenta restaurar as escolhas anteriores e informa se essa restauração também falhar. Arquivos enviados antes de uma falha podem permanecer no Storage sem publicação; não são apagados automaticamente.

## Recuperar modelos já riggados

Na ficha do Companion na Fábrica, use **Gerar animações deste rig**. O botão reutiliza o GLB atual sem encaixar os ossos novamente, gera o pacote e substitui as referências padrão antigas. Reabra o jogo para recarregar os arquivos. Faça a revisão visual em Animações; poses e pesos de pele ainda podem precisar de ajuste artístico.

O botão **refazer o rig automático** continua disponível para problemas no encaixe dos ossos. Monstros mantêm as animações do próprio molde.

O cache do retargeter na aba Animações é invalidado quando o arquivo do modelo ou do pacote muda, mesmo mantendo o mesmo Companion.

## Cabelo e roupa presos aos braços

O Mesh2Motion liga cada ponto da malha ao osso mais próximo. Cabelo comprido, saia e capa ficavam presos ao braço, à mão ou à perna e esticavam junto. `client/src/m2m/skinFix.ts` solta do membro o ponto longe demais dele (0,12 a 0,17 da distância cabeça–pé), passa para o tronco ou a cabeça pela altura e suaviza só a vizinhança. Só pesos mudam: malha, textura, esqueleto e animações ficam iguais. Corpo sem nada preso errado não muda.

- Rig novo: acontece sozinho, antes de converter as animações.
- Rig já pronto: na Fábrica, **Ferramentas do rig → Soltar cabelo e roupa dos braços**. Se o Companion já está no jogo, o modelo corrigido entra na hora; o arquivo anterior continua no Storage.

Medido na Mayuna, somando os 22 clipes: arestas esticadas mais de 3× caíram de 24.908 para 2.199. O cabelo acompanha a cabeça, sem balanço próprio.

## Bichos: rabo, asa e pelo presos ao membro errado

Quadrúpede, ave, dragão, aranha e kaiju usam `client/src/m2m/creatureSkin.ts`. A distância é medida andando pela superfície do modelo, não em linha reta: um rabo caído encosta na pata, mas pela superfície fica longe dela.

- **Rabo fora dos ossos:** o molde supõe rabo esticado para trás. Se o do modelo cai, as juntas do rabo vão para o meio dele. Só a posição muda (matrizes de encaixe, descanso e trilhas de posição); as rotações dos clipes continuam valendo.
- **Pele:** ponto preso a um membro muito mais longe que outro troca de membro; suaviza só em volta.
- Rig novo: acontece sozinho no `RigEditor`, para Companions e monstros. Rig pronto: Invocador → **soltar rabo e pelo das patas**, conferir na prévia e salvar.

Medido (arestas esticadas mais de 2×, média dos clipes, rabo caído de propósito): raposa 1,89 → 0,17%; cavalo 2,37 → 0,57%; ave 2,45 → 0,75%; dragão 2,66 → 0,73%; kaiju 6,27 → 5,38% (o rabo solta, mas o esqueleto fica desencaixado do corpo). Cobra não muda. Peixe não foi medido.

**Não comprimir** `client/public/rig/animations` nem `rig/rigs`: o editor embutido não abre Meshopt, e o rig de monstro travava até estourar o tempo. O `compress-glb.mjs` pula essas pastas. Pelo mesmo motivo, "refazer o rig" não abre um modelo já comprimido.

## Validação

Testes cobrem clipes obrigatórios, movimento em ossos que influenciam vértices, pesos vazios, trilhas sem vínculo, movimento apenas horizontal removido pelo jogo e isolamento das cópias de clipes. Não substituem a inspeção visual dos GLBs privados nem um teste autenticado de upload.
