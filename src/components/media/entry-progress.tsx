import { useLayoutEffect, useRef, useState } from 'react'
import { type CounterForm, counterForm } from '@/domain/counter-fit'
import type { Entry } from '@/domain/media'
import { showsCounter } from '@/domain/shows-counter'
import { useAddProgress } from '@/hooks/mutations/entries/use-add-progress'
import { useCountsProgress } from '@/hooks/queries/media-types/use-counts-progress'
import { useCompactViewport } from '@/hooks/use-compact-viewport'
import { appCopy } from '@/lib/copy'
import { StatusButton } from './status-button'

/**
 * As três formas do contador, e os dois eixos que as separam: o TAMANHO do
 * alvo e a LARGURA do número.
 *
 * - `card` — carta de pôster: alvo de 28px e contador elástico, que toma a
 *   folga entre os dois botões. Ali a caixa tem largura fixa e o número pode
 *   dançar dentro dela.
 * - `row` — linha de lista: 44px no toque, 28 no ponteiro, contador de largura
 *   mínima.
 * - `row-dense` — linha da lista compacta: alvo de 28px sempre, contador de
 *   largura mínima.
 *
 * A largura mínima existe por causa da LISTA, não da carta: em duzentas linhas
 * "1 / 1" e "364 / ?" dariam larguras diferentes, e a coluna Progress deixaria
 * de ser uma coluna.
 */
type ProgressVariant = 'card' | 'row' | 'row-dense'

type EntryProgressProps = {
  entry: Entry
  variant?: ProgressVariant
  /**
   * A linha já mostra o status em outro lugar — a coluna `Status` das listas.
   *
   * **Quando ela mostra, esta peça não põe o status aqui: fica VAZIA.** Sem
   * isso a linha diz a mesma palavra duas vezes (decisão do dono, 07/09/2026,
   * olhando a tela), e a primeira tentativa de conserto foi apagar a coluna de
   * leitura — que é pior, porque a peça de status ficava no lugar cujo cabeçalho
   * diz `Progress`.
   *
   * **A régua: o status mora na coluna de status.** A carta e o widget de lista
   * não têm uma, e por isso continuam ganhando o CONTROLE aqui — é o único
   * status que aquela linha tem.
   *
   * ── E ela precisa saber a LARGURA, o que só apareceu em 10/09/2026 ────────
   * A coluna `Status` é `hidden md:block`, então abaixo de 768px ela **não
   * existe** — e `statusInRow` continuava verdadeiro, deixando a linha de um
   * filme no celular com o vão vazio e **nada em lugar nenhum**. A afirmação
   * "a linha já mostra o status" era sobre o VIZINHO, e o vizinho some por
   * breakpoint.
   *
   * Quem passa `statusInRow` passa também a resposta de `useCompactViewport`,
   * e a peça decide: no estreito ela desenha o controle, porque ali o único
   * lugar é este. *A parte de uma justificativa que envelhece é a que fala do
   * vizinho* — aqui o vizinho não envelheceu, ele só não está sempre lá.
   */
  statusInRow?: boolean
}

/**
 * Contador + / −. Progresso é número, nunca barra (design system, seção 2), em
 * `tabular-nums` pro dígito não dançar ao incrementar.
 *
 * Desfazer é uma escrita como qualquer outra — delta negativo, evento novo no
 * log (brief, 3.11) —, então o botão `−` não é um "cancelar" local.
 *
 * Alvo de toque de 44px no celular e 28px no ponteiro: a seção 9 fixa ≥44px
 * como não negociável, mas isso é sobre toque; 44px numa linha de lista com
 * mouse destrói a densidade que a seção 1 chama de feature.
 *
 * **`card` fura essa regra, e isso está em aberto.** Na carta de pôster não
 * há como cumprir os 44px: a carta tem 133px de largura, e dois alvos de 44
 * mais o contador não cabem — "1094 / ?" já ocupa o resto sozinho. O mockup
 * desenhou 24px ali; aqui são 28, o mesmo do ponteiro. A saída de verdade
 * provavelmente não é encolher o botão e sim tirar o +/− da carta no toque,
 * mas isso é decisão da seção 9 do design system, não deste componente.
 *
 * `row-dense` fura a mesma regra pelo mesmo motivo e com menos desculpa: ali a
 * linha tem 44px de altura no celular e os botões têm 28. É o EM ABERTO #7 do
 * mockup de `/library`, e a decisão é da mesma seção 9.
 */
