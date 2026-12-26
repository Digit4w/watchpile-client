import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

/**
 * A memória de um app inteiro, somando os processos filhos, no número que cada
 * sistema mostra ao usuário:
 *
 * - macOS: `phys_footprint`, o do Monitor de Atividade. Já inclui a GPU, porque
 *   a memória é a mesma
 * - Windows: conjunto de trabalho PRIVADO, o do Gerenciador de Tarefas. Ao lado
 *   sai a memória RESERVADA, porque o Windows tira página parada do conjunto de
 *   trabalho e o primeiro número cai sozinho sem o app ter devolvido nada. A GPU
 *   é contada à parte
 *
 * Somar `rss` contaria página compartilhada uma vez por processo, o que castiga
 * o Electron por um defeito da régua.
 */
function treeOf(root, parents) {
  const members = new Set([root])
  for (let grew = true; grew; ) {
    grew = false
    for (const [pid, parent] of parents) {
      if (members.has(parent) && !members.has(pid)) {
        members.add(pid)
        grew = true
      }
    }
  }
  return members
}

/** `server`: um processo de fora do app, contado à parte (o piloto em Rust). */
function macSampler(root, server) {
  return {
    stop: () => undefined,
    async read() {
      const parents = execFileSync('ps', ['-axo', 'pid=,ppid='])
        .toString()
        .trim()
        .split('\n')
        .map((line) => line.trim().split(/\s+/).map(Number))
      const footprint = (from) => {
        let ram = 0
        for (const pid of treeOf(from, parents)) {
          try {
            const out = execFileSync(
              'footprint',
              ['-p', String(pid), '-f', 'bytes'],
              {
                stdio: ['ignore', 'pipe', 'ignore'],
              },
            ).toString()
            ram += Number(/phys_footprint: (\d+)/.exec(out)?.[1] ?? 0)
          } catch {
            // O processo terminou entre a lista e a leitura.
          }
        }
        return Math.round(ram / 1048576)
      }
      return {
        ram: footprint(root),
        ...(server && { server: footprint(server) }),
      }
    },
  }
}

/** Um PowerShell só, vivo a medição inteira: abrir um por leitura custa ~1 s. */
const LOOP = `
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $p = Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { "$($_.IDProcess),$($_.CreatingProcessID),$($_.WorkingSetPrivate),$($_.PrivateBytes)" }
  $g = (Get-Counter '\\GPU Process Memory(*)\\Total Committed').CounterSamples | ForEach-Object { "$($_.InstanceName)=$([long]$_.CookedValue)" }
  [Console]::Out.WriteLine(($p -join ';') + '|' + ($g -join ';'))
  Start-Sleep -Milliseconds 300
}`

function windowsSampler(root, server) {
  const shell = spawn('powershell', ['-NoProfile', '-Command', LOOP], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  let latest = null
  createInterface({ input: shell.stdout }).on('line', (line) => {
    latest = line
  })
  return {
    stop: () => shell.kill(),
    async read() {
      latest = null
      while (latest === null) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      const [processes, gpus] = latest.split('|')
      const rows = processes.split(';').map((row) => row.split(',').map(Number))
      const tree = treeOf(root, rows)
      const apart = server ? treeOf(server, rows) : null
      const sum = (values) =>
        Math.round(values.reduce((a, b) => a + b, 0) / 1048576)
      return {
        ...(apart && {
          server: sum(
            rows.filter(([pid]) => apart.has(pid)).map((row) => row[2]),
          ),
        }),
        ram: sum(rows.filter(([pid]) => tree.has(pid)).map((row) => row[2])),
        commit: sum(rows.filter(([pid]) => tree.has(pid)).map((row) => row[3])),
        gpu: sum(
          gpus
            .split(';')
            .filter((item) => tree.has(Number(/pid_(\d+)/.exec(item)?.[1])))
            .map((item) => Number(item.split('=')[1])),
        ),
      }
    },
  }
}

export function sampler(root, server) {
  if (process.platform === 'win32') {
    return windowsSampler(root, server)
  }
  if (process.platform === 'darwin') {
    return macSampler(root, server)
  }
  throw new Error(`No memory reader for ${process.platform}`)
}
