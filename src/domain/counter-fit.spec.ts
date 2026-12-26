import { describe, expect, it } from 'vitest'
import { counterForm } from './counter-fit'

/**
 * Os números vêm do caso que achou o defeito: carta no piso de 133,33px, ~57px
 * entre os botões, mono de 11px a ~6,6px por caractere.
 */
describe('counterForm', () => {
  it('mantém a forma normal quando ela cabe', () => {
    // `12 / 24` — o caso comum, e a forma não muda por causa do conserto.
    expect(counterForm({ normal: 46, compact: 34, available: 57 })).toBe(
      'normal',
    )
  })

  it('cabe exatamente é caber', () => {
    expect(counterForm({ normal: 57, compact: 42, available: 57 })).toBe(
      'normal',
    )
  })

  it('compacta quando a normal não cabe e a compacta cabe', () => {
    // `1094 / 1094` (~73px) contra `1094/1094` (~54px).
    expect(counterForm({ normal: 73, compact: 54, available: 57 })).toBe(
      'compact',
    )
  })

  it('a mesma obra volta ao normal quando a carta alarga', () => {
    // A carta é elástica até 150px; a decisão é da largura, não da obra.
    expect(counterForm({ normal: 73, compact: 54, available: 74 })).toBe(
      'normal',
    )
  })

  it('corta quando nem a compacta cabe', () => {
    expect(counterForm({ normal: 120, compact: 90, available: 57 })).toBe(
      'clipped',
    )
  })

  it('sem medida, fica na normal', () => {
    // O primeiro render antes do layout, e o jsdom, medem tudo como zero.
    expect(counterForm({ normal: 0, compact: 0, available: 0 })).toBe('normal')
    expect(counterForm({ normal: 73, compact: 54, available: 0 })).toBe(
      'normal',
    )
  })

  it('a decisão não depende da forma que está na tela', () => {
    // A régua contra a oscilação: as entradas são as larguras NATURAIS das duas
    // formas e a fenda, e nenhuma delas muda com a saída. Decidir de novo com
    // os mesmos números dá a mesma resposta, seja qual for a forma visível.
    const fit = { normal: 73, compact: 54, available: 57 }
    expect(counterForm(fit)).toBe(counterForm(fit))
  })
})
