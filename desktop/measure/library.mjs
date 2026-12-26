import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

/**
 * Uma biblioteca INVENTADA, do tamanho da que motivou o piloto (1.443 obras).
 * Nada da biblioteca de quem roda é lido: o banco nasce vazio, numa pasta nova.
 *
 * As capas são PNG de 425×600, que é o tamanho médio das reais. O que pesa na
 * memória é a imagem DECODIFICADA, então o conteúdo não importa e o tamanho sim.
 */
const COUNT = 1443
// `MEASURE_COVER=150x212` mede com capa menor, para saber quanto da memória é dela.
const [WIDTH, HEIGHT] = (process.env.MEASURE_COVER ?? '425x600')
  .split('x')
  .map(Number)

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(data.length)
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(body))
  return Buffer.concat([size, body, sum])
}

function cover(seed) {
  const pixels = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT)
  for (let y = 0; y < HEIGHT; y += 1) {
    let at = y * (WIDTH * 3 + 1) + 1
    for (let x = 0; x < WIDTH; x += 1) {
      const block = ((x >> 5) * 7 + (y >> 5) * 13 + seed) & 63
      pixels[at++] = (seed * 37 + block + (y >> 2)) & 255
      pixels[at++] = (seed * 61 + block * 2) & 255
      pixels[at++] = (seed * 89 + (x >> 1)) & 255
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(WIDTH, 0)
  header.writeUInt32BE(HEIGHT, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const [appDir, folder] = process.argv.slice(2)
const art = join(folder, 'art')
const database = join(folder, 'watchpile.db')
mkdirSync(art, { recursive: true })

// Quem cria o banco é o servidor do próprio app instalado, com as migrations
// dele. Um banco escrito à mão mediria um esquema que não existe.
process.env.WATCHPILE_DB_PATH = database
process.env.WATCHPILE_ART_CACHE_PATH = art
process.env.WATCHPILE_LOG_PATH = join(folder, 'logs')
process.env.NODE_ENV = 'production'
process.env.PORT = '0'
const entry = join(appDir, 'dist-electron/src/index.js')
const { startServer } = await import(pathToFileURL(entry).href)
const { port } = await startServer()

// A conta também nasce pela API: é ela que cria a linha de `settings` e assina
// o cookie de sessão.
const account = await fetch(`http://localhost:${port}/api/setup/account`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'measure',
    password: randomBytes(12).toString('hex'),
  }),
})
const [session] = account.headers.getSetCookie()
if (!session) {
  throw new Error(`Could not create the account (${account.status})`)
}
writeFileSync(join(folder, 'cookie'), session.split(';')[0].split('=')[1])

const Database = createRequire(join(appDir, 'package.json'))('better-sqlite3')
const db = new Database(database)
const { id: user } = db.prepare('select id from users').get()
db.prepare(
  'update settings set instance_setup_at = unixepoch(), update_check_enabled = 0',
).run()

const addEntry = db.prepare(
  'insert into entries (user_id, media_type, title, status, progress, total) values (?, ?, ?, ?, ?, ?)',
)
const addLink = db.prepare(
  'insert into external_ids (entry_id, provider, external_id, media_type) values (?, ?, ?, ?)',
)
const addArt = db.prepare(
  'insert into art_cache (provider, external_id, media_type, file_name, content_type, bytes) values (?, ?, ?, ?, ?, ?)',
)
db.transaction(() => {
  for (let i = 1; i <= COUNT; i += 1) {
    const type = i % 2 ? 'anime' : 'manga'
    const status = i % 3 ? 'watching' : 'completed'
    const id = addEntry.run(
      user,
      type,
      `Sample title ${i}`,
      status,
      i % 12,
      24,
    ).lastInsertRowid
    const external = `sample-${i}`
    const image = cover(i)
    const name = `${createHash('sha256').update(external).digest('hex')}.png`
    writeFileSync(join(art, name), image)
    addLink.run(id, 'mal', external, type)
    addArt.run('mal', external, type, name, 'image/png', image.length)
  }
})()

db.close()
process.exit(0)
