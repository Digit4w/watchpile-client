# Piloto: a `/library` em GPUIX

Teste para decidir se o app desktop sai do Electron. **Não é o produto e não vai
para a `dev`**: a branch existe para medir e para mostrar o custo de reescrever.

O GPUIX desenha React com o GPUI, a biblioteca do editor Zed, sem Chromium. O
piloto importa `hooks/`, `services/`, `domain/`, `lib/` e a copy de `../src` sem
alterar uma linha, e reescreve só o desenho.

```bash
bun install && node build.mjs          # aqui em desktop/, depois do install do client
WATCHPILE_URL=http://hermes.local:3210 node --expose-gc dist/main.mjs
node measure/run.mjs [caminho do Watchpile instalado]
```

`measure/run.mjs` compara com o app Electron instalado, usando uma biblioteca
inventada numa pasta temporária. O banco de verdade não é lido.

## O que ficou de fora

Abrir a obra, o `⋯`, o lápis de progresso, adicionar obra, trocar o status pela
carta, a sidebar recolhível, o sino, a fileira de chips que se mede e a memória
do modo de exibição. O campo de senha mostra o que se digita (o GPUIX 0.11 não
tem outro), e os selos de vidro não têm desfoque.
