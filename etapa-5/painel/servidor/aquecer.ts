// Deixa prontas, no cache do S3, as combinações de filtro mais usadas.
//
//    npm run aquecer
//
// Roda depois de cada carga do pipeline (e de cada publicação): o painel abre e
// troca de mês, origem ou time sem esperar o Athena. As combinações que não
// estão aqui continuam funcionando — só pagam a consulta na primeira vez.
//
// São 19 combinações de 13 consultas cada: cerca de um minuto e um centavo de dólar.

import { responderApi } from './api'

const ANO = '2026'
const MESES = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const combinacoes: Record<string, string>[] = [
  { ano: ANO },
  ...MESES.map((mes) => ({ ano: ANO, mes })),
  ...['meta_ads', 'organico', 'indicacao', 'direto'].map((fonte) => ({ ano: ANO, fonte })),
  ...['Pequeno Varejo', 'Contas Corporativas'].map((time) => ({ ano: ANO, time })),
]

const inicio = Date.now()
let lidas = 0
for (const filtros of combinacoes) {
  const resposta = await responderApi('/api/painel', new URLSearchParams(filtros))
  const corpo = JSON.parse(resposta!.corpo) as { cache?: string; motivo?: string }
  if (resposta!.status !== 200) throw new Error(`${JSON.stringify(filtros)}: ${corpo.motivo}`)
  if (!corpo.cache) lidas++
  console.log(`${corpo.cache ? 'já no cache' : 'lida no Athena'}  ${new URLSearchParams(filtros)}`)
}
console.log(
  `\n${combinacoes.length} combinações prontas, ${lidas} lidas agora no Athena, em ${((Date.now() - inicio) / 1000).toFixed(0)} s.`,
)
