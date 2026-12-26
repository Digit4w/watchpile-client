import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sampler } from './memory.mjs'

/**
 * Mede os pilotos em GPUI e em GPUIX contra o Watchpile em Electron INSTALADO,
 * com a mesma biblioteca inventada, a mesma janela e a mesma rolagem.
 *
 *   node measure/run.mjs [caminho do executável do Watchpile]
 *
 * Tudo mora numa pasta temporária apagada no fim. O banco e o perfil da
 * instalação de verdade não são lidos nem escritos.
 */
const DEFAULTS = {
  darwin: '/Applications/Watchpile.app/Contents/MacOS/Watchpile',
  win32: join(
    process.env.LOCALAPPDATA ?? '',
    'Programs/watchpile-server/Watchpile.exe',
  ),
}
const PORT = 9337
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const executable = process.argv[2] ?? DEFAULTS[process.platform]
if (!executable || !existsSync(executable)) {
  console.error(`Watchpile not found at ${executable}. Pass its path.`)
  process.exit(1)
}
const appDir =
  process.platform === 'darwin'
    ? join(dirname(executable), '../Resources/app')
    : join(dirname(executable), 'resources/app')
const pilot = join(import.meta.dirname, '../dist/main.mjs')
const native =
  process.env.MEASURE_NATIVE ??
  join(
    import.meta.dirname,
    process.platform === 'win32'
      ? '../watchpile-desktop.exe'
      : '../watchpile-desktop',
  )

const folder = mkdtempSync(join(tmpdir(), 'watchpile-measure-'))
const env = {
  ...process.env,
  WATCHPILE_DB_PATH: join(folder, 'watchpile.db'),
  WATCHPILE_ART_CACHE_PATH: join(folder, 'art'),
  WATCHPILE_LOG_PATH: join(folder, 'logs'),
  NODE_ENV: 'production',
}

/** Peak durante a rolagem, e o que sobra depois dela. */
async function measure(name, child, scroll, server) {
  const memory = sampler(child.pid, server?.pid)
  const results = {}
  try {
    results.library = await scroll.ready().then(() => memory.read())
    let scrolling = true
    const done = scroll.start().then(() => {
      scrolling = false
    })
    const peak = {}
    while (scrolling) {
      for (const [key, value] of Object.entries(await memory.read())) {
        peak[key] = Math.max(peak[key] ?? 0, value)
      }
      await wait(200)
    }
    await done
    results.peak = peak
    await wait(15_000)
    results.after15s = await memory.read()
  } finally {
    memory.stop()
    if (process.platform === 'win32') {
      try {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
        })
      } catch {
        // Já saiu.
      }
    } else {
      child.kill()
    }
  }
  const show = ({ ram, commit, gpu, server: apart }) =>
    (commit === undefined
      ? `${ram}`
      : `${ram} (reserved ${commit}, GPU ${gpu})`) +
    (apart === undefined ? '' : `, server ${apart} apart`)
  console.log(`\n${name}, in MB. ${scroll.proof()}`)
  console.log(`  library    ${show(results.library)}`)
  console.log(`  peak       ${show(results.peak)}`)
  console.log(`  15s later  ${show(results.after15s)}`)
}

const serverEntry = join(appDir, 'dist-electron/src/index.js')
const pilotEnv = () => ({
  ...env,
  BENCH: '1',
  WATCHPILE_COOKIE: `watchpile_session=${readFileSync(join(folder, 'cookie'), 'utf8')}`,
})

/** Os dois pilotos dizem no stdout quando a rolagem começa e termina. */
function bench(name, child, server) {
  let output = ''
  child.stdout.on('data', (data) => {
    output += data
  })
  const seen = async (text) => {
    while (!output.includes(text)) {
      if (child.exitCode !== null) {
        throw new Error(`The pilot exited early:\n${output}`)
      }
      await wait(50)
    }
  }
  const script = {
    ready: () => seen('BENCH scroll'),
    start: () => seen('BENCH end'),
    proof: () => /BENCH end, (.*)/.exec(output)?.[1] ?? '',
  }
  return measure(name, child, script, server)
}

