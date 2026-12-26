import { shown } from './art'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * O roteiro da medição, igual ao que `measure/run.mjs` aplica no Electron: 60
 * passos de 250 ms até o fim da lista. Quem mede a memória é o processo de FORA,
 * e só ele, para os dois apps passarem pela mesma régua.
 */
export async function runBench() {
  await wait(8000)
  console.log('BENCH scroll')
  for (let step = 1; step <= 60; step += 1) {
    globalThis.benchScroll?.(step / 60)
    await wait(250)
  }
  await wait(1000)
  console.log(`BENCH end, ${shown.count} covers on screen`)
}
