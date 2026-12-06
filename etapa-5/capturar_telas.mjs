// Captura as telas do painel para o documento: a página inteira de cada aba e
// cada visual em separado, além do teste de conexão aberto.
//
//    node capturar_telas.mjs <pasta_saida> [url]
//
// Usa o Chrome instalado, em modo headless, pelo protocolo de depuração
// (DevTools Protocol) — sem dependência nenhuma além do Node 22+.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SAIDA = process.argv[2] ?? 'telas'
const URL_PAINEL = process.argv[3] ?? 'http://localhost:8787/'
const PORTA = 9333
const ESCALA = 2
const CHROMES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
]

mkdirSync(SAIDA, { recursive: true })
const navegador = spawn(CHROMES.find(existsSync), [
  '--headless=new',
  `--remote-debugging-port=${PORTA}`,
  `--user-data-dir=${join(tmpdir(), 'nexo-captura')}`,
  '--window-size=1440,900',
  '--hide-scrollbars',
  'about:blank',
])

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

async function alvo() {
  for (let i = 0; i < 50; i++) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${PORTA}/json`)).json()
      const pagina = lista.find((t) => t.type === 'page')
      if (pagina) return pagina.webSocketDebuggerUrl
    } catch {}
    await esperar(200)
  }
  throw new Error('Chrome não respondeu')
}

const ws = new WebSocket(await alvo())
await new Promise((r) => ws.addEventListener('open', r))
let proximo = 0
const pendentes = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pendentes.has(m.id)) {
    pendentes.get(m.id)(m)
    pendentes.delete(m.id)
  }
})
function cdp(method, params = {}) {
  const id = ++proximo
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) =>
    pendentes.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result))),
  )
}
async function avaliar(expressao) {
  const r = await cdp('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true })
  return r.result.value
}
async function aguardar(expressao, limite = 60000) {
  const fim = Date.now() + limite
  while (Date.now() < fim) {
    if (await avaliar(expressao)) return
    await esperar(250)
  }
  throw new Error(`tempo esgotado esperando: ${expressao}`)
}
async function foto(nome, clip) {
  const r = await cdp('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { ...clip, scale: 1 },
  })
  writeFileSync(join(SAIDA, `${nome}.png`), Buffer.from(r.data, 'base64'))
  console.log(nome)
}
// Caixa de um elemento em coordenadas da página, com uma pequena margem.
const caixa = (seletor, indice = 0, margem = 8) =>
  avaliar(`(() => {
    const el = document.querySelectorAll(${JSON.stringify(seletor)})[${indice}]
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: Math.max(0, r.left + scrollX - ${margem}), y: Math.max(0, r.top + scrollY - ${margem}),
             width: r.width + ${2 * margem}, height: r.height + ${2 * margem} }
  })()`)
const slug = (t) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)

async function paginaInteira(nome) {
  const altura = await avaliar('document.documentElement.scrollHeight')
  await foto(nome, { x: 0, y: 0, width: 1440, height: altura })
}

async function visuais(prefixo) {
  let n = 1
  const tiles = await caixa('dl.tiles')
  if (tiles) await foto(`${prefixo}-${String(n++).padStart(2, '0')}-indicadores`, tiles)
  const titulos = await avaliar(`[...document.querySelectorAll('section.painel')].map(s => s.querySelector('h2')?.textContent ?? '')`)
  for (let i = 0; i < titulos.length; i++)
    await foto(`${prefixo}-${String(n++).padStart(2, '0')}-${slug(titulos[i])}`, await caixa('section.painel', i))
}

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: ESCALA, mobile: false })
// Tema claro por padrão: as telas vão para um documento impresso em fundo branco.
// TEMA=dark node capturar_telas.mjs ... captura no tema escuro.
await cdp('Emulation.setEmulatedMedia', {
  features: [{ name: 'prefers-color-scheme', value: process.env.TEMA === 'dark' ? 'dark' : 'light' }],
})

// Teste de conexão direto na API: a resposta crua que o botão do painel mostra.
await cdp('Page.navigate', { url: new URL('api/saude', URL_PAINEL).href })
await esperar(4000)
await paginaInteira('conexao-01-api-saude')

await cdp('Page.navigate', { url: URL_PAINEL })
await aguardar(`!!document.querySelector('.conexao.ok, .conexao.falha')`)
const fonte = await avaliar(`document.querySelector('.conexao').className`)
console.log('origem dos dados:', fonte.includes('ok') ? 'Athena ao vivo' : 'CÓPIA GRAVADA (sem conexão)')

// Teste de conexão aberto no painel.
await avaliar(`[...document.querySelectorAll('.conexao button')].find(b => b.textContent.includes('Testar')).click()`)
await aguardar(`!!document.querySelector('dl.teste')`)
await esperar(300)
await foto('conexao-02-teste-no-painel', await caixa('.conexao'))
await foto('conexao-03-topo-do-painel', { x: 0, y: 0, width: 1440, height: 900 })

const ABAS = [
  ['aquisicao', 'Aquisição'],
  ['fila', 'Fila'],
  ['times', 'Times'],
]
for (const [chave, nome] of ABAS) {
  await avaliar(`[...document.querySelectorAll('.abas button')].find(b => b.textContent === ${JSON.stringify(nome)}).click()`)
  await esperar(600)
  await avaliar('window.scrollTo(0, 0)')
  await paginaInteira(`${chave}-00-pagina`)
  await visuais(chave)
}

// Exemplo de filtro aplicado: outubro de 2026, só leads da Meta Ads. O valor é
// trocado pelo setter nativo para o React perceber a mudança, como num clique.
async function escolher(seletor, valor) {
  await avaliar(`(() => {
    const s = document.querySelector(${JSON.stringify(seletor)})
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(valor)})
    s.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await esperar(300)
  await aguardar(`!!document.querySelector('.conexao.ok, .conexao.falha')`)
}
await avaliar(`[...document.querySelectorAll('.abas button')].find(b => b.textContent === 'Aquisição').click()`)
await escolher('#f-mes', '10')
await escolher('#f-fonte', 'meta_ads')
await esperar(600)
await avaliar('window.scrollTo(0, 0)')
const filtros = await caixa('.filtros')
const tiles = await caixa('dl.tiles')
await foto('filtros-01-outubro-meta-ads', { x: 0, y: filtros.y, width: 1440, height: tiles.y + tiles.height - filtros.y })

ws.close()
navegador.kill()
