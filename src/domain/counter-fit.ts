/**
 * Qual forma o número do contador da CARTA ganha — 07/12/2026, decisão do dono.
 *
 * ── O defeito ───────────────────────────────────────────────────────────────
 * Na carta de 133px sobram ~57px entre o `−` e o `+`, e `1094 / 1094` em mono
 * de 11px ocupa ~73. O número era `flex-1` sem `min-w-0`, então a largura
 * mínima dele era a do texto, e o flex espremia os dois botões a ~20px. **Alvo
 * não encolhe pra conteúdo caber**: os botões viraram `shrink-0`, e quem cede
 * é o número.
 *
 * ── As três formas ──────────────────────────────────────────────────────────
 * - `normal` — `1094 / 1094` em 11px, como sempre foi.
 * - `compact` — sem os espaços em volta da barra e em 10px (`1094/1094`, ~54px).
 *   Só quando a normal não cabe.
 * - `clipped` — nem a compacta cabe: ela corta com reticências e o valor
 *   inteiro vai pro `title`. Último recurso, pra número enorme.
 *
 * ── Por que as larguras vêm de fora, e por que não oscila ───────────────────
 * Contar caracteres seria estimar com fonte do sistema e carta elástica
 * (design system, seção 8: *affordance se mede, não se estima* — o precedente
 * é o `More` da descrição de `/piles/:id`). Então as larguras se leem do DOM, e
 * o que mora aqui é só a comparação.
 *
 * As duas larguras de texto são INTRÍNSECAS — lidas de medidores invisíveis de
 * cada forma, que não dependem do que esta função decide mostrar —, e a
 * largura disponível é a da fenda entre os botões, que é `flex-1 min-w-0` e
 * por isso também não depende do conteúdo. Medir a forma VISÍVEL faria o
 * número caber como compacto, voltar ao normal, deixar de caber, e assim por
 * diante; com as três entradas independentes da saída, redimensionar cruza
 * cada limiar uma vez só.
 */

export type CounterForm = 'normal' | 'compact' | 'clipped'

export type CounterFit = {
  /** Largura natural da forma normal, em pixel. */
  normal: number
  /** Largura natural da forma compacta, em pixel. */
  compact: number
  /** Largura da fenda entre os dois botões, em pixel. */
  available: number
}

export function counterForm({
  normal,
  compact,
  available,
}: CounterFit): CounterForm {
  /**
   * Sem medida — o primeiro render antes do layout, ou um ambiente sem layout
   * nenhum — a forma é a normal. É a que sempre existiu, e a que serve a quase
   * toda obra.
   */
  if (available <= 0) {
    return 'normal'
  }
  if (normal <= available) {
    return 'normal'
  }
  if (compact <= available) {
    return 'compact'
  }
  return 'clipped'
}