function gpuix() {
  const child = spawn(process.execPath, ['--expose-gc', pilot], {
    env: { ...pilotEnv(), WATCHPILE_SERVER_ENTRY: serverEntry },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  return bench('GPUIX', child)
}

/**
 * O piloto em Rust. O servidor dele ainda é o de Node e roda FORA do processo,
 * então sai contado à parte: somar daria o app de hoje com a janela trocada, e
 * o app final fica entre os dois números.
 */
async function gpui(name, extra) {
  const boot = `import(${JSON.stringify(pathToFileURL(serverEntry).href)})
    .then((m) => m.startServer()).then(({ port }) => console.log('PORT ' + port))`
  const server = spawn(process.execPath, ['-e', boot], {
    env: { ...env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const port = await new Promise((resolve, reject) => {
      let output = ''
      server.stdout.on('data', (data) => {
        output += data
        const found = /PORT (\d+)/.exec(output)
        if (found) {
          resolve(found[1])
        }
      })
      server.on('exit', () => reject(new Error('The server did not start')))
    })
    const child = spawn(native, [], {
      env: {
        ...pilotEnv(),
        ...extra,
        WATCHPILE_URL: `http://localhost:${port}`,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    await bench(name, child, server)
  } finally {
    server.kill()
  }
}

async function electron() {
  const child = spawn(
    executable,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${join(folder, 'profile')}`,
      ...(process.env.ELECTRON_ARGS?.split(' ') ?? []),
    ],
    { env, stdio: 'ignore' },
  )
  let page = null
  for (let i = 0; i < 100 && !page; i += 1) {
    await wait(300)
    page = await fetch(`http://127.0.0.1:${PORT}/json`)
      .then((response) => response.json())
      .then((all) =>
        all.find((t) => t.type === 'page' && t.url.startsWith('http')),
      )
      .catch(() => null)
  }
  if (!page) {
    throw new Error('The Electron window did not open')
  }
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => socket.addEventListener('open', resolve))
  let next = 0
  const send = (method, params) =>
    new Promise((resolve) => {
      const id = ++next
      const listen = ({ data }) => {
        const message = JSON.parse(data)
        if (message.id === id) {
          socket.removeEventListener('message', listen)
          resolve(message.result)
        }
      }
      socket.addEventListener('message', listen)
      socket.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true })).result
      ?.value

  const { origin } = new URL(page.url)
  await send('Network.setCookie', {
    url: origin,
    name: 'watchpile_session',
    value: readFileSync(join(folder, 'cookie'), 'utf8'),
  })
  await send('Page.navigate', { url: `${origin}/library` })
  let proof = ''
  await measure('Electron', child, {
    ready: async () => {
      await wait(8000)
      const found = await evaluate(`(() => {
        window.scroller = [...document.querySelectorAll('*')]
          .filter((e) => e.scrollHeight > e.clientHeight + 500 && /auto|scroll/.test(getComputedStyle(e).overflowY))
          .sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? document.scrollingElement
        return window.scroller.scrollHeight
      })()`)
      if (!(found > 10_000)) {
        throw new Error(`The library did not load (height ${found})`)
      }
    },
    start: async () => {
      for (let step = 1; step <= 60; step += 1) {
        await evaluate(
          `window.scroller.scrollTop = window.scroller.scrollHeight * ${step / 60}`,
        )
        await wait(250)
      }
      await wait(1000)
      proof = await evaluate(
        "[...document.images].filter((i) => i.naturalWidth > 0).length + ' covers on screen, scale ' + devicePixelRatio + ', ' + innerWidth + 'x' + innerHeight",
      )
    },
    proof: () => proof,
  })
  socket.close()
}

try {
  console.log(
    `${process.platform} ${process.arch}, 1443 titles, window 1280x800, covers ${process.env.MEASURE_COVER ?? '425x600'}`,
  )
  execFileSync(
    process.execPath,
    [join(import.meta.dirname, 'library.mjs'), appDir, folder],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  // `MEASURE_ONLY=electron` (ou `gpuix`, `gpui`) mede um app só. `gpui-full` é
  // o piloto em Rust sem reduzir a capa, para saber quanto do ganho vem disso.
  const only = process.env.MEASURE_ONLY?.split(',')
  const runs = {
    gpui: () => gpui('GPUI', {}),
    'gpui-full': () =>
      gpui('GPUI, covers not reduced', { COVER_FULL_SIZE: '1' }),
    // O pacote do piloto em Rust não leva o de GPUIX junto.
    ...(existsSync(pilot) && { gpuix }),
    electron,
  }
  for (const [key, run] of Object.entries(runs)) {
    if (!only || only.includes(key)) {
      await run()
      await wait(2000)
    }
  }
} finally {
  await wait(1500)
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(0)
