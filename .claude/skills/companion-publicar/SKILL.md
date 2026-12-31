---
name: companion-publicar
description: Publica com segurança a Edge Function refuge ou uma migração do Supabase do Companion Core, na ordem certa e com volta. Usar quando mudar supabase/functions/refuge, shared/rules usado pelo servidor ou supabase/migrations, ou quando pedirem para publicar a função.
---

# Publicar o servidor

O site publica sozinho no merge da main. A função `refuge` e o banco **não**: são manuais e precisam do sim da pessoa.

A função publicada é um stub que baixa `https://companion-core-two.vercel.app/fn/refuge.<hash>.js` e confere o SHA-256.

## Ordem
1. Teste e build passando. `npm run bundle:fn`.
2. **Conferir `git status client/public/fn/`.** O script guarda as 3 versões mais novas pela data do arquivo; num clone ou
   worktree novo todas têm a mesma data e ele pode apagar a que está em uso. Ver o hash publicado (`get_edge_function`) e
   restaurar com `git checkout -- client/public/fn/refuge.<hash em uso>.js`.
3. Commit com o arquivo novo **e** o que está em uso. Push. A pessoa faz o merge.
4. Esperar a Vercel servir o arquivo novo (HTTP 200 e SHA-256 igual).
5. Com o sim da pessoa: aplicar a migração, se houver, e só depois publicar o stub. Função nova sem a migração quebra.
6. Conferir: abrir o jogo, fazer uma ação do sistema que mudou e olhar os registros da função.

## Voltar atrás
Publicar o stub apontando para o hash anterior, que continua no site. Migração que só acrescenta pode ficar.

Listar no pedido de aprovação **tudo** que a função leva junto: qualquer regra da main ainda não publicada vai também.