/**
 * `+` e `−` desenhados, não digitados — mas com a geometria do SF, medida.
 *
 * ── Por que não é texto ─────────────────────────────────────────────────────
 * Como texto, o centro da tinta caía 0,83px abaixo do centro do botão: a tinta
 * se alinha pelo eixo matemático da fonte, não pela caixa de linha, e nenhum
 * `items-center` conserta isso. E o desvio depende da fonte resolvida — a
 * família é `ui-sans-serif`, que muda em cada SO, e o design system ainda não
 * escolheu uma. Traço próprio fica centrado em qualquer máquina.
 *
 * ── Por que é ESTA geometria ────────────────────────────────────────────────
 * Medido no canvas a 100px, onde o hinting não distorce (`measureText`, tinta
 * real e não a caixa de linha):
 *
 *   +   0,4956em de largura   0,4834em de altura
 *   −   0,4834em de largura   0,0791em de espessura
 *
 * Só que a proporção tirada de 100px sai ~0,3px curta quando aplicada a 14px:
 * o hinting muda o desenho nos tamanhos pequenos. Como é em 14 e 16px que isto
 * aparece, os números abaixo vêm da medição NO TAMANHO REAL:
 *
 *   +   7,23 × 7,37px      −   7,05 × 1,11px      (a 14px)
 *
 * O viewBox é 1000 = 1em, então os números são a medida dividida pelos 14px e
 * multiplicada por mil; `size` é o tamanho da fonte que o glifo substituiu.
 *
 * **`strokeLinecap="butt"`, e é isto que estava errado na primeira versão.**
 * Com ponta arredondada a barra ganha meia espessura em cada extremidade e
 * engorda nas pontas; o SF desenha retângulos de canto reto, e a diferença de
 * leitura é grande num glifo de 7px.
 */
const BARRA = 79.3
const ARM_H = 516.4 / 2
const ARM_V = 526.4 / 2
const MINUS = 503.6 / 2

function Glyph({ sign, size }: { sign: 'plus' | 'minus'; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1000 1000"
      fill="none"
      stroke="currentColor"
      strokeWidth={BARRA}
      strokeLinecap="butt"
      aria-hidden="true"
    >
      {sign === 'plus' && <path d={`M500 ${500 - ARM_V}V${500 + ARM_V}`} />}
      <path
        d={
          sign === 'plus'
            ? `M${500 - ARM_H} 500H${500 + ARM_H}`
            : `M${500 - MINUS} 500H${500 + MINUS}`
        }
      />
    </svg>
  )
}

/**
 * O vão que sobra quando a obra não tem o que contar E a linha já mostra o
 * status. As larguras são as do CONTADOR que não foi desenhado — a mesma conta
 * de `status-button.tsx`: 44+4+80+4+44 no toque, 28+4+80+4+28 no ponteiro.
 */
const EMPTY: Record<ProgressVariant, string> = {
  card: 'block h-7 w-full',
  row: 'block h-11 w-44 shrink-0 sm:h-7 sm:w-36',
  // Desde 10/09/2026 a compacta tem o mesmo alvo de toque da outra lista, então
  // o vão dela acompanha: uma largura que não bate com o contador que não foi
  // desenhado faz a coluna vizinha andar exatamente na linha sem contador.
  'row-dense': 'block h-11 w-44 shrink-0 sm:h-7 sm:w-36',
}

/**
 * `shrink-0` desde 07/12/2026: na carta mais estreita `1094 / 1094` não cabia
 * entre os dois, e o flex os espremia a ~20px. **Alvo não encolhe pra conteúdo
 * caber** — quem cede é o número (`CardCounter`, abaixo). Só a carta usa esta
 * classe, então as linhas não mudam.
 */
