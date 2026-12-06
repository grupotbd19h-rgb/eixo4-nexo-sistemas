// Painel da Nexo Sistemas. Três páginas: aquisição, fila e times.
//
// Os números vêm do Athena, pela API do servidor (servidor/index.ts), que roda
// as consultas sobre o modelo estrela nexo_dw. Nenhum número é calculado aqui:
// o front só desenha.
//
// Se o servidor não responder — painel publicado como site estático, ou sessão
// do laboratório expirada —, o painel mostra a cópia em src/dados.json, gravada
// pelas mesmas consultas (npm run copia), e diz isso na tela em vez de quebrar.

import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import PaginaAquisicao from './PaginaAquisicao'
import PaginaFila from './PaginaFila'
import PaginaTimes from './PaginaTimes'
import { inteiro } from './formato'
import copia from './dados.json'
import type { Filtros, OpcoesFiltro, Painel, RespostaPainel, RespostaSaude } from './tipos'

const COPIA = copia as unknown as Painel

const PAGINAS = [
  { chave: 'aquisicao', nome: 'Aquisição' },
  { chave: 'fila', nome: 'Fila' },
  { chave: 'times', nome: 'Times' },
] as const

type Chave = (typeof PAGINAS)[number]['chave']

type Fonte =
  | { tipo: 'carregando' }
  | { tipo: 'athena'; resposta: Omit<RespostaPainel, 'painel'> }
  | { tipo: 'copia'; motivo: string; detalhe?: string }

const segundos = (ms: number) => `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`
const kb = (b: number) => `${(b / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB`
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// Lê JSON da API; se a resposta for a própria página (site estático sem
// servidor), trata como "sem API" em vez de tentar interpretar HTML.
async function lerApi<T>(caminho: string): Promise<{ status: number; corpo: T }> {
  const r = await fetch(caminho, { cache: 'no-store' })
  if (!(r.headers.get('content-type') ?? '').includes('application/json'))
    throw new Error('Servidor da API não encontrado — painel aberto como site estático.')
  return { status: r.status, corpo: (await r.json()) as T }
}

