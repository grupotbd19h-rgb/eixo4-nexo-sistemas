// Servidor local do painel: entrega a página (dist/) e a API que consulta o Athena.
//
//    npm run build      — gera dist/
//    npm run servidor   — sobe em http://localhost:8787
//
// As rotas da API estão em api.ts, compartilhadas com a função Lambda (lambda.ts).
// O navegador nunca fala com a AWS: as credenciais ficam só aqui, no servidor.

import { createServer, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BANCO, REGIAO } from './athena'
import { TIPOS, responderApi } from './api'

const PORTA = Number(process.env.PORT ?? 8787)
// PAINEL_DIST permite servir um build gravado em outra pasta (útil quando o
// Windows bloqueia o node.exe de gravar dentro de Documentos).
const DIST = process.env.PAINEL_DIST
  ? join(process.env.PAINEL_DIST, '/')
  : fileURLToPath(new URL('../dist/', import.meta.url))

function json(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(typeof corpo === 'string' ? corpo : JSON.stringify(corpo))
}

async function estatico(res: ServerResponse, caminho: string) {
  const relativo = normalize(decodeURIComponent(caminho)).replace(/^([/\\])+/, '') || 'index.html'
  const alvo = join(DIST, relativo)
  if (!alvo.startsWith(DIST)) return json(res, 403, { erro: 'caminho inválido' })
  try {
    const conteudo = await readFile(alvo)
    res.writeHead(200, { 'Content-Type': TIPOS[extname(alvo)] ?? 'application/octet-stream' })
    res.end(conteudo)
  } catch {
    try {
      res.writeHead(200, { 'Content-Type': TIPOS['.html'] })
      res.end(await readFile(join(DIST, 'index.html')))
    } catch {
      json(res, 404, { erro: 'dist/ não encontrado — rode npm run build antes' })
    }
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (req.method !== 'GET') return json(res, 405, { erro: 'só GET' })
  const api = await responderApi(url.pathname, url.searchParams)
  if (api) return json(res, api.status, api.corpo)
  return void estatico(res, url.pathname)
}).listen(PORTA, () => {
  console.log(`Painel em http://localhost:${PORTA}  ·  Athena ${BANCO} (${REGIAO})`)
})
