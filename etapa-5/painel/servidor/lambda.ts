// O painel como função AWS Lambda, com URL pública (Function URL).
//
// A mesma função entrega a página (os arquivos de dist/, empacotados junto) e a
// API de api.ts. Ela consulta o Athena com a role do laboratório (LabRole): não
// há credencial no código, e nada fica ligado entre um acesso e outro.
//
// Publicação: python publicar_lambda.py (na pasta etapa-5).

import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { TIPOS, responderApi } from './api'

const DIST = join(__dirname, 'dist')

type Evento = { rawPath?: string; rawQueryString?: string; requestContext?: { http?: { method?: string } } }
type Saida = { statusCode: number; headers: Record<string, string>; body: string }

const json = (status: number, corpo: string): Saida => ({
  statusCode: status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  body: corpo,
})

async function estatico(caminho: string): Promise<Saida> {
  const relativo = normalize(decodeURIComponent(caminho)).replace(/^([/\\])+/, '') || 'index.html'
  const alvo = join(DIST, relativo)
  const existe = alvo.startsWith(DIST) && (await readFile(alvo, 'utf-8').catch(() => null))
  if (existe)
    return {
      statusCode: 200,
      // Os arquivos com hash no nome nunca mudam; a página em si é sempre relida.
      headers: {
        'Content-Type': TIPOS[extname(alvo)] ?? 'text/plain; charset=utf-8',
        'Cache-Control': relativo.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
      body: existe,
    }
  return {
    statusCode: 200,
    headers: { 'Content-Type': TIPOS['.html'], 'Cache-Control': 'no-cache' },
    body: await readFile(join(DIST, 'index.html'), 'utf-8'),
  }
}

export async function handler(evento: Evento): Promise<Saida> {
  if ((evento.requestContext?.http?.method ?? 'GET') !== 'GET') return json(405, JSON.stringify({ erro: 'só GET' }))
  const caminho = evento.rawPath ?? '/'
  const api = await responderApi(caminho, new URLSearchParams(evento.rawQueryString ?? ''))
  return api ? json(api.status, api.corpo) : estatico(caminho)
}
