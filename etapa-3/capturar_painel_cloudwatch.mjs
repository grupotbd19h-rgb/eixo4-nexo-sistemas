// Captura o painel nexo-observabilidade como ele aparece no console da AWS:
// a tela inteira e cada bloco em separado.
//
//    node capturar_painel_cloudwatch.mjs <pasta_saida> <url_de_entrada>
//
// A URL de entrada é a de login federado, gerada por url_console.py a partir
// das credenciais do laboratório (vale por alguns minutos). Usa o Chrome
// instalado, em modo headless, pelo protocolo de depuração.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SAIDA = process.argv[2] ?? 'telas'
const ENTRADA = process.argv[3]
const PORTA = 9334
const LARGURA = 1600
const CHROMES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
]
if (!ENTRADA) throw new Error('informe a URL de login federado')

mkdirSync(SAIDA, { recursive: true })
const perfil = join(tmpdir(), 'nexo-captura-aws')
rmSync(perfil, { recursive: true, force: true })
const navegador = spawn(CHROMES.find(existsSync), [
  '--headless=new', `--remote-debugging-port=${PORTA}`, `--user-data-dir=${perfil}`,
  `--window-size=${LARGURA},1000`, '--hide-scrollbars', '--lang=pt-BR', 'about:blank',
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
  if (m.id && pendentes.has(m.id)) { pendentes.get(m.id)(m); pendentes.delete(m.id) }
})
function cdp(method, params = {}) {
  const id = ++proximo
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) =>
    pendentes.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result))))
}
async function avaliar(expressao) {
  const r = await cdp('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true })
  return r.result.value
}
async function foto(nome, clip) {
  const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } })
  writeFileSync(join(SAIDA, `${nome}.png`), Buffer.from(r.data, 'base64'))
  console.log(nome, Math.round(clip.width), 'x', Math.round(clip.height))
}

await cdp('Page.enable')
await cdp('Runtime.enable')
await cdp('Emulation.setDeviceMetricsOverride', { width: LARGURA, height: 1000, deviceScaleFactor: 1.5, mobile: false })
await cdp('Page.navigate', { url: ENTRADA })

// O painel fica dentro de um iframe do console; espera os blocos aparecerem nele.
const NO_QUADRO = `(() => {
  const docs = [document, ...[...document.querySelectorAll('iframe')].map(f => { try { return f.contentDocument } catch { return null } }).filter(Boolean)]
  for (const d of docs) {
    const blocos = [...d.querySelectorAll('.cwdb-widget, [data-testid="widget"], .cwdb-widget-container')]
    if (blocos.length) return { doc: d, blocos }
  }
  return null
})()`
let achou = false
for (let i = 0; i < 90 && !achou; i++) {
  await esperar(2000)
  achou = await avaliar(`!!${NO_QUADRO}`)
}
console.log('painel carregado:', achou, '|', await avaliar('location.href.slice(0, 120)'))

// Fecha o aviso de cookies e o aviso de novidades do console, que cobrem o painel.
const FECHAR = `(() => {
  let n = 0
  for (const b of document.querySelectorAll('button')) {
    const t = (b.textContent ?? '').trim(), r = b.getAttribute('aria-label') ?? ''
    if (/^(Decline|Recusar)$/.test(t) || /^(Close|Fechar|Dismiss)/i.test(r)) { b.click(); n++ }
  }
  // O aviso "Visual update" não tem rótulo no botão: acha pelo texto e clica no botão dele.
  for (const el of document.querySelectorAll('div, section')) {
    if (el.children.length < 6 && /^Visual update to the AWS Management Console/.test((el.textContent ?? '').trim())) {
      const b = el.querySelector('button') ?? el.parentElement?.querySelector('button')
      if (b) { b.click(); n++; break }
    }
  }
  return n
})()`
for (let i = 0; i < 3; i++) { await esperar(2000); await avaliar(FECHAR) }
await esperar(25000) // as consultas de log levam alguns segundos para preencher as tabelas

const altura = await avaliar(`Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll('iframe')].map(f => { try { return f.getBoundingClientRect().top + f.contentDocument.documentElement.scrollHeight } catch { return 0 } }))`)
await cdp('Emulation.setDeviceMetricsOverride', { width: LARGURA, height: Math.ceil(altura) + 50, deviceScaleFactor: 1.5, mobile: false })
await esperar(20000)
await foto('cloudwatch-00-painel', { x: 0, y: 0, width: LARGURA, height: Math.ceil(altura) + 50 })

const caixas = await avaliar(`(() => {
  const q = ${NO_QUADRO}
  if (!q) return []
  const quadro = [...document.querySelectorAll('iframe')].find(f => { try { return f.contentDocument === q.doc } catch { return false } })
  const o = quadro ? quadro.getBoundingClientRect() : { left: 0, top: 0 }
  return q.blocos.map(b => { const r = b.getBoundingClientRect(); return {
    titulo: (b.querySelector('h2, h3, [class*="title"]')?.textContent ?? '').trim().slice(0, 60),
    x: r.left + o.left, y: r.top + o.top, width: r.width, height: r.height } }).filter(c => c.width > 100 && c.height > 60)
})()`)
const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
// O console aninha dois elementos por bloco: fica o de fora, o primeiro de cada posição.
const unicas = caixas.filter((c, i) => !caixas.slice(0, i).some((o) => Math.abs(o.x - c.x) < 6 && Math.abs(o.y - c.y) < 6))
const SO = process.argv[4] // opcional: captura só os blocos cujo título contém este texto
let n = 1
for (const c of unicas.filter((c) => !SO || c.titulo.includes(SO))) await foto(`cloudwatch-${String(n++).padStart(2, '0')}-${slug(c.titulo) || 'bloco'}`, c)

ws.close()
navegador.kill()
