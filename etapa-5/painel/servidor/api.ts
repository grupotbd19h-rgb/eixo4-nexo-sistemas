// As rotas da API, independentes de onde rodam. O servidor local (index.ts) e a
// função Lambda (lambda.ts) chamam a mesma função: o que se testa no computador
// é o que vai para a nuvem.
//
//    /api/saude                 teste de conexão: conta as linhas das tabelas do nexo_dw
//    /api/painel[?atualizar=1]  todos os conjuntos do painel, lidos no Athena
//        filtros opcionais: ano=AAAA, mes=MM, fonte=..., campanha=..., time=...
//
// Cache em duas camadas, por combinação de filtros. O dado só muda quando o
// pipeline roda de novo, e cada leitura no Athena custa tempo e dinheiro:
//
//   memória   vale 10 minutos, dentro do mesmo processo (ou da mesma instância da Lambda)
//   S3        vale enquanto o modelo estrela não for regravado; é compartilhado por
//             todos os acessos e sobrevive quando a Lambda é desligada
//
// A chave do cache leva a data de gravação do fato no S3. Quando o pipeline
// regrava o modelo estrela, a chave muda e o cache antigo deixa de ser lido —
// não é preciso lembrar de limpar nada. `npm run aquecer` deixa prontas as
// combinações mais usadas logo depois de uma carga.

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { BANCO, REGIAO, consultar } from './athena'
import { SQL, chaveFiltros, lerFiltros, montarPainel } from './consultas'

export type Resposta = { status: number; corpo: string }

const BUCKET = process.env.NEXO_BUCKET ?? 'nexo-eixo4-dados'
const FATO = 'dw/fato_oportunidade/fato_oportunidade.parquet'
const PREFIXO = 'painel-cache'
const VALIDADE_MS = 10 * 60 * 1000
const s3 = new S3Client({ region: REGIAO })
const cache = new Map<string, { quando: number; corpo: string }>()
const emAndamento = new Map<string, Promise<string>>()

// Data de gravação do fato, relida no máximo uma vez por minuto.
let versao: { quando: number; valor: string } | null = null
async function versaoDoDado() {
  if (versao && Date.now() - versao.quando < 60_000) return versao.valor
  const cabecalho = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: FATO }))
  versao = { quando: Date.now(), valor: String(cabecalho.LastModified?.getTime() ?? 0) }
  return versao.valor
}

const chaveS3 = (chave: string) => `${PREFIXO}/${chave.replace(/[^A-Za-z0-9_/=&.-]/g, '_')}.json`

async function lerDoS3(chave: string) {
  try {
    const objeto = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: chaveS3(chave) }))
    return (await objeto.Body?.transformToString('utf-8')) ?? null
  } catch {
    return null // ainda não existe: é a primeira vez desta combinação
  }
}

// Falhar ao gravar o cache não pode derrubar a resposta, que já está pronta.
const gravarNoS3 = (chave: string, corpo: string) =>
  s3
    .send(new PutObjectCommand({ Bucket: BUCKET, Key: chaveS3(chave), Body: corpo, ContentType: 'application/json; charset=utf-8' }))
    .catch((erro) => console.error('cache no S3 não gravado:', erro))

// A mensagem que o painel mostra quando a conexão falha: o motivo mais comum
// no laboratório é a sessão expirada, e isso tem solução conhecida.
function explicar(erro: unknown) {
  const texto = erro instanceof Error ? erro.message : String(erro)
  const nome = erro instanceof Error ? erro.name : ''
  if (/ExpiredToken|expired/i.test(nome + texto))
    return { motivo: 'Credenciais do laboratório expiradas', detalhe: 'Renove ~/.aws/credentials com os dados de AWS Details no Learner Lab.' }
  if (/Could not load credentials|CredentialsProviderError/i.test(nome + texto))
    return { motivo: 'Credenciais da AWS não encontradas', detalhe: 'Grave as credenciais do Learner Lab em ~/.aws/credentials.' }
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT/i.test(texto))
    return { motivo: 'Sem acesso à rede', detalhe: texto }
  return { motivo: 'O Athena recusou a consulta', detalhe: texto }
}

async function saude(): Promise<Resposta> {
  const inicio = Date.now()
  try {
    const e = await consultar(SQL.saude)
    const l = e.linhas[0]
    return {
      status: 200,
      corpo: JSON.stringify({
        ok: true,
        banco: BANCO,
        regiao: REGIAO,
        tabelas: {
          fato_oportunidade: l.oportunidades,
          fato_investimento_anuncio: l.investimentos,
          fato_meta_vendedor: l.metas,
          dim_colaborador: l.colaboradores,
        },
        ms: Date.now() - inicio,
        bytesLidos: e.bytesLidos,
        idConsulta: e.idConsulta,
        quando: new Date().toISOString(),
      }),
    }
  } catch (erro) {
    return {
      status: 503,
      corpo: JSON.stringify({ ok: false, banco: BANCO, regiao: REGIAO, ms: Date.now() - inicio, ...explicar(erro) }),
    }
  }
}

// Marca, na resposta já serializada, de onde ela veio — sem reprocessar o JSON.
const comOrigem = (corpo: string, cache: 'memoria' | 's3') =>
  corpo.replace('{"origem":"athena",', `{"origem":"athena","cache":"${cache}",`)

async function painel(consulta: URLSearchParams): Promise<Resposta> {
  const filtros = lerFiltros(consulta)
  const forcar = consulta.has('atualizar')
  try {
    // A versão do dado entra na chave: uma carga nova do pipeline invalida tudo sozinha.
    const chave = `${await versaoDoDado()}/${chaveFiltros(filtros)}`
    const guardado = cache.get(chave)
    if (!forcar && guardado && Date.now() - guardado.quando < VALIDADE_MS)
      return { status: 200, corpo: comOrigem(guardado.corpo, 'memoria') }
    if (!forcar) {
      const noS3 = await lerDoS3(chave)
      if (noS3) {
        cache.set(chave, { quando: Date.now(), corpo: noS3 })
        return { status: 200, corpo: comOrigem(noS3, 's3') }
      }
    }
    // Pedidos simultâneos com o mesmo filtro compartilham a mesma leitura.
    let leitura = emAndamento.get(chave)
    if (!leitura) {
      leitura = montarPainel(filtros)
        .then(({ painel, diagnostico }) =>
          JSON.stringify({ origem: 'athena', banco: BANCO, regiao: REGIAO, lidoEm: new Date().toISOString(), diagnostico, painel }),
        )
        .finally(() => emAndamento.delete(chave))
      emAndamento.set(chave, leitura)
    }
    const corpo = await leitura
    cache.set(chave, { quando: Date.now(), corpo })
    await gravarNoS3(chave, corpo)
    return { status: 200, corpo }
  } catch (erro) {
    console.error(erro)
    return { status: 503, corpo: JSON.stringify({ origem: 'erro', ...explicar(erro) }) }
  }
}

// Devolve a resposta da API, ou null se o caminho não for da API.
export async function responderApi(caminho: string, consulta: URLSearchParams): Promise<Resposta | null> {
  if (caminho === '/api/saude') return saude()
  if (caminho === '/api/painel') return painel(consulta)
  return null
}

export const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
}