const PEQUENO =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-muted transition-colors duration-[var(--motion-micro)] ease-chrome hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-[var(--opacity-disabled)]'

/**
 * O alvo da lista COMPACTA — 10/09/2026, decisão do dono, e é o resto que a #8
 * deixou.
 *
 * Ela fechou com *o alvo muda com o BREAKPOINT* e trocou o `⋯` das linhas por
 * `h-11 w-11 sm:size-8`; o `+`/`−` da lista compacta ficou em 28px, **ao lado
 * de um `⋯` de 44 na mesma linha**. Dois alvos vizinhos com tamanhos decididos
 * por critérios diferentes é exatamente o que aquela decisão veio tirar —
 * *critério de alvo se herda do VIZINHO, não do princípio*.
 *
 * `sm:size-7` e não `sm:size-8`: no ponteiro ele volta ao que era, porque é ali
 * que a densidade da lista compacta é a feature. O que muda é só o toque.
 */
const PEQUENO_TOQUE =
  'flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors duration-[var(--motion-micro)] ease-chrome hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-[var(--opacity-disabled)] sm:size-7'

/**
 * **Esta é a peça que decide, e é de propósito que sejam os cinco chamadores a
 * não saber** (07/09/2026, decisão do dono).
 *
 * `widget-content`, as duas listas de `/library`, `pile-entry-list` e
 * `entry-card` pedem "o acompanhamento desta obra"; qual forma ele tem é
 * pergunta do TIPO, e o tipo chega aqui pelo slug que a obra carrega. Pôr o
 * `if` nos cinco seria cinco cópias da mesma regra, e a sexta tela nasceria
 * errada.
 *
 * **São DUAS perguntas, e basta uma dizer que não** (`domain/shows-counter.ts`):
 * o TIPO não conta — filme —, ou a OBRA tem uma unidade só. Nos dois casos o
 * STATUS ocupa o lugar do contador: ele é o progresso ali, e um toque abre os
 * cinco. A variante casa com a do contador que ela substitui, e é assim que a
 * coluna `Progress` continua sendo uma coluna numa lista de tipo misto.
 */
export function EntryProgress({
  entry,
  variant = 'row',
  statusInRow = false,
}: EntryProgressProps) {
  const addProgress = useAddProgress(entry.id)
  const countsProgress = useCountsProgress()
  /**
   * A coluna `Status` só existe a partir de `md`. Abaixo disso, o único lugar
   * da linha é este — e ceder o lugar a um vizinho que não está lá deixava a
   * obra sem status nenhum no celular.
   */
  const compact = useCompactViewport()

  const typeCounts = countsProgress(entry.mediaType)
  if (typeCounts === null) {
    return null
  }
  if (!showsCounter({ typeCounts, total: entry.total })) {
    // A célula continua ocupando a mesma largura, senão as colunas de todas as
    // outras linhas andam — a régua da vigésima leva do design system.
    return statusInRow && !compact ? (
      <span className={EMPTY[variant]} aria-hidden="true" />
    ) : (
      <StatusButton entry={entry} variant={variant} />
    )
  }

  const atFloor = entry.progress <= 0
  const atCeiling = entry.total !== null && entry.progress >= entry.total

  const button =
    variant === 'row'
      ? 'flex h-11 w-11 items-center justify-center rounded-sm text-faint transition-colors duration-[var(--motion-micro)] ease-chrome hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-[var(--opacity-disabled)] sm:h-7 sm:w-7'
      : variant === 'row-dense'
        ? PEQUENO_TOQUE
        : PEQUENO

  const glyph = variant === 'row' ? 16 : 14

  const total = entry.total ?? appCopy.progress.unknownTotal

  return (
    <div
      className={`flex shrink-0 items-center ${variant === 'card' ? 'gap-0.5' : 'gap-1'}`}
    >
      <button
        type="button"
        aria-label={appCopy.progress.decrease}
        className={button}
        disabled={atFloor || addProgress.isPending}
        onClick={() => addProgress.mutate({ delta: -1 })}
      >
        <Glyph sign="minus" size={glyph} />
      </button>
      {variant === 'card' ? (
        <CardCounter progress={entry.progress} total={total} />
      ) : (
        <p className="min-w-20 whitespace-nowrap text-center font-mono text-xs tabular-nums">
          {entry.progress} / {total}
        </p>
      )}
      <button
        type="button"
        aria-label={appCopy.progress.increase}
        className={button}
        disabled={atCeiling || addProgress.isPending}
        onClick={() => addProgress.mutate({ delta: 1 })}
      >
        <Glyph sign="plus" size={glyph} />
      </button>
    </div>
  )
}