function Conexao({
  fonte,
  saude,
  testando,
  aoTestar,
  aoAtualizar,
}: {
  fonte: Fonte
  saude: RespostaSaude | null
  testando: boolean
  aoTestar: () => void
  aoAtualizar: () => void
}) {
  const classe = fonte.tipo === 'athena' ? 'ok' : fonte.tipo === 'copia' ? 'falha' : 'carregando'
  return (
    <div className={`conexao ${classe}`} role="status">
      <span className="luz" />
      {fonte.tipo === 'carregando' && <span>Consultando o Athena…</span>}
      {fonte.tipo === 'athena' && (
        <span>
          <strong>Ao vivo · Amazon Athena</strong> <span className="detalhe">({fonte.resposta.banco}, {fonte.resposta.regiao})</span>
          {' — '}
          {fonte.resposta.diagnostico.consultas} consultas em {segundos(fonte.resposta.diagnostico.ms)},{' '}
          {kb(fonte.resposta.diagnostico.bytesLidos)} lidos, às {hora(fonte.resposta.lidoEm)}
          {fonte.resposta.cache && <span className="detalhe"> · resultado em cache, sem nova consulta</span>}
        </span>
      )}
      {fonte.tipo === 'copia' && (
        <span>
          <strong>Cópia gravada</strong> — {fonte.motivo}
          {fonte.detalhe && <span className="detalhe"> {fonte.detalhe}</span>}
        </span>
      )}
      <div className="acoes">
        <button type="button" onClick={aoTestar} disabled={testando}>
          {testando ? 'Testando…' : 'Testar conexão'}
        </button>
        <button type="button" onClick={aoAtualizar} disabled={fonte.tipo === 'carregando'}>
          Recarregar do banco
        </button>
      </div>
      {saude && (
        <dl className="teste">
          <div>
            <dt>Teste de conexão</dt>
            <dd style={{ color: saude.ok ? 'var(--positivo)' : 'var(--negativo)' }}>
              {saude.ok ? 'Conectado' : saude.motivo}
            </dd>
          </div>
          <div>
            <dt>Banco · região</dt>
            <dd>
              {saude.banco} · {saude.regiao}
            </dd>
          </div>
          <div>
            <dt>Tempo de resposta</dt>
            <dd>{segundos(saude.ms)}</dd>
          </div>
          {saude.ok ? (
            <>
              {Object.entries(saude.tabelas).map(([t, n]) => (
                <div key={t}>
                  <dt>{t}</dt>
                  <dd>{inteiro(n)} linhas</dd>
                </div>
              ))}
              <div>
                <dt>Consulta no Athena</dt>
                <dd>{saude.idConsulta}</dd>
              </div>
            </>
          ) : (
            <div style={{ gridColumn: '1 / -1' }}>
              <dt>Detalhe</dt>
              <dd style={{ fontWeight: 400 }}>{saude.detalhe}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}

const SEM_OPCOES: OpcoesFiltro = { meses: [], fontes: [], campanhas: [] }
// O painel abre na competência do ano corrente da base.
const FILTROS_INICIAIS: Filtros = { ano: '2026' }
const NOME_OPCAO: Record<string, string> = {
  ORGANICO: 'Orgânico', INDICACAO: 'Indicação', SEM_UTM: 'Pago sem UTM', UTM_QUEBRADA: 'UTM não substituída',
}
const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro',
  'Outubro', 'Novembro', 'Dezembro']

// Cada aba mostra só os filtros que fazem sentido para ela. Competência vale em
// todas. Origem e campanha são da aquisição: é lá que se compara canal e mídia.
// A fila não filtra por origem, porque a origem é um dos atributos do próprio
// escore. Os times filtram pelo time do closer.
const FILTROS_DA_ABA: Record<Chave, (keyof Filtros)[]> = {
  aquisicao: ['ano', 'mes', 'fonte', 'campanha'],
  fila: ['ano', 'mes'],
  times: ['ano', 'mes', 'time'],
}
const soDaAba = (f: Filtros, aba: Chave): Filtros =>
  Object.fromEntries(Object.entries(f).filter(([k, v]) => v && FILTROS_DA_ABA[aba].includes(k as keyof Filtros)))

function BarraFiltros({
  filtros,
  opcoes,
  ativo,
  campos,
  aoMudar,
}: {
  filtros: Filtros
  opcoes: OpcoesFiltro
  ativo: boolean
  campos: (keyof Filtros)[]
  aoMudar: (f: Filtros) => void
}) {
  const mudar = (campo: keyof Filtros) => (e: ChangeEvent<HTMLSelectElement>) =>
    aoMudar({ ...filtros, [campo]: e.target.value || undefined })
  const anos = [...new Set(opcoes.meses.map((m) => m.slice(0, 4)))]
  const mesesDoAno = opcoes.meses.filter((m) => m.startsWith(filtros.ano ?? '')).map((m) => m.slice(5, 7))
  const mudarAno = (e: ChangeEvent<HTMLSelectElement>) =>
    aoMudar({ ...filtros, ano: e.target.value || undefined, mes: undefined })
  const alterado = JSON.stringify(filtros) !== JSON.stringify(FILTROS_INICIAIS)
  return (
    <div className="filtros" aria-label="Filtros do painel">
      <div>
        <label htmlFor="f-ano">Ano</label>
        <select id="f-ano" value={filtros.ano ?? ''} onChange={mudarAno} disabled={!ativo}>
          <option value="">Todos</option>
          {anos.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="f-mes">Mês de competência</label>
        <select id="f-mes" value={filtros.mes ?? ''} onChange={mudar('mes')} disabled={!ativo || !filtros.ano}>
          <option value="">Todos</option>
          {mesesDoAno.map((m) => (
            <option key={m} value={m}>{NOMES_MES[Number(m) - 1]}</option>
          ))}
        </select>
      </div>
      {campos.includes('fonte') && (
        <div>
          <label htmlFor="f-fonte">Origem do lead</label>
          <select id="f-fonte" value={filtros.fonte ?? ''} onChange={mudar('fonte')} disabled={!ativo}>
            <option value="">Todas</option>
            {opcoes.fontes.map((o) => (
              <option key={o.valor} value={o.valor}>{o.rotulo}</option>
            ))}
          </select>
        </div>
      )}
      {campos.includes('campanha') && (
        <div>
          <label htmlFor="f-campanha">Campanha</label>
          <select id="f-campanha" value={filtros.campanha ?? ''} onChange={mudar('campanha')} disabled={!ativo}>
            <option value="">Todas</option>
            {opcoes.campanhas.map((o) => (
              <option key={o.valor} value={o.valor}>{NOME_OPCAO[o.valor] ?? o.rotulo}</option>
            ))}
          </select>
        </div>
      )}
      {campos.includes('time') && (
        <div>
          <label htmlFor="f-time">Time</label>
          <select id="f-time" value={filtros.time ?? ''} onChange={mudar('time')} disabled={!ativo}>
            <option value="">Todos</option>
            {(opcoes.times ?? []).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      )}
      <div className="filtros-acoes">
        <button type="button" onClick={() => aoMudar(FILTROS_INICIAIS)} disabled={!ativo || !alterado}>
          Limpar filtros
        </button>
        {!ativo && <span className="detalhe">Filtros exigem conexão com o banco.</span>}
      </div>
    </div>
  )
}

const consulta = (f: Filtros, atualizar: boolean) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v)
  if (atualizar) q.set('atualizar', '1')
  const s = q.toString()
  return s ? `?${s}` : ''
}

// Respostas já lidas nesta sessão, por combinação de filtros. O dado só muda
// quando o pipeline roda de novo; "Recarregar do banco" ignora este cache.
const JA_LIDAS = new Map<string, RespostaPainel>()

// Depois da primeira leitura, os meses do ano são buscados em segundo plano, um
// de cada vez: trocar o mês de competência passa a ser instantâneo. No servidor,
// essas combinações já estão no cache do S3, então a busca não consulta o Athena.
let preCarga: Promise<void> | null = null
function preCarregarMeses(meses: string[]) {
  preCarga ??= (async () => {
    for (const m of meses) {
      const chave = consulta({ ano: m.slice(0, 4), mes: m.slice(5, 7) }, false)
      if (JA_LIDAS.has(chave)) continue
      try {
        const { status, corpo } = await lerApi<RespostaPainel>(`api/painel${chave}`)
        if (status === 200 && 'painel' in corpo) JA_LIDAS.set(chave, corpo)
      } catch {
        return // sem servidor: não insiste
      }
    }
  })()
  return preCarga
}

export default function App() {
  const [pagina, setPagina] = useState<Chave>('aquisicao')
  const [painel, setPainel] = useState<Painel>(COPIA)
  const [fonte, setFonte] = useState<Fonte>({ tipo: 'carregando' })
  const [saude, setSaude] = useState<RespostaSaude | null>(null)
  const [testando, setTestando] = useState(false)
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_INICIAIS)
  const [opcoes, setOpcoes] = useState<OpcoesFiltro>(COPIA.opcoes ?? SEM_OPCOES)

  const mostrar = useCallback((corpo: RespostaPainel, doNavegador: boolean) => {
    const { painel: vivo, ...resto } = corpo
    setPainel(vivo)
    if (vivo.opcoes) setOpcoes(vivo.opcoes)
    setFonte({ tipo: 'athena', resposta: doNavegador ? { ...resto, cache: 'navegador' } : resto })
  }, [])

  const carregar = useCallback(async (atualizar: boolean, f: Filtros) => {
    // Combinação já vista nesta sessão: aparece na hora, sem ir ao servidor.
    const guardada = !atualizar && JA_LIDAS.get(consulta(f, false))
    if (guardada) return mostrar(guardada, true)
    setFonte({ tipo: 'carregando' })
    try {
      const { status, corpo } = await lerApi<RespostaPainel | { motivo: string; detalhe: string }>(
        `api/painel${consulta(f, atualizar)}`,
      )
      if (status !== 200 || !('painel' in corpo)) {
        const falha = corpo as { motivo: string; detalhe: string }
        setFonte({ tipo: 'copia', motivo: falha.motivo, detalhe: falha.detalhe })
        return
      }
      JA_LIDAS.set(consulta(f, false), corpo)
      mostrar(corpo, false)
      void preCarregarMeses(corpo.painel.opcoes?.meses ?? [])
    } catch (erro) {
      setFonte({ tipo: 'copia', motivo: erro instanceof Error ? erro.message : String(erro) })
    }
  }, [mostrar])

  const testar = useCallback(async () => {
    setTestando(true)
    try {
      setSaude((await lerApi<RespostaSaude>('api/saude')).corpo)
    } catch (erro) {
      setSaude({
        ok: false,
        banco: 'nexo_dw',
        regiao: '—',
        ms: 0,
        motivo: 'Sem servidor',
        detalhe: erro instanceof Error ? erro.message : String(erro),
      })
    } finally {
      setTestando(false)
    }
  }, [])

  useEffect(() => {
    void carregar(false, FILTROS_INICIAIS)
  }, [carregar])

  const filtrar = (f: Filtros) => {
    setFiltros(f)
    void carregar(false, f)
  }
  // Ao trocar de aba, os filtros que não existem nela são retirados; só há
  // nova consulta ao banco se algum deles estava em uso.
  const irPara = (aba: Chave) => {
    setPagina(aba)
    const restantes = soDaAba(filtros, aba)
    if (JSON.stringify(restantes) !== JSON.stringify(soDaAba(filtros, pagina))) filtrar(restantes)
  }

  const [tema, setTema] = useState<'light' | 'dark'>(() => {
    try {
      const salvo = localStorage.getItem('nexo-tema')
      if (salvo === 'light' || salvo === 'dark') return salvo
    } catch {}
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = tema
    try {
      localStorage.setItem('nexo-tema', tema)
    } catch {}
  }, [tema])
  // Com a cópia gravada não há banco para refiltrar; os filtros só ficam
  // desligados se a última leitura falhou e nenhuma veio do Athena.
  const filtrosAtivos = fonte.tipo !== 'copia'

  return (
    <>
      <div className="barra-topo">
        <div className="trilha">
          <span>Painéis</span>
          <span>/</span>
          <strong>Comercial</strong>
        </div>
        <div className="quem">
          Nexo Sistemas · dados sintéticos
          <button
            type="button"
            className="tema"
            onClick={() => setTema(tema === 'dark' ? 'light' : 'dark')}
            aria-label={tema === 'dark' ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'}
          >
            {tema === 'dark' ? '☀ Modo claro' : '☾ Modo escuro'}
          </button>
        </div>
      </div>

      <div className="pagina">
        <div className="cabecalho">
          <h1>Comercial</h1>
          <nav className="abas" aria-label="Seções do painel">
            {PAGINAS.map((p) => (
              <button
                key={p.chave}
                type="button"
                className={pagina === p.chave ? 'ativa' : undefined}
                aria-current={pagina === p.chave ? 'page' : undefined}
                onClick={() => irPara(p.chave)}
              >
                {p.nome}
              </button>
            ))}
          </nav>
          <div className="carimbo">
            Atualização
            <strong>{painel.geradoEm}</strong>
          </div>
        </div>

        <Conexao
          fonte={fonte}
          saude={saude}
          testando={testando}
          aoTestar={() => void testar()}
          aoAtualizar={() => void carregar(true, filtros)}
        />

        <BarraFiltros
          filtros={filtros}
          opcoes={opcoes}
          ativo={filtrosAtivos}
          campos={FILTROS_DA_ABA[pagina]}
          aoMudar={filtrar}
        />

        {pagina === 'aquisicao' && <PaginaAquisicao painel={painel} />}
        {pagina === 'fila' && <PaginaFila fila={painel.fila} totalOportunidades={painel.resumo.oportunidades} />}
        {pagina === 'times' && <PaginaTimes times={painel.times} />}

        <footer>
          Dados sintéticos, gerados por <code>etapa-2/gerar_bases.py</code> com semente fixa. Os números
          são lidos no Amazon Athena, sobre o modelo estrela <code>nexo_dw</code>, pelas consultas de{' '}
          <code>etapa-5/painel/servidor/consultas.ts</code> — as mesmas definições de{' '}
          <code>etapa-3/sql/03_perguntas.sql</code>.
        </footer>
      </div>
    </>
  )
}
