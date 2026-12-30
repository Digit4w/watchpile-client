import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Provider } from '@/services/providers'
import { render } from '@/test/render'
import { ProviderSheet } from './provider-sheet'

vi.mock('@/services/providers', () => ({
  providersService: {
    list: vi.fn().mockResolvedValue([]),
    update: vi.fn(),
    test: vi.fn(),
  },
}))
vi.mock('@/services/media-types', () => ({
  mediaTypesService: {
    list: vi.fn().mockResolvedValue([]),
  },
}))

const { providersService } = await import('@/services/providers')

function makeProvider(
  source: Provider['credentials'][number]['source'],
): Provider {
  return {
    slug: 'tmdb',
    name: 'TMDB',
    baseUrl: 'https://api.themoviedb.org/3',
    attribution: null,
    authStyle: 'query-key',
    mediaTypes: ['movie'],
    credentials: [
      {
        key: 'api_key',
        label: 'API key',
        configured: source !== 'none',
        hint: source !== 'none' ? '…1234' : null,
        source,
        overridden: source === 'env' || source === 'file',
      },
    ],
    options: [],
    optionValues: {},
    ready: source !== 'none',
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ProviderSheet', () => {
  it('shows Remove only for stored keys, not embedded ones', () => {
    const first = render(
      <ProviderSheet
        provider={makeProvider('embedded')}
        onOpenChange={() => {}}
      />,
    )
    expect(
      screen.queryByRole('button', { name: 'Remove' }),
    ).not.toBeInTheDocument()
    first.unmount()

    render(
      <ProviderSheet
        provider={makeProvider('stored')}
        onOpenChange={() => {}}
      />,
    )
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
  })

  it('shows an error in the sheet when saving fails', async () => {
    vi.mocked(providersService.update).mockRejectedValue(
      new Error('Server refused the change'),
    )
    render(
      <ProviderSheet
        provider={makeProvider('stored')}
        onOpenChange={() => {}}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(
      await screen.findByText('Server refused the change'),
    ).toBeInTheDocument()
  })
})