/**
 * O número da CARTA, que escolhe entre três formas MEDINDO (07/12/2026,
 * decisão do dono; a regra pura e o porquê estão em `domain/counter-fit.ts`).
 *
 * ── Como mede sem oscilar ───────────────────────────────────────────────────
 * Dois medidores invisíveis — a forma normal e a compacta — moram dentro da
 * fenda, em `absolute`, então não ocupam lugar no fluxo e a largura deles é a
 * natural do texto, seja qual for a forma que está à vista. A fenda é
 * `flex-1 min-w-0`: a largura dela é o que sobra entre os botões, e também não
 * depende do conteúdo. Nenhuma das três medidas muda com a decisão, então
 * decidir de novo dá a mesma resposta — medir a forma VISÍVEL faria a compacta
 * caber, voltar à normal, deixar de caber, e assim por diante.
 *
 * `useLayoutEffect` mede antes da pintura, e o número novo de um `+` já chega
 * na forma certa. `ResizeObserver` na fenda acompanha a carta mudando de
 * largura — janela, sidebar, resize de widget —, e nos medidores acompanha a
 * fonte carregando.
 *
 * ── O que o leitor de tela ouve ─────────────────────────────────────────────
 * Os medidores são `aria-hidden`. A forma compacta tira só os espaços em volta
 * da barra, e a cortada corta por CSS: o texto no DOM continua inteiro, e o
 * `title` o devolve a quem usa o ponteiro.
 */
const FORM: Record<CounterForm, string> = {
  normal: 'whitespace-nowrap text-[11px]',
  compact: 'whitespace-nowrap text-[10px]',
  // `truncate` já é `overflow-hidden text-ellipsis whitespace-nowrap`.
  clipped: 'truncate text-[10px]',
}

function CardCounter({
  progress,
  total,
}: {
  progress: number
  total: number | string
}) {
  const slotRef = useRef<HTMLDivElement>(null)
  const normalRef = useRef<HTMLSpanElement>(null)
  const compactRef = useRef<HTMLSpanElement>(null)
  const [form, setForm] = useState<CounterForm>('normal')

  const full = `${progress} / ${total}`
  const short = `${progress}/${total}`

  // biome-ignore lint/correctness/useExhaustiveDependencies: o texto muda a largura dos medidores, ver acima
  useLayoutEffect(() => {
    const slot = slotRef.current
    const normal = normalRef.current
    const compact = compactRef.current
    if (!slot || !normal || !compact) {
      return
    }

    const measure = () => {
      setForm(
        counterForm({
          normal: normal.getBoundingClientRect().width,
          compact: compact.getBoundingClientRect().width,
          available: slot.getBoundingClientRect().width,
        }),
      )
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(slot)
    observer.observe(normal)
    observer.observe(compact)
    return () => observer.disconnect()
  }, [full, short])

  const measurer =
    'pointer-events-none invisible absolute top-0 left-0 whitespace-nowrap font-mono tabular-nums'

  return (
    <div ref={slotRef} className="relative min-w-0 flex-1 overflow-hidden">
      <span
        ref={normalRef}
        aria-hidden="true"
        className={`${measurer} text-[11px]`}
      >
        {full}
      </span>
      <span
        ref={compactRef}
        aria-hidden="true"
        className={`${measurer} text-[10px]`}
      >
        {short}
      </span>
      <p
        className={`text-center font-mono text-muted tabular-nums ${FORM[form]}`}
        title={form === 'clipped' ? full : undefined}
      >
        {form === 'normal' ? full : short}
      </p>
    </div>
  )
}
