import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { render } from '@/test/render'
import { UnitList } from './title-units'

describe('UnitList', () => {
  const units = [
    {
      number: 1,
      title: 'Pilot',
      synopsis: null,
      runtime: null,
      date: null,
      art: null,
    },
    {
      number: 2,
      title: 'Episode 2',
      synopsis: null,
      runtime: null,
      date: null,
      art: null,
    },
  ]

  it('never marks special episodes as watched when offset is null', () => {
    render(<UnitList units={units} progress={10} offset={null} />)

    expect(screen.getByText('Pilot')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('marks regular episodes up to progress when offset is known', () => {
    render(<UnitList units={units} progress={1} offset={0} />)

    const buttons = screen.getAllByRole('button')
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true')
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false')
  })
})
