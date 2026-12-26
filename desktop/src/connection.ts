import { environmentManager } from '@tanstack/react-query'

/**
 * O que o navegador dava de graça e o Node não dá: endereço relativo e cookie.
 *
 * O `http-client` do client web chama `fetch('/api/…')` e confia que o navegador
 * conhece a origem e devolve o cookie de sessão. Em vez de alterar aquele
 * arquivo, o piloto embrulha o `fetch` — é isso que deixa `services/` e `hooks/`
 * entrarem sem uma linha diferente, que é metade do que o piloto quer provar.
 */
export function connectTo(origin: string, initialCookie: string | null) {
  // Sem `window`, o TanStack Query conclui que está num SERVIDOR: o cache nunca
  // expira (`gcTime` infinito) e nada é repetido. Num app que mede memória isso
  // seria um vazamento por consulta.
  environmentManager.setIsServer(() => false)

  let cookie = initialCookie
  const nativeFetch = globalThis.fetch

  globalThis.fetch = async (input, init) => {
    if (typeof input !== 'string' || !input.startsWith('/')) {
      return nativeFetch(input, init)
    }
    const headers = new Headers(init?.headers)
    if (cookie) {
      headers.set('cookie', cookie)
    }
    const response = await nativeFetch(origin + input, { ...init, headers })
    const [received] = response.headers.getSetCookie()
    if (received) {
      cookie = received.split(';')[0] ?? null
    }
    return response
  }
}
