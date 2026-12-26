# Piloto: a `/library` em GPUI

A mesma tela do piloto em `../desktop`, agora com as telas em Rust: `gpui` puro
mais o [GPUI Kit](https://github.com/longbridge/gpui-kit). **Não é o produto e não
vai para a `dev`**: a branch existe para medir e para mostrar o custo.

```bash
cargo run --release                 # WATCHPILE_URL, padrão http://localhost:3210
cargo test --release
MEASURE_NATIVE=<executável> node ../desktop/measure/run.mjs <Watchpile instalado>
```

O servidor continua sendo o de Node e roda fora do processo, então a medição o
conta à parte. `COVER_FULL_SIZE=1` desliga a redução das capas.

Para ver a tela sem mexer no ponteiro, ou com o computador bloqueado, compile com
`--features driver` e siga <https://gpui-kit.com/docs/driver.md>. Com a tela
bloqueada o app sem driver não desenha, e a medição sai com zero capas.

## O que ficou de fora

O mesmo do piloto em GPUIX: abrir a obra, o `⋯`, o lápis de progresso, adicionar
obra, a sidebar recolhível, o sino, a fileira de chips que se mede. Os textos e
as regras de `domain/` estão copiados à mão, e os tipos da API também: no app de
verdade eles sairiam do `openapi.json`. Os selos continuam sem desfoque, porque o
GPUI não desfoca o que está atrás dentro da janela.
