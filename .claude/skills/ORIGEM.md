# De onde vêm as skills desta pasta

| Skill | Origem | Licença |
|---|---|---|
| `companion-conteudo`, `companion-desempenho`, `companion-publicar` | escritas para este projeto | — |
| `threejs-gltf-loading`, `rpg` | [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills), commit `87a50afff22be42be0deb8f60c85fac1189794e4`, copiadas sem alteração | Apache-2.0 (`LICENSE` em cada pasta) |

As externas são só texto (sem scripts) e foram lidas por inteiro antes de entrar. Para atualizar: ler a versão nova
inteira, copiar e trocar o commit acima. Não instalar por comando que baixa e executa direto.

`threejs-gltf-loading` foi escrita para o three r188 e o projeto usa r180: `KTX2Loader` e `DRACOLoader` aqui **precisam** do
caminho dos decodificadores (o padrão automático só existe a partir do r185).
