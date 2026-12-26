// Empacota o piloto num arquivo só. Duas coisas são resolvidas aqui e em mais
// lugar nenhum:
//
// - `@/…` aponta para o `src/` do client web, que é o que o piloto testa: hooks,
//   services, domain e copy entram SEM alteração
// - `react` é UM só, o do client. O GPUIX traz o dele como peer, e duas cópias
//   no mesmo processo quebram hook nenhum em particular e todos ao mesmo tempo
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'

const here = import.meta.dirname
const client = join(here, '..')
const modules = join(client, 'node_modules')

// Os tokens são lidos de `tokens.css`, nunca copiados: `design/tokens.css`
// continua sendo a fonte, e uma tabela à mão aqui seria a terceira cópia.
const css = readFileSync(join(client, 'src/styles/tokens.css'), 'utf8')
const tokens = Object.fromEntries(
  [...css.matchAll(/^\s*--color-([\w-]+):\s*([^;]+);/gm)]
    .reverse()
    .map(([, name, value]) => [name, value.trim()]),
)

await build({
  entryPoints: [join(here, 'src/main.tsx')],
  outfile: join(here, 'dist/main.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  jsx: 'automatic',
  jsxImportSource: '@gpuix/react',
  external: ['@gpuix/native', '@gpuix/native/*'],
  alias: {
    '@': join(client, 'src'),
    react: join(modules, 'react'),
    'react-dom': join(modules, 'react-dom'),
  },
  define: {
    'process.env.NODE_ENV': '"production"',
    __TOKENS__: JSON.stringify(tokens),
  },
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'info',
})
