:::meta
instituicao: Pontifícia Universidade Católica de Minas Gerais
curso: Tecnologia em Banco de Dados - EAD
unidade: Graduação Virtual
titulo: Plataforma de dados para priorização de leads e análise do custo de aquisição de clientes
etapa: Etapa 5 — Análise e visualização dos dados
autores: Alberto Santana Santos; Alessandro Junio Lopes Rodrigues; Gabriel Figueiredo do Nascimento; João Victor de Andrade Guedes; Lucas Naves da Silveira; Luiza Gonçalves Zacarias
local: Belo Horizonte
ano: 2026
natureza: Projeto apresentado ao Curso de Tecnologia em Banco de Dados da Pontifícia Universidade Católica de Minas Gerais, como requisito parcial da Etapa 5 do Projeto de Big Data Analytics — Eixo 4.
orientador: Prof. Marco Paulo
quebra_secao: sim
:::

:::resumo
Este projeto constrói, para a Nexo Sistemas, empresa fictícia de software de gestão por assinatura voltado ao pequeno varejo, uma plataforma de dados na nuvem da Amazon Web Services (AWS) que reúne três origens até então isoladas — a plataforma de anúncios Meta Ads, o sistema de gestão de clientes (CRM) e as planilhas de metas e comissão do time comercial — para responder a duas perguntas de negócio: como ordenar a fila de atendimento pela chance de conversão de cada oportunidade e quanto custa conquistar um cliente em cada canal e em cada plano. Os dados, sintéticos, cobrem o ano de 2026 e reproduzem a estrutura do negócio. As origens são gravadas em camada bruta no Amazon S3, transformadas em modelo estrela por um job do AWS Glue, orquestradas pelo AWS Step Functions e consultadas pelo Amazon Athena. O Amazon CloudWatch monitora a carga: um painel mostra o volume processado, o tempo, a conferência entre origem e destino e cada falha, com o código e a causa, e um teste provoca todos os tipos de erro previstos para comprovar o monitoramento. Os resultados chegam ao time comercial por um painel web próprio, escrito em TypeScript e publicado no AWS Lambda, que consulta o Athena e permite filtrar por competência, origem do lead, campanha e time. As análises mostram que a oportunidade atendida na primeira hora converte 4,6%, contra 1,1% depois de três dias; que a fila pode ser ordenada por 35 combinações de atributos, das quais doze convertem acima da média com 95% de confiança; e que o custo de aquisição varia de R$ 1.188 a R$ 1.984 entre as campanhas, enquanto praticamente não varia entre os planos. Testes qui-quadrado indicam que, dos quatro atributos usados no escore da fila, só a origem e a temperatura do lead fazem diferença relevante, o que permite simplificar o critério de atendimento.
Palavras-chave: Big data. Computação em nuvem. Modelo dimensional. Visualização de dados. Custo de aquisição de clientes.
Keywords: Big data. Cloud computing. Dimensional model. Data visualization. Customer acquisition cost.
:::


# 1 INTRODUÇÃO

Castells (1999) caracteriza a sociedade contemporânea como uma sociedade em rede: a informação se torna a matéria-prima da atividade econômica, e a rede, viabilizada pelas tecnologias de informação e comunicação, passa a ser a forma predominante de organizar a produção, o trabalho e o consumo. Nessa configuração, a tecnologia não é algo que se acrescenta a um negócio já formado — é em torno dela que o negócio se estrutura.

A Nexo Sistemas, organização **fictícia** tomada como objeto deste projeto, vende software de gestão por assinatura para pequenas empresas do varejo e se caracteriza como empresa dessa sociedade em rede em todas as frentes. Vende à distância, sem visita presencial; entrega um produto que só funciona em nuvem; e encontra seus clientes por busca e anúncio na internet, em plataformas de mídia cujas regras não controla. Mais do que isso, o que ela vende é a digitalização de outros negócios: cada contrato fechado tira um pequeno lojista do caderno e da planilha e o coloca num sistema conectado.

O projeto consiste em construir, para ela, uma plataforma de dados que reúna informações hoje espalhadas em sistemas separados, de modo que a empresa consiga priorizar o atendimento aos interessados com maior chance de fechar negócio e saber quanto custa, em cada canal, conquistar um cliente.

Na Etapa 3, essa plataforma foi implementada na Amazon Web Services (AWS): os dados das três origens passam por uma camada bruta, são transformados em modelo estrela e respondem às duas perguntas de negócio. Esta Etapa 4 trata de saber se ela continua funcionando. Um *pipeline* que roda sem ninguém olhar precisa avisar quando falha, quanto tempo leva, quanto dado movimenta e, principalmente, se o que chegou ao destino é o mesmo que saiu da origem. O capítulo 10 define a ferramenta escolhida para isso, o Amazon CloudWatch, os indicadores monitorados e a forma como foram implantados e configurados; os capítulos anteriores foram atualizados para refletir as mudanças que a observabilidade trouxe ao fluxo de controle e aos custos.

# 2 A EMPRESA

## 2.1 Ramo de atuação, porte e produtos

A Nexo Sistemas atua no ramo de desenvolvimento e licenciamento de software. Seu produto reúne frente de caixa, controle de estoque, emissão de notas fiscais e gestão financeira, e é vendido por assinatura mensal. Foi fundada em 2016, fica em Belo Horizonte e opera de forma remota: a venda é feita à distância, por um time comercial próprio, e a implantação acontece sem visita presencial.

A empresa tem **70 funcionários**: 30 na área comercial, 18 em desenvolvimento, 12 em suporte e 10 no administrativo, financeiro e tecnologia da informação (TI). Atende cerca de 2.500 clientes e fecha aproximadamente mil novos contratos por ano, com receita anual em torno de R$ 10,9 milhões. Pelo número de funcionários e pelo faturamento, é classificada como **média empresa**.

São vendidos três planos de assinatura, que se diferenciam pelo porte do cliente e pelos recursos liberados (Quadro 1).

^Quadro 1 – Produtos comercializados
| Plano | Mensalidade (R$) | Perfil de cliente | Clientes ativos |
|---|---|---|---|
| Essencial | 190 | Microempresas e autônomos | 1.100 |
| Profissional | 390 | Pequenas empresas | 1.150 |
| Corporativo | 990 | Médias empresas e redes de lojas | 250 |
!Fonte: elaborado pelos autores (2026).


## 2.2 Recursos de TI

A empresa não tem servidores próprios. O produto e os sistemas internos rodam em nuvem contratada como serviço, e o hardware se resume aos *notebooks* dos funcionários, aos *headsets* do time comercial e ao *link* de internet da sede.

Em software, a operação comercial se apoia em três fontes de informação, mantidas separadamente, que serão as origens de dados do projeto:
- **CRM** (*Customer Relationship Management*, sistema de gestão do relacionamento com o cliente), com os contatos, as oportunidades e as etapas da venda;
- **Plataforma de anúncios**, com o quanto foi investido e o que cada campanha trouxe;
- **Planilhas do time comercial**, com as metas de cada vendedor, as faixas de comissão e a apuração refeita à mão todo mês.

Há ainda a base de uso do próprio produto, que registra o que cada cliente faz no sistema. É a maior de todas em quantidade de registros, mas hoje não é aproveitada fora do suporte.

Em serviços de TI, quase tudo é contratado por assinatura, mais o suporte técnico terceirizado e a hospedagem em nuvem. A equipe de tecnologia cuida só do produto: não existe ninguém dedicado a dados na operação comercial.

# 3 O PROBLEMA

A Nexo recebe cerca de 3.000 oportunidades de venda por mês e fecha negócio com 3% delas. O time comercial atende por ordem de chegada, e não por quem tem mais chance de comprar, simplesmente porque não existe critério para ordenar a fila: 31% do que entra não recebe nenhum contato em 72 horas, justo o período em que o interesse ainda está quente.

Ao mesmo tempo, o custo para conquistar um cliente — somando o investimento em anúncios e a comissão paga na venda — subiu de R$ 900 para R$ 1.450 em dois anos, e a empresa não consegue dizer qual canal ou qual plano está puxando essa alta. O motivo é sempre o mesmo: o investimento em anúncio está numa plataforma, o histórico da negociação está no CRM, as metas e a comissão estão em planilhas, e nada disso se conversa. Pelo mesmo motivo, a comissão do time comercial é reapurada à mão a cada virada de mês.

O projeto pretende responder a duas perguntas: como ordenar a fila de atendimento por chance de conversão, e quanto custa conquistar um cliente em cada canal e em cada plano. Para isso, os dados do funil serão gerados de forma sintética, reproduzindo só a estrutura do negócio.

# 4 A EMPRESA E A SOCIEDADE DIGITAL

Hoje a Nexo usa tecnologia só para operar, não para decidir. Com a plataforma de dados, isso muda de três formas. O trabalho do vendedor muda, porque ele deixa de escolher a quem ligar e passa a seguir uma fila ordenada. As competências mudam, porque a empresa vai precisar de gente de dados, função que hoje não existe. E a responsabilidade aumenta, porque juntar num só lugar os dados de todos os sistemas cria um ponto único de risco, o que exige controle de acesso e regra clara sobre por quanto tempo cada dado é guardado.

Do lado da sociedade, o ponto sensível é quem a empresa decide atender primeiro. Uma fila ordenada por potencial econômico tende a priorizar o cliente maior e deixar o microempreendedor para o final — justamente quem mais ganharia com o controle que o produto oferece. Por isso o grupo assume desde já duas regras: a ordenação organiza a fila, mas não exclui ninguém dela, garantindo um prazo máximo para o primeiro contato; e o critério usado para ordenar fica documentado e aberto ao time comercial. Vale lembrar ainda que a lei brasileira garante ao titular dos dados o direito de pedir revisão de decisões tomadas unicamente com base em tratamento automatizado (BRASIL, 2018, art. 20).

Na outra direção, a sociedade digital também mexe com a empresa. Mudanças em obrigações fiscais eletrônicas provocam picos de procura por sistemas de gestão, e ela precisa antecipar isso para dimensionar equipe e verba de anúncio. E como depende de plataformas de mídia cujas regras mudam sem aviso, seu custo de aquisição é em parte decidido por terceiros — o que reforça a necessidade de ter medição própria.

# 5 BASES DE DADOS

## 5.1 Origens e conteúdo

Como a Nexo é fictícia, os dados das três origens foram gerados por um programa em Python, com semente fixa: rodar de novo produz exatamente os mesmos arquivos. A janela de análise é o ano de 2026, de janeiro a dezembro, com novembro e dezembro de 2025 também simulados para que o funil já chegue cheio em janeiro. Até a Etapa 4, a janela era de seis meses, de março a agosto; ela foi ampliada na Etapa 5, pelo mesmo programa e com os mesmos parâmetros do caso (seção 11.10). Nessa janela, os arquivos reproduzem o volume, a conversão e o atraso no atendimento descritos no capítulo 3: 2.984 oportunidades por mês, 31,0% sem nenhum contato em 72 horas e 2,98% de conversão de oportunidade em contrato entre as criadas de janeiro a setembro, os meses cujas oportunidades tiveram tempo de chegar ao fechamento dentro da janela. O custo de aquisição gerado fica entre R$ 895 e R$ 1.157 ao mês, abaixo dos R$ 1.450 citados no caso, valor que se refere ao fim de um período de dois anos que a janela simulada não cobre.

Cada origem vem no formato do próprio sistema, e não num formato já pronto para análise. A Meta informa o valor gasto como texto e identifica a campanha por um código numérico de dezoito dígitos; o CRM não guarda esse código, apenas a identificação de origem do link, a UTM (*Urchin Tracking Module*). Entre os *leads* pagos, 1,4% chegam sem UTM alguma e 0,3% chegam com o texto “{{campaign.name}}” literal, um marcador que a plataforma deixou de substituir. Na base usada até a Etapa 4, essas parcelas eram de 6,8% e 2,0%; a falha foi tratada na origem, no modelo de URL das campanhas, e a base atual já reflete a correção. As planilhas comerciais, por sua vez, são tabelas digitadas à mão, sem chave que as ligue ao CRM além do código do colaborador. Resolver essas diferenças é justamente o trabalho do processo de integração. O Quadro 2 resume os arquivos de cada origem.

^Quadro 2 – Bases de dados de origem
| Origem | Arquivos | Conteúdo | Registros |
|---|---|---|---|
| CRM | oportunidades | Oportunidades com origem, UTM, datas de criação, primeiro contato e fechamento, responsáveis, resultado e plano contratado | 36.654 |
| CRM | equipe_comercial | Cadastro do time comercial, com função, nível (tier) e data de admissão | 30 |
| Meta Ads | insights_campanhas_diario | Impressões, cliques, leads e valor gasto, por campanha e dia | 1.825 |
| Planilhas comerciais | metas_mensais | Meta mensal de cada colaborador, por tipo de meta | 360 |
| Planilhas comerciais | faixas_comissao | Percentual de comissão por faixa de venda anual, com a trava de caixa | 5 |
| Planilhas comerciais | regras_bonus | Regras de bônus por papel do time comercial | 6 |
!Fonte: elaborado pelos autores (2026).


## 5.2 Ferramenta utilizada na geração

Os dados não foram baixados de nenhuma fonte: foram escritos por um programa, e esse programa foi construído com apoio de ferramenta de inteligência artificial generativa. O grupo utilizou o **Claude**, da Anthropic, pelo assistente de linha de comando Claude Code, com o modelo Opus, em **plano pago** — o plano gratuito não dá acesso a essa ferramenta.

O trabalho não partiu de um único comando. Foi conduzido em várias sessões: o grupo escreveu primeiro as regras do negócio e os números do caso, a ferramenta produziu o programa gerador, e cada rodada foi conferida contra os números declarados no capítulo 3, com ajuste do programa quando o resultado divergia. O pedido central, consolidado, foi o seguinte:

> Escreva um programa em Python, com semente fixa, que gere as bases sintéticas de três origens de uma empresa de software de gestão vendido por assinatura: o CRM, com oportunidades percorrendo um funil de nove fases, atendidas por pré-vendedores e vendedores de níveis diferentes; a plataforma de anúncios da Meta, com desempenho diário por campanha; e as planilhas do time comercial, com metas mensais, faixas de comissão e regras de bônus. Cada arquivo deve sair no formato do próprio sistema de origem, e não num formato já pronto para análise: o valor gasto da Meta como texto, a campanha identificada por código numérico, e o CRM guardando apenas a UTM — com 7% dos leads pagos chegando sem UTM e 2% com o marcador de campanha não substituído. A janela é de seis meses, de março a agosto de 2026, com dois meses anteriores simulados para o funil chegar cheio. O resultado precisa reproduzir os números do caso: cerca de 3.000 oportunidades por mês, 3% de conversão de oportunidade em contrato e 31% sem nenhum contato em 72 horas.

O programa resultante está no repositório indicado no capítulo 12, com a semente fixada, de modo que qualquer pessoa pode executá-lo e obter exatamente os mesmos arquivos.

Na Etapa 5, o mesmo programa foi executado de novo com dois parâmetros alterados: a janela, ampliada para janeiro a dezembro de 2026, e as parcelas de *leads* pagos sem UTM e com o marcador não substituído, reduzidas de 7% e 2% para 1,5% e 0,3%. A execução é feita por um *script* que só ajusta esses parâmetros, sem alterar o programa original (etapa-5/gerar_bases_2026.py), e produz os arquivos descritos no Quadro 2.

# 6 MODELAGEM DOS DADOS

## 6.1 Modelo conceitual

A Figura 1 representa o negócio como conjuntos de entidades e as relações entre eles. Três relações são centrais para o problema. A ligação entre campanha e oportunidade é opcional, porque parte das oportunidades chega sem origem — é por isso que hoje não se sabe o custo de aquisição por canal. A oportunidade é atendida por dois colaboradores, o pré-vendedor que faz o primeiro contato e o vendedor que fecha, e só a oportunidade ganha registra o plano contratado e o valor do contrato. Por fim, cada colaborador tem uma meta por mês, o que liga o time comercial às planilhas e permite apurar a comissão sobre o que foi assinado.

^Figura 1 – Modelo conceitual
@figuras/etapa4_fig1.png | 16
!Fonte: elaborado pelos autores (2026).


## 6.2 Modelo do armazém de dados

No destino, os dados são organizados em modelo estrela: tabelas de fato, que registram os acontecimentos medidos, cercadas por tabelas de dimensão, que descrevem por quais ângulos esses fatos são analisados (KIMBALL; ROSS, 2013). O Quadro 3 lista as sete tabelas. Os três fatos não são do mesmo tipo, e isso define como cada um é carregado. O fato da oportunidade é um *snapshot* acumulado: a mesma linha guarda as datas de criação, de primeiro contato e de fechamento, e é atualizada conforme a negociação avança — no *pipeline*, isso se resolve regravando a tabela inteira a cada carga, o que é viável pelo volume do projeto. O fato do investimento é transacional diário, uma linha por campanha e dia, que nunca muda depois de gravada. O fato da meta é um *snapshot* periódico, fechado uma vez por mês.

^Quadro 3 – Tabelas do armazém de dados
| Tabela | Tipo | Uma linha por | Uso no problema |
|---|---|---|---|
| fato_oportunidade | Fato — snapshot acumulado | Oportunidade | Tempo até o primeiro contato e conversão por canal, plano e perfil — base para ordenar a fila |
| fato_investimento_anuncio | Fato — transacional diário | Campanha por dia | Investimento em mídia por campanha — base do custo de aquisição |
| fato_meta_vendedor | Fato — snapshot periódico | Colaborador por mês | Meta mensal de cada colaborador — base do comparativo entre meta e realizado, exibido no painel (capítulo 11) |
| dim_data | Dimensão | Dia | Calendário comum a todos os fatos |
| dim_campanha | Dimensão | Campanha | Plataforma, nome e objetivo; o nome da campanha é comparado à UTM da oportunidade, o que liga o anúncio à oportunidade; os canais sem mídia (orgânico e indicação) e os dois casos de erro de rastreio são membros próprios |
| dim_plano | Dimensão | Plano | Mensalidade e perfil de cliente |
| dim_colaborador | Dimensão | Colaborador | Função, nível (tier) e time |
!Fonte: elaborado pelos autores (2026).


A dimensão do plano não vem de nenhuma das três origens: é uma tabela de referência, com os três planos do Quadro 1, carregada uma única vez. As demais dimensões são extraídas das origens e mantidas sem histórico de alteração nesta etapa, o que é suficiente porque a janela de dados é de um ano e nenhum atributo dimensional muda dentro dela. As tabelas de faixas de comissão e de regras de bônus não foram levadas ao modelo estrela: são parâmetros de cálculo, com poucas linhas, e permanecem na camada bruta, de onde são lidas quando a comissão é apurada (seção 9.3).

# 7 ARQUITETURA E INTEGRAÇÃO

## 7.1 Infraestrutura

A arquitetura implementada nesta etapa é inteiramente *serverless*: nenhum componente fica ligado esperando trabalho, e cada serviço cobra apenas pela execução ou pelo dado que lê. O Quadro 4 resume as escolhas. A seção 7.4 explica por que ela substitui a arquitetura proposta na Etapa 2.

^Quadro 4 – Componentes da arquitetura
| Componente | Escolha | Motivo |
|---|---|---|
| Nuvem | AWS, pelo laboratório do AWS Academy, região Norte da Virgínia (us-east-1) | O laboratório dá à turma um orçamento fechado e só libera as regiões us-east-1 e us-west-2 |
| Armazenamento | Amazon S3, bucket nexo-eixo4-dados, com os prefixos raw/ (camada bruta), dw/ (modelo estrela), scripts/ (código do job) e athena-results/ | Guarda os arquivos como chegaram, separados por origem e dia, o que permite reprocessar |
| Catálogo | AWS Glue Data Catalog, com os bancos nexo_raw e nexo_dw; partições declaradas por partition projection | Dispensa o crawler e o comando MSCK REPAIR TABLE a cada carga (AMAZON WEB SERVICES, [2026b]) |
| Transformação | Job AWS Glue do tipo Python Shell (nexo-estrela), com 1/16 de DPU (Data Processing Unit, a unidade de capacidade cobrada pelo Glue) e as bibliotecas pandas e pyarrow | A base inteira tem menos de 12 MB; um cluster Spark custaria mais do que o restante do projeto |
| Formato analítico | Apache Parquet | Formato colunar: os mesmos dados caem de 11,2 MB em CSV (Comma-Separated Values) para 639 KB |
| Consulta | Amazon Athena | SQL (Structured Query Language) padrão diretamente sobre o S3, cobrado por byte lido |
| Orquestração | AWS Step Functions, máquina de estados nexo-carga, tipo STANDARD | Chama o Athena e o Glue nativamente, com repetição e desvio de erro por passo |
| Observabilidade | Amazon CloudWatch, painel nexo-observabilidade | Recebe as métricas que o Step Functions, o Athena e o S3 já publicam e o log do job, sem agente nem servidor (capítulo 10) |
| Permissões | Role LabRole, já existente no laboratório | O Learner Lab não permite criar novas roles |
| Linguagens e bibliotecas | Python (pandas, boto3) e SQL | Particionamento, envio e criação dos recursos em Python; definição das tabelas e perguntas em SQL |
| Repositório | GitHub | Os recursos da AWS são criados por script ou por linha de comando, a partir do repositório, e não por formulário do console |
!Fonte: elaborado pelos autores (2026).


## 7.2 Processo de integração

O processo, representado na Figura 2 e detalhado no Quadro 5, tem seis passos. Cada um é executado por um *script* versionado no repositório, de modo que o que está no código é exatamente o que rodou na AWS e pode ser recriado do zero quando a sessão do laboratório expira.

^Quadro 5 – Passos do processo de integração
| Passo | O que acontece | Script |
|---|---|---|
| 1. Particionamento | Os seis CSVs das origens são reorganizados em uma pasta por dia (dt=AAAA-MM-DD), ou por mês no caso das metas; cadastros e tabelas de referência ficam sem partição | particionar.py |
| 2. Envio | Os 780 arquivos resultantes sobem para o prefixo raw/ do bucket | subir_s3.py |
| 3. Camada bruta | Seis tabelas externas são declaradas no banco nexo_raw sobre esses arquivos | sql/01_raw.sql, executado por rodar_athena.py |
| 4. Transformação | O job nexo-estrela lê a camada bruta e grava as sete tabelas do modelo estrela em Parquet, no prefixo dw/ | glue/job_estrela.py, criado por criar_job_glue.py |
| 5. Modelo estrela | Sete tabelas externas são declaradas no banco nexo_dw sobre os Parquet | sql/02_estrela.sql, executado por rodar_athena.py |
| 6. Consultas | As perguntas de negócio são respondidas sobre o modelo estrela | sql/03_perguntas.sql |
!Fonte: elaborado pelos autores (2026).


A partição por dia segue a forma como o dado chegaria de verdade: cada extração diária grava uma pasta nova sem reescrever o passado, o que torna a carga incremental e permite reprocessar um único dia trocando uma pasta. Ela também prepara o projeto para o volume de produção, já que o Athena, ao filtrar por período, só abre as pastas daquele período. Com 11,2 MB, porém, a economia ainda é irrelevante, porque o Athena cobra no mínimo 10 MB por consulta (AMAZON WEB SERVICES, [2026c]).

Toda a camada bruta é declarada como texto. Ela guarda o dado como o sistema de origem entregou, e converter tipo é trabalho da transformação: se a conversão acontecesse na leitura, um valor inesperado quebraria a ingestão em vez de aparecer como problema de qualidade. É no *job* que o valor gasto da Meta, que chega como texto, vira número; que cada oportunidade é ligada à sua campanha pela UTM; que as oportunidades sem campanha viram membros próprios da dimensão de campanha, em vez de nulos — orgânico e indicação, que não passam por anúncio, e os dois casos de erro de rastreio, a UTM vazia e o marcador não substituído; e que se calcula o tempo até o primeiro contato.

Os passos são idempotentes. O particionamento refaz a pasta de saída do zero, o envio pula o arquivo que já está no destino com o mesmo tamanho, e o *job* regrava as tabelas inteiras a cada execução. Rodar o processo de novo nunca duplica dado. O *job*, além disso, roda também na máquina local, sem nenhuma conta da AWS, o que permitiu depurar toda a transformação antes de gastar o primeiro centavo do orçamento.

^Figura 2 – Arquitetura do processo de integração
@figuras/etapa4_fig2.png | 16
!Fonte: elaborado pelos autores (2026).


## 7.3 Fluxo de controle

A máquina de estados nexo-carga, no AWS Step Functions, executa o passo 4 e confere o resultado dos passos 3 e 5, que já devem ter sido executados antes, porque são eles que declaram as tabelas consultadas. O fluxo não se limita a rodar o *job*: confere, no Athena, que havia dado para transformar, que a transformação de fato gravou alguma coisa, porque um *job* pode terminar com sucesso e não gravar nada, e, desde esta etapa, que o destino recebeu exatamente o que saiu da origem. O Quadro 6 descreve os quinze estados: onze formam o caminho de uma carga bem-sucedida e quatro são estados de falha, um para cada motivo de reprovação.

^Quadro 6 – Estados da máquina nexo-carga
| Estado | Função |
|---|---|
| ValidarCamadaBruta | Conta as linhas de nexo_raw.crm_oportunidades no Athena |
| LerContagemBruta | Lê o resultado da contagem |
| HaDadoBruto | Se a contagem for zero, encerra com falha: não adianta transformar o vazio |
| ConstruirEstrela | Executa o job nexo-estrela e espera o seu fim |
| ValidarEstrela | Conta as linhas de nexo_dw.fato_oportunidade |
| LerContagemEstrela | Lê o resultado |
| EstrelaConsistente | Se a contagem for zero, encerra com falha |
| ConferirOrigemDestino | Compara, no Athena, a contagem de registros e a soma do investimento entre a camada bruta e o modelo estrela (seção 10.5) |
| LerDivergencias | Lê quantas verificações divergiram |
| OrigemBateComDestino | Se houver qualquer divergência, encerra com falha |
| CargaConcluida | Sucesso |
| FalhaSemDadoBruto | Falha: a camada bruta está vazia |
| FalhaNaTransformacao | Falha: o job do Glue não terminou bem; a mensagem inclui o erro capturado |
| FalhaEstrelaVazia | Falha: o job terminou, mas não gravou nenhuma oportunidade |
| FalhaDivergencia | Falha: origem e destino não batem (erro OrigemDestinoDivergentes) |
!Fonte: elaborado pelos autores (2026).


O passo do Glue repete até três vezes quando a falha é de concorrência, já que o laboratório permite uma execução simultânea, e desvia para um estado de falha explícito em qualquer outro erro. Na Etapa 3, a mensagem desse estado era um texto fixo, que apontava o log do *job*; ela foi trocada por uma mensagem montada a partir do erro capturado, porque o texto fixo mentia quando o motivo era outro, como um *job* que nem chegou a existir e, portanto, não deixou log nenhum. Foi escolhido o tipo STANDARD, e não o EXPRESS, porque só ele permite esperar de forma síncrona o fim do *job* do Glue.

## 7.4 Mudanças em relação às etapas anteriores

O documento entregue na Etapa 2 propunha o Apache Airflow numa máquina Amazon EC2 e o PostgreSQL no Amazon RDS, ambos ligados sob demanda. Na implementação, esse desenho se mostrou incompatível com o laboratório. O próprio ambiente informa que, ao fim de cada sessão, as instâncias EC2 são paradas e religadas automaticamente na sessão seguinte, e a AWS religa sozinha uma instância RDS parada depois de sete dias (AMAZON WEB SERVICES, [2026a]). Um desenho baseado em servidores voltaria a ligar sem ninguém pedir e consumiria o orçamento de US$ 50 sem uso.

O S3, o Glue, o Athena e o Step Functions não têm nada que ligue sozinho. A troca, portanto, não foi preferência: entre um desenho que o ambiente não sustenta e um que custa centavos, a escolha é técnica. O que muda em cada componente, em relação às propostas registradas nos documentos das Etapas 1 e 2:
- **Orquestração:** sai o Airflow e entra o Step Functions. Também não se usou o Glue Workflow, previsto na Etapa 1, porque ele só orquestra recursos do próprio Glue, e este fluxo precisa chamar o Athena para validar a entrada e a saída.
- **Banco de dados:** sai o PostgreSQL no RDS e entram as tabelas externas do Athena sobre o S3. O modelo estrela do capítulo 6 foi mantido sem alteração, com as mesmas três tabelas de fato e quatro de dimensão.
- **Camadas:** a Etapa 1 previa três camadas (bronze, prata e ouro). Pelo volume do projeto, a limpeza e a padronização são feitas dentro do próprio *job*, e o dado passa da camada bruta (raw/) diretamente ao modelo estrela (dw/), sem uma camada intermediária gravada.
- **Qualidade e observabilidade:** a conferência entre origem e destino, que o documento da Etapa 3 deixava como próximo passo, passou a rodar dentro do próprio fluxo, e não como relatório lido depois: a carga só é declarada concluída se origem e destino baterem (capítulo 10).
- **Catálogo:** a Etapa 1 previa um Glue *Crawler*. Ele cobra por execução e precisaria rodar a cada carga para descobrir partições novas; a *partition projection* declara a faixa de datas na própria definição da tabela, sem custo.

# 8 CUSTOS

O projeto continua sujeito ao orçamento fechado de **US$ 50** do laboratório do AWS Academy. O documento da Etapa 2 estimava gastar cerca de US$ 9 de setembro a dezembro com a EC2 e o RDS ligados sob demanda, e US$ 77 se as máquinas ficassem sempre ligadas, o que estouraria o orçamento. A arquitetura implementada eliminou esse risco: como nada fica ligado, o custo depende só do que é executado, e uma execução completa custa frações de centavo. O Quadro 7 mostra o gasto real, pelos preços da região us-east-1 (AMAZON WEB SERVICES, [2026c], [2026d], [2026e], [2026f]).

^Quadro 7 – Custo real da implementação (us-east-1)
| Item | Preço | Gasto |
|---|---|---|
| Armazenamento no Amazon S3 (cerca de 12 MB) | US$ 0,023 por GB ao mês | menos de US$ 0,01 por mês |
| Definição de tabelas no Athena | comando de definição não é cobrado | zero |
| Consultas no Athena | US$ 5 por TB lido, mínimo de 10 MB por consulta | cerca de US$ 0,0002 por execução do conjunto de perguntas |
| Job do Glue (Python Shell, 1/16 de DPU, 52 segundos) | US$ 0,44 por DPU-hora | cerca de US$ 0,0004 por execução |
| AWS Step Functions | US$ 0,025 por mil transições; as primeiras 4.000 do mês são gratuitas | zero: cada execução bem-sucedida usa onze estados |
| Amazon CloudWatch: métricas dos serviços, painel, alarme e log | métricas publicadas pelos próprios serviços não são cobradas; os três primeiros painéis, dez alarmes e 5 GB de log por mês estão na franquia gratuita | praticamente zero: um painel e um alarme, sem métrica própria, e algumas centenas de KB de log por execução; cada bloco de log do painel cobra US$ 0,005 por GB lido a cada abertura |
| Total gasto até aqui |  | menos de US$ 0,10 dos US$ 50 |
!Fonte: elaborado pelos autores com base em Amazon Web Services ([2026c], [2026d], [2026e], [2026f]).


O formato colunar é o que mantém as consultas baratas: como o Athena cobra pelo que lê, ler 639 KB de Parquet em vez de 11,2 MB de CSV reduz o volume varrido em cerca de 17 vezes. Neste volume, todas as consultas ficam abaixo do mínimo cobrado de 10 MB, mas o desenho já é o que manteria o custo baixo com o volume real da empresa. O risco de esquecimento, que na Etapa 2 era o principal, deixou de existir: não há máquina para esquecer ligada.

# 9 IMPLEMENTAÇÃO E RESULTADOS

Os números deste capítulo foram apurados sobre a base de 2026 inteiro, carregada na Etapa 5 (seção 11.10). As mesmas consultas, executadas na Etapa 3 sobre a base de março a agosto, constam do documento daquela etapa.

## 9.1 Verificações

Cada passo do processo foi conferido contra os arquivos de origem. O Quadro 8 reúne as verificações.

^Quadro 8 – Verificações da implementação
| Verificação | Resultado |
|---|---|
| Linhas lidas na camada bruta | 36.654 oportunidades, 1.825 registros de investimento, 360 metas, 30 colaboradores, 5 faixas de comissão e 6 regras de bônus — idênticos aos CSVs do Quadro 2 |
| Partições encontradas sem crawler | 400 dias no CRM, 365 dias na Meta Ads e 12 meses nas metas |
| Execução do job do Glue | Concluída com sucesso em 52 segundos |
| Tabelas gravadas no modelo estrela | 7 tabelas: fato_oportunidade com 36.654 linhas, fato_investimento_anuncio com 1.825, fato_meta_vendedor com 360, dim_data com 401, dim_colaborador com 30, dim_campanha com 9 e dim_plano com 3 |
| Compressão de CSV para Parquet | 11,2 MB para 639 KB |
| Execução da máquina de estados | Concluída com sucesso, onze estados |
| Conferência entre origem e destino | Nenhuma divergência nas quatro verificações executadas pelo fluxo; a quinta, só de análise, também bate (seção 10.5) |
!Fonte: elaborado pelos autores (2026).

## 9.2 Pergunta 1: como ordenar a fila de atendimento

A primeira consulta mede o efeito do tempo de resposta sobre a conversão. O resultado, na Tabela 1, sustenta a proposta de ordenar a fila: quem é contatado na primeira hora converte 4,98%, e quem espera mais de 72 horas converte 1,11%, menos de um quarto disso. Das 36.654 oportunidades, 31,2% ficaram sem contato em 72 horas, o mesmo patamar de 31% descrito no capítulo 3, e a mediana do tempo até o primeiro contato é de 10 horas. A Tabela 1 considera todas as oportunidades gravadas no CRM: as 35.802 criadas em 2026 e as 852 criadas nos dois meses de aquecimento que ainda estavam abertas em janeiro. Entre as criadas em 2026, a conversão é de 2,73%, porque as do fim do ano ainda estavam em negociação quando a base foi fechada; entre as criadas de janeiro a setembro, que tiveram tempo de fechar, ela é de 2,98%, o valor citado na seção 5.1.

^Tabela 1 – Conversão por tempo até o primeiro contato
| Tempo até o primeiro contato | Oportunidades | Contratos | Conversão (%) |
|---|---|---|---|
| Até 1 hora | 12.718 | 633 | 4,98 |
| De 1 a 24 horas | 8.390 | 275 | 3,28 |
| De 24 a 72 horas | 4.093 | 85 | 2,08 |
| Mais de 72 horas | 6.770 | 75 | 1,11 |
| Nunca contatada | 4.683 | 0 | 0,00 |
| Total | 36.654 | 1.068 | 2,91 |
!Fonte: elaborado pelos autores (2026), a partir de nexo_dw.fato_oportunidade.

A segunda consulta constrói o critério de ordenação: a conversão histórica de cada combinação de atributos já conhecidos quando a oportunidade entra (origem, temperatura, porte da empresa e plano de interesse). Considerando só as 35 combinações com pelo menos 100 oportunidades, para evitar taxas sem sentido estatístico, a conversão vai de 12,50% (*lead* por indicação, temperatura alta, microempresa, plano Essencial) a 0,87% (orgânico, temperatura baixa, média empresa, plano Corporativo), uma diferença de mais de 14 vezes. Isoladamente, os atributos mais fortes são a temperatura, com 1,7%, 3,6% e 6,8% de conversão para as faixas baixa, média e alta, e a origem, com a indicação (7,6%) bem acima do orgânico (3,5%) e da Meta Ads (2,2%). A seção 11.8 testa estatisticamente a contribuição de cada atributo.

Essa tabela já basta para ordenar a fila: cada oportunidade nova recebe como escore a conversão da sua combinação. Em linha com o compromisso assumido no capítulo 4, o escore define só a ordem de atendimento. Ninguém sai da fila, e o critério é uma tabela simples, que o time comercial pode ler e questionar.

## 9.3 Pergunta 2: quanto custa conquistar um cliente

A terceira consulta, na Tabela 2, cruza o investimento diário de cada campanha da Meta com as oportunidades e os contratos que ela originou. É a primeira vez que essa conta pode ser feita: antes da plataforma, o investimento e o resultado moravam em sistemas diferentes. A campanha MT_VIDEO_ESTOQUE_001 tem o maior custo por contrato, R$ 1.743, cerca de 63% acima da MT_LEADS_PEQ_VAREJO_001, a mais eficiente. Dividindo a receita de 12 meses dos contratos fechados pelo investimento, o menor retorno é o da MT_TRAFEGO_LP_001, 2,21 reais por real investido, e o maior, o da MT_LEADS_PEQ_VAREJO_001, 3,50.

^Tabela 2 – Custo de aquisição por campanha (somente mídia)
| Campanha | Mídia (R$) | Oportunidades | Contratos | Custo/contrato (R$) |
|---|---|---|---|---|
| MT_LEADS_PEQ_VAREJO_001 | 218.566 | 8.787 | 205 | 1.066 |
| MT_TRAFEGO_LP_001 | 187.646 | 5.507 | 118 | 1.590 |
| MT_LEADS_REDES_LOJAS_002 | 153.462 | 4.945 | 107 | 1.434 |
| MT_VIDEO_ESTOQUE_001 | 128.957 | 3.254 | 74 | 1.743 |
| MT_RMKT_SITE_001 | 114.926 | 4.964 | 100 | 1.149 |
| (orgânico) | — | 5.349 | 189 | — |
| (indicação) | — | 3.357 | 256 | — |
| (pago sem UTM) | — | 393 | 14 | — |
| (UTM não substituída) | — | 98 | 5 | — |
!Fonte: elaborado pelos autores (2026), a partir do modelo estrela.

As quatro últimas linhas são as oportunidades sem campanha. Orgânico e indicação não passam por anúncio: não têm custo de mídia nem UTM, por natureza, e respondem por 445 dos 1.068 contratos. As duas últimas são o erro de rastreio: 393 oportunidades pagas que chegaram sem UTM e 98 com o marcador não substituído, que são com certeza pagas, mas não podem ser atribuídas a nenhuma campanha. Juntas, somam 1,8% dos *leads* pagos e 19 contratos. Na base usada até a Etapa 4, todas essas oportunidades ficavam numa única linha "(sem UTM)", e o erro de rastreio era de 9% dos *leads* pagos; a separação e a correção estão descritas nas seções 11.3 e 11.10.

A quarta consulta rateia o investimento de cada campanha entre os planos que ela fechou, na proporção dos contratos. O custo de mídia por contrato pago é de R$ 1.306 no plano Profissional, R$ 1.342 no Essencial e R$ 1.367 no Corporativo. A diferença entre os planos é pequena; o que pesa é a mensalidade. Um contrato Essencial (R$ 190 por mês) leva cerca de sete meses para pagar a mídia que custou, e um Corporativo (R$ 990 por mês), menos de dois.

Esses valores não são comparáveis aos R$ 1.450 do capítulo 3, porque medem outra coisa: só a mídia, e só os 604 contratos atribuídos a uma campanha paga. O custo de aquisição como o caso o define soma o investimento em mídia e a comissão paga e divide pelo total de contratos. Uma quinta consulta faz essa conta mês a mês (Tabela 3), lendo a tabela de faixas de comissão na camada bruta. Como as faixas da planilha são definidas por venda anual, a consulta as aplica à venda de cada vendedor no mês, uma simplificação adotada nesta etapa.

^Tabela 3 – Custo de aquisição completo por mês em 2026 (mídia + comissão)
| Mês | Contratos | Mídia (R$) | Comissão (R$) | Custo só mídia (R$) | Custo total (R$) | Comissão no total (%) |
|---|---|---|---|---|---|---|
| Jan | 74 | 60.319 | 23.376 | 815 | 1.131 | 27,9 |
| Fev | 78 | 57.998 | 24.993 | 744 | 1.064 | 30,1 |
| Mar | 83 | 67.611 | 28.834 | 815 | 1.162 | 29,9 |
| Abr | 85 | 68.858 | 21.363 | 810 | 1.061 | 23,7 |
| Mai | 98 | 64.458 | 36.828 | 658 | 1.034 | 36,4 |
| Jun | 85 | 67.476 | 27.614 | 794 | 1.119 | 29,0 |
| Jul | 79 | 67.934 | 23.451 | 860 | 1.157 | 25,7 |
| Ago | 102 | 71.263 | 41.771 | 699 | 1.108 | 37,0 |
| Set | 93 | 68.677 | 31.058 | 738 | 1.072 | 31,1 |
| Out | 95 | 73.772 | 30.859 | 777 | 1.101 | 29,5 |
| Nov | 102 | 73.618 | 39.257 | 722 | 1.107 | 34,8 |
| Dez | 94 | 61.572 | 23.659 | 655 | 907 | 27,8 |
!Fonte: elaborado pelos autores (2026), a partir do modelo estrela e da tabela de faixas de comissão da camada bruta.

O custo de aquisição fica entre R$ 907 e R$ 1.162 por mês, praticamente a mesma faixa que o gerador das bases declarou no capítulo 5 (R$ 895 a R$ 1.157). A pequena diferença vem da trava de caixa: o gerador a simula de forma simplificada, e esta consulta não a aplica, porque a confirmação do pagamento dependeria da plataforma de cobrança (seção 9.4). A coincidência confirma que a transformação preservou os números por um caminho independente. A composição mostra o peso de cada parcela no custo: a comissão chega a mais de um terço do total nos meses de mais contratos, porque os vendedores sobem de faixa, enquanto a mídia por contrato cai. A comissão, portanto, não é um detalhe da conta e precisa ser acompanhada junto com a mídia. Explicar a alta de dois anos descrita no capítulo 3 exigiria uma série histórica mais longa que a janela simulada.

## 9.4 Limitações e próximos passos

Algumas escolhas da proposta inicial, registrada no documento da Etapa 1, não foram implementadas. Elas ficam registradas aqui, com o motivo:
- **Plataforma de cobrança:** desde a Etapa 2, as bases cobrem três origens, e a cobrança não está entre elas. Sem ela, não é possível calcular a relação LTV/CAC (valor gerado pelo cliente ao longo do contrato dividido pelo custo de aquisição) e o *payback* com base na permanência real dos clientes, e a comissão da Tabela 3 é calculada sem a trava de caixa, que depende do pagamento da primeira mensalidade.
- **Proteção de dados pessoais:** as bases sintéticas não trazem e-mail nem telefone, e por isso o *hash* previsto na Etapa 1 não foi aplicado. Com dados reais, ele deve ser feito no *job*, antes da gravação no modelo estrela, em linha com o capítulo 4.
- **Painel de negócio:** neste capítulo, as perguntas são respondidas por consultas SQL. O painel que leva esses resultados ao time comercial foi construído na Etapa 5 e está no capítulo 11. Ele não se confunde com o painel do capítulo 10, que acompanha a saúde do *pipeline*, e não o resultado do negócio.

## 9.5 Reprodução

Com as credenciais do laboratório gravadas no arquivo de credenciais da AWS e a região definida como us-east-1, o projeto inteiro é recriado, a partir da pasta etapa-3 do repositório, com a seguinte sequência:
1. python ../etapa-5/gerar_bases_2026.py ../etapa-5/dados — gera as bases de 2026 (as da Etapa 2, de março a agosto, estão em etapa-2/dados).
1. python particionar.py ../etapa-5/dados dados_particionados — organiza os arquivos por dia.
1. python subir_s3.py dados_particionados --bucket nexo-eixo4-dados — simula o envio; repetir com --confirmar para enviar de fato.
1. python rodar_athena.py sql/01_raw.sql — declara a camada bruta.
1. aws s3 cp glue/job_estrela.py s3://nexo-eixo4-dados/scripts/ — copia o código do *job* para o *bucket*.
1. python criar_job_glue.py --executar — cria o *job* e executa a transformação.
1. python rodar_athena.py sql/02_estrela.sql — declara o modelo estrela.
1. python criar_fluxo.py --executar — cria a máquina de estados e executa o fluxo completo.
1. python rodar_athena.py sql/03_perguntas.sql — responde às perguntas de negócio.
1. python rodar_athena.py sql/04_conferencia.sql — mostra, verificação por verificação, a comparação entre origem e destino.
1. python criar_painel_cloudwatch.py — publica o painel de observabilidade no CloudWatch.
1. python testar_falha.py — injeta as seis falhas controladas no fluxo, uma de cada vez, e restaura a definição original.
1. node capturar_painel_cloudwatch.mjs telas "$(python url_console.py)" — captura o painel de observabilidade no console.

# 10 OBSERVABILIDADE E MONITORAMENTO

Um *pipeline* que termina sem erro não está, só por isso, correto. O *job* pode rodar e gravar menos linhas do que leu; uma junção pode duplicar registros; uma conversão de texto para número pode zerar um valor. E um *pipeline* que ninguém acompanha pode parar de rodar sem que ninguém perceba. Observar o processo é responder, a cada carga, a quatro perguntas: ele rodou? quanto tempo levou? quanto dado movimentou? o que chegou ao destino é o que saiu da origem? E, quando a resposta à primeira é não, a uma quinta: por que falhou?

## 10.1 Ferramenta escolhida

A ferramenta escolhida é o **Amazon CloudWatch**, o serviço de monitoramento da própria AWS. Ele foi preferido por quatro motivos:
- **Já recebe os dados.** O Step Functions, o Athena e o S3 publicam suas métricas no CloudWatch por conta própria, e o *job* do Glue grava ali o seu log. Não há agente para instalar nem coleta para programar (AMAZON WEB SERVICES, [2026g], [2026h], [2026i]).
- **Está disponível no laboratório.** O Learner Lab libera o CloudWatch — métricas, painéis, alarmes e logs — com a mesma *role* LabRole usada pelo restante do projeto, sem permissão adicional.
- **Não tem servidor.** Ferramentas como Grafana, Prometheus ou Zabbix exigiriam uma máquina ligada para recebê-las, o que esbarra no mesmo problema que tirou a EC2 do projeto (seção 7.4). Serviços externos, como o Datadog, exigiriam contrato e o envio dos dados para fora da AWS.
- **Custa praticamente nada.** As métricas dos serviços não são cobradas, e o painel, o alarme e o volume de log ficam dentro da franquia gratuita (Quadro 7).

## 10.2 Indicadores monitorados

O Quadro 9 lista os indicadores definidos, a pergunta que cada um responde e de onde vem o número. O "determinado período" de cada indicador é o intervalo em que a métrica é agregada: cinco minutos para o que acontece a cada execução, e um dia para o armazenamento, que é a granularidade em que a AWS publica o tamanho do *bucket*. O painel permite escolher qualquer janela, de uma hora a meses, e recalcula os gráficos sobre ela.

^Quadro 9 – Indicadores de observabilidade
| Indicador | Pergunta que responde | Fonte no CloudWatch | Agregação | Situação esperada |
|---|---|---|---|---|
| Volume de dados processado | Quanto dado o pipeline leu e quanto está guardado? | AWS/Athena ProcessedBytes; AWS/S3 BucketSizeBytes e NumberOfObjects | Soma em 5 minutos; média diária | Cerca de 12 MB no bucket; leitura proporcional ao número de consultas |
| Número de erros | O fluxo rodou até o fim? Se não, por quê? | AWS/States ExecutionsSucceeded, ExecutionsFailed, ExecutionsAborted e ExecutionsTimedOut; alarme nexo-carga-falhou; log da máquina de estados, com o código e a causa de cada falha; AWS/Athena, consultas recusadas; log de erro do job | Soma em 5 minutos; uma linha por falha | Zero falhas; alarme em OK |
| Tempo de processamento | Quanto tempo a carga levou? | AWS/States ExecutionTime | Média em 5 minutos | Cerca de quatro minutos, dos quais 52 segundos são a execução do job; o restante é a inicialização do Glue e as consultas de validação |
| Quantidade na origem e no destino | O destino recebeu exatamente o que saiu da origem? | Log da máquina de estados: saída do estado LerDivergencias, com a contagem na origem, a contagem no destino e o número de divergências | A cada execução | Contagens iguais e zero divergências |
!Fonte: elaborado pelos autores (2026).

O quarto indicador é diferente dos outros três de propósito. Volume, erros e tempo são números de infraestrutura, que a AWS mede sozinha. A comparação entre origem e destino é uma verificação de conteúdo: só o próprio *pipeline* sabe o que deveria ter chegado. Por isso ela roda dentro do fluxo de controle, que reprova a carga quando os números não batem. No painel, ela aparece de duas formas: como execução com falha, com o código OrigemDestinoDivergentes, e como uma linha por execução com as contagens das duas pontas, lida do log. Não foi preciso criar métrica própria, que custaria US$ 0,30 por mês cada uma.

## 10.3 Implantação e configuração

O painel, chamado nexo-observabilidade, não foi montado no console: é criado pelo *script* criar_painel_cloudwatch.py, que descreve cada bloco em código e o publica com uma única chamada à API (*Application Programming Interface*) do CloudWatch. Como no restante do projeto, o que está no repositório é exatamente o que roda na AWS. Rodar o *script* de novo sobrescreve o painel, sem duplicá-lo, e por isso ele pode ser recriado a cada sessão do laboratório. O *script* localiza a máquina de estados pelo nome, para não depender do identificador da conta, que muda entre laboratórios, e cria também o alarme.

Duas configurações sustentam os blocos de erro. A primeira é o **log da máquina de estados**: o *script* criar_fluxo.py liga o registro de todos os eventos de cada execução, com a entrada e a saída de cada estado, no grupo de log /aws/vendedlogs/states/nexo-carga, com retenção de 30 dias. É desse log que o painel tira o código e a causa de cada falha e o resultado da conferência. A segunda é o **alarme** nexo-carga-falhou, que dispara quando há pelo menos uma execução com falha num intervalo de cinco minutos e volta ao normal quando o intervalo seguinte termina sem falha.

O painel tem doze blocos, descritos no Quadro 10. A Figura 3 mostra o painel no console da AWS, numa janela de quatro horas que cobre duas cargas bem-sucedidas, os testes de falha da seção 10.6 e a carga normal executada depois deles. Os horários do painel estão em UTC, três horas à frente de Brasília.

^Quadro 10 – Configuração do painel nexo-observabilidade
| Bloco | Tipo | Métrica ou consulta | Configuração |
|---|---|---|---|
| Apresentação | Texto | — | Descreve o pipeline, os erros possíveis, onde aparece a conferência e a periodicidade de cada indicador |
| Execuções do fluxo por resultado | Série temporal | AWS/States: ExecutionsSucceeded, ExecutionsFailed, ExecutionsAborted e ExecutionsTimedOut da máquina nexo-carga | Soma a cada 5 minutos; sucesso em verde, falha em vermelho |
| Alarme: a carga falhou | Alarme | Alarme nexo-carga-falhou, sobre ExecutionsFailed | Dispara com uma falha ou mais em 5 minutos; sem dado conta como normal |
| Consultas do Athena recusadas | Série temporal | AWS/Athena: TotalExecutionTime do workgroup primary, consultas com estado FAILED, DML e DDL | Contagem a cada 5 minutos |
| Falhas por código de erro | Consulta de log | Log da máquina de estados: eventos ExecutionFailed, contados por código de erro | Uma linha por código |
| Cada falha: quando, erro e causa | Consulta de log | Log da máquina de estados: eventos ExecutionFailed | As 30 falhas mais recentes, com horário, código, causa e execução |
| Conferência origem × destino | Consulta de log | Log da máquina de estados: saída do estado LerDivergencias | Contagem na origem, contagem no destino e divergências das 20 execuções mais recentes |
| Tempo de processamento | Série temporal | AWS/States: ExecutionTime da máquina nexo-carga | Média a cada 5 minutos |
| Volume lido pelo Athena | Série temporal | AWS/Athena: ProcessedBytes do workgroup primary, consultas DML (Data Manipulation Language) concluídas | Soma a cada 5 minutos |
| Armazenamento no S3 | Série temporal | AWS/S3: BucketSizeBytes e NumberOfObjects do bucket nexo-eixo4-dados | Média diária; bytes no eixo esquerdo, objetos no direito |
| Erros no log do job | Consulta de log | Grupo /aws-glue/python-jobs/error, mensagens com erro, exceção ou rastro de pilha | As 20 mais recentes |
| Últimas mensagens do job | Consulta de log | Grupo /aws-glue/python-jobs/output | As 40 mensagens mais recentes |
!Fonte: elaborado pelos autores (2026), a partir de criar_painel_cloudwatch.py.

^Figura 3 – Painel nexo-observabilidade no console do Amazon CloudWatch
@figuras/cw_painel.png | 16
!Fonte: elaborado pelos autores (2026), captura do console da AWS.

As capturas deste capítulo foram feitas por programa (capturar_painel_cloudwatch.mjs): as credenciais do laboratório são trocadas por uma URL de login federado, e um navegador sem janela abre o console e grava a tela inteira e cada bloco.

A configuração do fluxo também serve à observabilidade. Além dos três estados da conferência e do estado de falha por divergência (Quadro 6), a mensagem de falha do *job* é montada a partir do erro capturado (seção 7.3). Com isso, a falha registrada no CloudWatch diz o motivo real, e não um texto genérico.

## 10.4 Erros monitorados

O painel não se limita a dizer que a carga falhou: mostra qual erro ocorreu e a causa. O Quadro 11 reúne todos os erros que a carga pode apresentar, onde cada um nasce, como aparece no painel e o que fazer. Os quatro primeiros são as falhas previstas no desenho do fluxo, cada uma com seu estado de falha e seu código. Os demais cobrem o que o desenho não previu.

^Quadro 11 – Erros da carga e como aparecem no painel
| Erro | Onde nasce | O que significa | Como aparece no painel | O que fazer |
|---|---|---|---|---|
| CamadaBrutaVazia | Estado HaDadoBruto, depois da contagem de nexo_raw.crm_oportunidades | Não há dado na camada bruta: o envio ao S3 não aconteceu, ou a faixa de partições não cobre os arquivos | Falha em vermelho; alarme; linha nos blocos de falhas, com a causa "Nenhuma linha em nexo_raw.crm_oportunidades" | Conferir o envio (subir_s3.py) e a faixa de partições (sql/01_raw.sql) |
| JobGlueFalhou | Estado ConstruirEstrela, em qualquer erro do job | A transformação não rodou — job inexistente, sem permissão — ou quebrou durante a execução | Falha; alarme; a causa traz o erro devolvido pelo Glue; se o job chegou a iniciar, o rastro de pilha fica no log de erro do job, que o bloco de erros consulta | Ler a causa; se for erro do código, corrigir o job e reenviar ao bucket |
| ModeloEstrelaVazio | Estado EstrelaConsistente, depois da contagem de nexo_dw.fato_oportunidade | O job terminou com sucesso, mas o fato ficou sem linha | Falha; alarme; causa "fato_oportunidade ficou sem linha" | Conferir o destino do job e a declaração das tabelas (sql/02_estrela.sql) |
| OrigemDestinoDivergentes | Estado OrigemBateComDestino, depois da conferência | A contagem de registros ou a soma do investimento difere entre a camada bruta e o modelo estrela | Falha; alarme; no bloco da conferência, a execução aparece com divergências maior que zero | Rodar sql/04_conferencia.sql, que mostra qual verificação divergiu |
| States.TaskFailed e outros erros de serviço | Qualquer estado que chama o Athena ou o Glue, fora dos desvios previstos | Falha não prevista: consulta recusada, tabela inexistente, permissão negada | Falha; alarme; a causa traz a resposta do serviço; se for do Athena, o ponto aparece também em consultas recusadas | Ler a causa; em geral, o problema é de definição de tabela ou de permissão |
| Execução abortada | Interrupção manual ou atualização da máquina durante a execução | A carga foi interrompida antes de terminar | Linha "abortada" no bloco de execuções | Executar a carga de novo |
| Tempo esgotado | Estado que excede o tempo limite | A carga não terminou no tempo máximo | Linha "tempo esgotado" no bloco de execuções | Verificar se o job está preso; executar de novo |
| Consulta recusada fora do fluxo | Athena, em qualquer consulta do workgroup primary | Uma consulta — do fluxo, do painel de negócio ou manual — terminou em FAILED | Ponto no bloco de consultas recusadas | Abrir o histórico do Athena pelo horário do ponto |
| Erro durante a execução do job | Job do Glue | Exceção no código da transformação | Rastro de pilha no log de erro do job (grupo /aws-glue/python-jobs/error); a carga termina em JobGlueFalhou, com a exceção na causa | Corrigir o código pelo rastro de pilha |
!Fonte: elaborado pelos autores (2026).

O bloco de execuções por resultado e o alarme, na Figura 4, respondem se houve falha. O gráfico mostra, em verde, as cargas bem-sucedidas e, em vermelho, as falhas provocadas pelos testes da seção 10.6. O alarme passou ao estado de alarme um minuto depois da primeira falha e voltou ao normal depois que a carga seguinte terminou bem; a figura mostra o alarme já de volta ao estado normal.

^Figura 4 – Execuções do fluxo por resultado e alarme nexo-carga-falhou
@figuras/cw_execucoes_alarme.png | 13
!Fonte: elaborado pelos autores (2026), captura do console da AWS.

Os dois blocos seguintes respondem por que falhou. O de falhas por código de erro (Figura 5) conta as falhas de cada tipo; o de cada falha (Figura 6) traz, para cada uma, o horário, o código, a causa e o identificador da execução. A causa é a mensagem do próprio fluxo ou do serviço que recusou a operação, e basta para saber o que corrigir sem abrir o console do Step Functions.

^Figura 5 – Falhas por código de erro
@figuras/cw_falhas_por_erro.png | 9
!Fonte: elaborado pelos autores (2026), captura do console da AWS.

^Figura 6 – Cada falha: quando, erro e causa
@figuras/cw_falhas_detalhe.png | 16
!Fonte: elaborado pelos autores (2026), captura do console da AWS.

O bloco de consultas recusadas, visível na Figura 3, acompanha o Athena, por onde passam tanto as validações do fluxo quanto as consultas do painel de negócio do capítulo 11. O ponto que aparece nele é a consulta inválida do teste.

## 10.5 Conferência entre origem e destino

A conferência está no arquivo sql/04_conferencia.sql e faz dois tipos de prova que pegam a maioria dos erros de carga: a contagem de registros, que denuncia linha perdida num filtro ou duplicada numa junção, e a soma de medidas, que denuncia conversão de número errada. Como a camada bruta é toda texto, a soma exige converter o valor na própria consulta. O arquivo tem duas partes. O detalhamento traz as cinco verificações da Tabela 4, uma por linha, para a análise humana. O resumo conta quantas das quatro verificações principais divergiram: as três contagens e a soma do investimento. É o resumo que o fluxo executa e lê para decidir se a carga passa. A soma de *leads* fica só no detalhamento.

^Tabela 4 – Conferência entre a camada bruta e o modelo estrela
| Verificação | Origem (nexo_raw) | Destino (nexo_dw) | Diferença | Situação |
|---|---|---|---|---|
| Oportunidades (registros) | 36.654 | 36.654 | 0 | OK |
| Insights de anúncio (registros) | 1.825 | 1.825 | 0 | OK |
| Metas mensais (registros) | 360 | 360 | 0 | OK |
| Investimento em anúncios (R$) | 803.556,26 | 803.556,26 | 0,00 | OK |
| Leads informados pela plataforma | 27.322 | 27.322 | 0 | OK |
!Fonte: elaborado pelos autores (2026), a partir de sql/04_conferencia.sql.

As cinco verificações batem, todas conferidas no Athena. No painel, o bloco da conferência (Figura 7) mostra o resultado de cada execução: a contagem de oportunidades na origem, a contagem no destino e o número de divergências. A linha de cima é a carga normal, com 36.654 oportunidades nas duas pontas e nenhuma divergência; a de baixo é o teste que forçou uma divergência e reprovou a carga.

^Figura 7 – Conferência entre origem e destino no painel
@figuras/cw_conferencia.png | 13
!Fonte: elaborado pelos autores (2026), captura do console da AWS.

A conferência por contagem e soma tem um limite, que apareceu na Etapa 5. Ao conectar o painel de negócio, a primeira consulta às metas falhou: o *job* gravava a coluna valor_meta como número inteiro no Parquet, e o Athena, que a declara como número decimal, recusava a leitura. A conferência não acusou nada, porque conta as linhas das metas e não lê a coluna. O *job* foi corrigido para fixar o tipo, e o episódio fica registrado como lição: uma verificação só protege o que ela de fato lê. O bloco de consultas recusadas passou a cobrir esse tipo de falha, que acontece fora do fluxo.

## 10.6 Teste de falha

Um monitoramento que nunca registrou um erro não provou que funciona. Por isso, o *script* testar_falha.py provoca, uma de cada vez, todas as falhas do Quadro 11 que o fluxo pode produzir. Em cada cenário, ele altera a definição da máquina de estados, executa o fluxo, verifica se a execução terminou em falha com o código previsto e imprime os estados concluídos, o erro e a causa. Só a definição é alterada, e só durante o teste: nenhum dado é tocado. Nos cenários que passam da transformação, o *job* é substituído por um estado que apenas segue adiante, para o teste não reconstruir o modelo estrela à toa. Ao final, a definição original é devolvida, mesmo que o teste seja interrompido no meio, para que a máquina de estados nunca fique quebrada.

O Quadro 12 traz os seis cenários e o resultado de cada um. Todos falharam como previsto, e são essas seis falhas que aparecem nas Figuras 4, 5 e 6.

^Quadro 12 – Cenários do teste de falha e resultados
| Cenário | O que é alterado | Último estado concluído | Erro registrado | Causa registrada | Duração |
|---|---|---|---|---|---|
| Camada bruta vazia | A contagem da camada bruta passa a dar zero | HaDadoBruto | CamadaBrutaVazia | Nenhuma linha em nexo_raw.crm_oportunidades: verificar o envio para o S3 antes de transformar | 64 s |
| Job inexistente | O fluxo procura um job que não existe | ConstruirEstrela | JobGlueFalhou | Glue.EntityNotFoundException: Failed to start job run due to missing metadata | 55 s |
| Job quebra na execução | O job inicia com uma origem vazia e para com exceção | ConstruirEstrela | JobGlueFalhou | States.TaskFailed: FileNotFoundError: nenhum CSV em .../raw/crm_oportunidades | 120 s |
| Modelo estrela vazio | A contagem do modelo estrela passa a dar zero | EstrelaConsistente | ModeloEstrelaVazio | O job terminou com sucesso mas fato_oportunidade ficou sem linha | 126 s |
| Divergência | A conferência passa a acusar uma divergência | OrigemBateComDestino | OrigemDestinoDivergentes | A contagem de registros ou a soma do investimento difere entre a camada bruta e o modelo estrela | 182 s |
| Consulta inválida | A primeira consulta lê uma tabela que não existe | nenhum | States.TaskFailed | Resposta do Athena, com a consulta recusada | 66 s |
!Fonte: elaborado pelos autores (2026), a partir da saída de testar_falha.py.

Os cenários mostram três coisas. Cada falha prevista para onde deveria e com o código certo. A causa registrada distingue situações que o mesmo código cobre: o *job* que não existe e o *job* que quebrou terminam os dois em JobGlueFalhou, mas a causa diz qual foi o caso, e o segundo deixa o rastro de pilha no log de erro do Glue. E a falha não prevista, a consulta inválida, não passa despercebida: derruba a execução com o erro do próprio serviço e aparece no painel como as demais. Depois dos testes, uma carga normal foi executada e concluiu com sucesso, o que confirma que a definição original foi restaurada.

Os testes custam pouco: cada cenário usa algumas transições de estado e consultas mínimas no Athena, e só o cenário em que o *job* quebra consome segundos de Glue.

## 10.7 Tempo, volume e leitura estatística

Os blocos restantes, na parte de baixo da Figura 3, acompanham o funcionamento normal. O tempo de processamento mostra a duração de cada execução: as cargas completas levam de quatro a cinco minutos, e os testes de falha, que param antes, de um a três. O volume lido pelo Athena cresce a cada carga e a cada abertura do painel de negócio, na proporção das consultas. O armazenamento no S3 é publicado pela AWS uma vez por dia e só aparece em janelas de alguns dias. O bloco de mensagens do *job* traz a saída da transformação: a cada carga, o *job* imprime quantas linhas e colunas gravou em cada tabela, o que permite conferir o resultado sem abrir o Athena.

Os indicadores também foram lidos estatisticamente. A Tabela 5 resume a duração das 16 execuções registradas no histórico da máquina de estados, de 19 de outubro a 6 de dezembro de 2026.

^Tabela 5 – Duração das execuções da carga, em segundos
| Resultado | Execuções | Média | Mediana | Mínimo | Máximo | Desvio-padrão |
|---|---|---|---|---|---|---|
| Carga concluída | 8 | 255 | 250 | 186 | 310 | 38 |
| Carga com falha | 8 | 91 | 65 | 55 | 182 | 44 |
!Fonte: elaborado pelos autores (2026), a partir do histórico de execuções da máquina nexo-carga.

Três leituras saem da tabela. A primeira é que o tempo da carga concluída é estável: média e mediana quase coincidem, e o desvio-padrão é 15% da média. Isso permite definir um limite de alerta: uma carga que passe de 369 segundos — a média mais três desvios-padrão — é atípica e merece investigação, mesmo que termine bem. A segunda é que a falha é rápida. Nas execuções com falha, a mediana (65 segundos) fica bem abaixo da média (91), sinal de distribuição assimétrica: a maioria para logo na validação inicial, em cerca de um minuto, e as poucas que falham depois da transformação puxam a média para cima. A duração de uma falha, portanto, já indica em que ponto do fluxo ela ocorreu. A terceira é sobre o que os números ainda não permitem afirmar. As oito falhas foram todas provocadas pelos testes — duas na Etapa 4 e seis nesta etapa —, e nenhuma das oito cargas reais falhou. Com oito observações, porém, zero falhas não prova confiabilidade: o intervalo de confiança de 95% para a taxa de falha, pelo método de Wilson, vai de 0% a 32%. Só o acúmulo de execuções estreita essa faixa, e é o histórico guardado no CloudWatch que permite acompanhá-la.

## 10.8 Limitações do monitoramento
- **Aviso.** O alarme muda de estado e aparece no painel, mas não notifica ninguém: o envio de e-mail depende do serviço de notificação da AWS, que não foi configurado no laboratório. Ligar o alarme a um tópico de notificação é o próximo passo.
- **Verificação de conteúdo.** A conferência compara contagens e a soma do investimento. Um erro que não altere esses números — um tipo de coluna errado, uma data deslocada — passa por ela, como mostrou o caso da seção 10.5. Ampliar a conferência para ler uma amostra de cada coluna reduziria esse risco.
- **Bloco de erros do *job*.** No teste em que o *job* quebra, o rastro de pilha foi gravado no grupo de log de erro do Glue, mas a consulta do bloco sobre esse grupo, criado naquele momento, voltou vazia em parte das tentativas. A exceção não se perde: ela aparece na causa da falha (Figura 6). O bloco fica em observação nas próximas cargas.
- **Tempo do *job*.** O *job* do Glue do tipo Python Shell não publica métricas de execução como os *jobs* Spark. Seu tempo está embutido no tempo do fluxo.
- **Retenção.** O log da máquina de estados é guardado por 30 dias, e as métricas de cinco minutos, por 63 dias. Um histórico mais longo exigiria exportar esses dados.

# 11 ANÁLISE E VISUALIZAÇÃO DOS DADOS

As etapas anteriores construíram o caminho do dado: das três origens até o modelo estrela no Amazon S3 (capítulos 6 e 7), automatizado pelo Step Functions e acompanhado pelo CloudWatch (capítulo 10). Este capítulo fecha o percurso proposto no capítulo 3. Ele leva as respostas às duas perguntas de negócio a quem decide — o gestor comercial, os vendedores e quem compra mídia — por meio de um painel conectado ao banco. O capítulo descreve a ferramenta escolhida, a conexão com a base, o modelo de dados que o painel consulta, os indicadores e as técnicas de análise, cada um dos painéis e as análises de negócio realizadas com eles.

## 11.1 Ferramenta escolhida

O painel foi construído como aplicação web própria, em TypeScript, com a biblioteca React no navegador e um servidor em Node.js que consulta o Amazon Athena. A alternativa natural seria uma ferramenta de BI de mercado, como o Microsoft Power BI, que se conecta ao Athena por meio de um driver ODBC (MICROSOFT, 2026). A escolha, feita com a anuência do professor orientador, levou em conta os critérios do Quadro 13.

^Quadro 13 – Critérios na escolha da ferramenta de visualização
| Critério | Ferramenta de BI de mercado | Painel próprio em TypeScript |
|---|---|---|
| Conexão com o Athena | Driver ODBC instalado em cada máquina; publicação na nuvem exige gateway | SDK oficial da AWS no servidor; nada a instalar no computador de quem consulta |
| Credenciais do laboratório | Ficam no arquivo do relatório ou no driver de cada usuário | Ficam só no servidor; o navegador nunca fala com a AWS |
| Sessões de 4 horas do Learner Lab | Cada renovação exige reconfigurar a conexão | Basta renovar o arquivo de credenciais do servidor |
| Regra de negócio | Recalculada em fórmulas da ferramenta | O mesmo SQL das perguntas de negócio da Etapa 3, versionado no repositório |
| Custo | Licença por usuário para compartilhar | Sem licença; o custo é o da leitura no Athena, de frações de centavo por acesso |
| Reprodução | Arquivo binário, difícil de revisar | Código-fonte aberto no repositório, revisável linha a linha |
!Fonte: elaborado pelos autores (2026).

O critério decisivo foi a regra de negócio. As perguntas do capítulo 3 já estavam escritas em SQL sobre o modelo estrela e conferidas contra as origens (capítulo 9). Uma ferramenta de BI exigiria reescrevê-las em fórmulas próprias, e duas versões da mesma regra tendem a divergir com o tempo. No painel próprio, o número exibido é o resultado da mesma consulta que o documento descreve. Pelo mesmo motivo, nenhum número é calculado no navegador: o front só desenha o que o servidor devolve.

## 11.2 Conexão com a base de dados

A Figura 8 mostra o caminho de uma consulta. O navegador pede os dados à API do servidor do painel — a função Lambda, na nuvem, ou o servidor local, no desenvolvimento — por HTTP. O servidor, com as credenciais do laboratório, envia o SQL ao Amazon Athena pelo SDK da AWS. O Athena lê o esquema das tabelas no AWS Glue Data Catalog, varre os arquivos Parquet do modelo estrela no S3, grava o resultado na pasta de resultados do mesmo bucket e o devolve ao servidor, que o entrega ao navegador já no formato dos gráficos.

^Figura 8 – Arquitetura da conexão do painel com a base de dados
@figuras/arquitetura_painel.png | 16
!Fonte: elaborado pelos autores (2026).

A conexão não exige nenhuma configuração no console da AWS além do que as etapas anteriores já criaram: o banco nexo_dw no catálogo, o bucket e o grupo de trabalho padrão do Athena. Toda a configuração está no código do servidor, resumida no Quadro 14.

^Quadro 14 – Configuração da conexão com o Amazon Athena
| Parâmetro | Valor | Onde é definido |
|---|---|---|
| Publicação | AWS Lambda, função nexo-painel, Node.js 20, 512 MB, tempo máximo de 60 segundos, URL pública | publicar_lambda.py |
| Região | us-east-1 | servidor/athena.ts (variável AWS_REGION) |
| Catálogo e banco | AwsDataCatalog, nexo_dw | servidor/athena.ts |
| Grupo de trabalho | primary | servidor/athena.ts (variável ATHENA_WORKGROUP) |
| Destino dos resultados | s3://nexo-eixo4-dados/athena-results/ | servidor/athena.ts (variável ATHENA_SAIDA) |
| Credenciais | Na nuvem, a role LabRole da função Lambda; no computador, a chave temporária do Learner Lab | Configuração da função (publicar_lambda.py); arquivo ~/.aws/credentials, lido pelo SDK |
| Biblioteca | @aws-sdk/client-athena 3.1161.0 | package.json |
| Tempo máximo por consulta | 60 segundos | servidor/athena.ts |
| Cache dos resultados | Por combinação de filtros: 10 minutos em memória; no S3 (prefixo painel-cache/), até a próxima carga do pipeline | servidor/api.ts |
!Fonte: elaborado pelos autores (2026).

Cada consulta segue três chamadas da API do Athena: StartQueryExecution envia o SQL e devolve um identificador; GetQueryExecution é repetida a cada 250 milissegundos até a consulta terminar; e GetQueryResults traz as linhas, página por página. Como o Athena devolve todos os valores como texto, o servidor converte cada coluna para número, booleano ou texto pelo tipo informado nos metadados do resultado. As consultas de um painel são disparadas em paralelo, porque são independentes: as treze levam, juntas, cerca de 2,6 segundos e leem cerca de 800 KB, o que custa menos de um centésimo de centavo de dólar por acesso (AMAZON WEB SERVICES, 2026c).

Para que o painel não repita essas consultas a cada clique, o resultado de cada combinação de filtros é guardado em três camadas. O navegador guarda o que já foi visto na sessão, e a troca para um filtro já consultado é instantânea. O servidor guarda o resultado em memória por dez minutos. E o resultado é gravado no S3, onde vale para todos os acessos até a próxima carga: a chave do cache inclui a data de gravação do fato no S3, de modo que, quando o *pipeline* regrava o modelo estrela, o cache antigo deixa de ser lido sem que ninguém precise limpá-lo. Depois de cada carga, o comando npm run aquecer deixa prontas as dezenove combinações mais usadas — o ano, cada mês, cada origem e cada time —, e o navegador busca os meses em segundo plano. Medido pela URL pública, o painel responde em cerca de 0,6 segundo a uma combinação já guardada, contra 3 segundos de uma leitura nova no Athena, que só acontece na primeira vez de cada combinação. O botão Recarregar do banco ignora o cache e força a leitura.

O servidor expõe duas rotas (servidor/api.ts). A rota /api/saude é o teste de conexão: conta as linhas das tabelas de fato e da dimensão de colaboradores e devolve o tempo de resposta e o identificador da consulta no Athena, que pode ser conferido no histórico do console. A rota /api/painel devolve todos os conjuntos de dados do painel e aceita os filtros descritos na seção 11.4. A Figura 9 mostra o topo do painel logo após o teste de conexão: a faixa verde informa que os dados vêm ao vivo do Athena, quantas consultas rodaram, em quanto tempo e quantos bytes foram lidos; abaixo dela, o teste mostra o banco, a região, o tempo de resposta, as contagens — idênticas às da conferência do pipeline — e o identificador da consulta.

^Figura 9 – Teste de conexão no painel
@figuras/conexao-03-topo-do-painel.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

Se o servidor não alcança o Athena — sessão do laboratório expirada ou painel aberto como página estática —, o painel não quebra. Ele mostra uma cópia dos dados gravada pelas mesmas consultas (comando npm run copia), troca a faixa verde por uma vermelha com o motivo da falha e desliga os filtros, que dependem do banco. A cópia e o painel ao vivo não divergem, porque saem do mesmo código.

O painel está publicado na própria AWS, como uma função do AWS Lambda chamada nexo-painel, com URL pública: https://xlhkw5kfp3xfqkaijmz3rs3tbe0jpwze.lambda-url.us-east-1.on.aws/ . A mesma função entrega a página e a API. Ela foi escolhida pelo mesmo critério do restante da arquitetura (seção 7.4): não há servidor ligado esperando acesso, e a função só executa, e só é cobrada, quando alguém abre o painel — dentro da franquia gratuita de um milhão de chamadas por mês. Na nuvem, a função consulta o Athena com a *role* do laboratório (LabRole), sem credencial gravada nem prazo de expiração. A publicação é feita pelo *script* publicar_lambda.py, que gera a página, empacota o servidor num arquivo de 72 KB, cria ou atualiza a função e libera a URL. O servidor local, usado no desenvolvimento e nas capturas deste capítulo, roda exatamente o mesmo código das rotas (servidor/api.ts). Como a URL é pública e sem autenticação, vale registrar que os dados são sintéticos; com dados reais, o acesso exigiria login.

## 11.3 Modelo de dados do painel

O painel consulta o modelo estrela do capítulo 6 sem nenhuma tabela intermediária. A Figura 10 mostra as sete tabelas, as colunas que o painel usa e as relações entre elas: três fatos, em preto, cercados por quatro dimensões, em cinza. Cada linha liga a coluna do fato (FK) à chave da dimensão (PK), com cardinalidade de muitos para um.

^Figura 10 – Modelo de dados consultado pelo painel, com as relações entre as tabelas
@figuras/modelo_painel.png | 16
!Fonte: elaborado pelos autores (2026).

O Athena não impõe chaves estrangeiras: as relações são lógicas e se realizam nas junções das consultas. O Quadro 15 lista cada relação e o que ela permite no painel. Duas merecem nota. A dimensão de colaborador desempenha dois papéis em relação ao fato da oportunidade — o pré-vendedor (id_sdr) e o vendedor que fecha (id_closer) —, e a dimensão de plano também é ligada duas vezes, pelo plano de interesse, conhecido na entrada, e pelo plano contratado, conhecido no fechamento.

^Quadro 15 – Relações do modelo e seu uso no painel
| Fato | Coluna | Dimensão | Uso no painel |
|---|---|---|---|
| fato_oportunidade | data_criacao | dim_data | Filtro de competência, série mensal de conversão |
| fato_oportunidade | id_campanha | dim_campanha | Custo de aquisição e retorno por campanha, rastreio |
| fato_oportunidade | id_sdr, id_closer | dim_colaborador | Desempenho por time, por tier e por pessoa |
| fato_oportunidade | plano_interesse, plano_contratado | dim_plano | Escore da fila, custo de aquisição por plano |
| fato_investimento_anuncio | data | dim_data | Filtro de competência do investimento |
| fato_investimento_anuncio | id_campanha | dim_campanha | Investimento de cada campanha |
| fato_meta_vendedor | id_colaborador | dim_colaborador | Meta contra realizado por closer |
| fato_meta_vendedor | data | dim_data | Meta mensal |
!Fonte: elaborado pelos autores (2026).

A dimensão de campanha ganhou, nesta etapa, dois membros que não são campanhas: orgânico e indicação. Até a Etapa 4, toda oportunidade sem UTM caía num único membro "(sem UTM)", o que misturava dois fenômenos diferentes: o lead que nunca passou por anúncio, para quem não ter UTM é o esperado, e o lead pago que perdeu a identificação da campanha no caminho, que é erro de rastreio. Separados, os canais sem mídia aparecem como origens comuns, e o membro de erro passa a medir só o que de fato se perdeu (seção 11.6.1).

### 11.3.1 Estrutura dos dados e mecanismos de armazenamento, busca e recuperação

O modelo estrela não é o único dado do projeto. A plataforma guarda dados com três graus de estrutura, e para cada um foi escolhido o modelo lógico, o armazenamento físico e a forma de busca adequados ao uso. O Quadro 16 reúne essas escolhas.

^Quadro 16 – Estrutura dos dados, armazenamento e recuperação
| Dado | Grau de estrutura | Modelo lógico | Modelo físico e armazenamento | Busca e recuperação | Por que é adequado |
|---|---|---|---|---|---|
| Modelo estrela (nexo_dw) | Fortemente estruturado: esquema fixo, com o tipo de cada coluna declarado | Dimensional: três fatos e quatro dimensões | Arquivos Parquet, colunares, no S3, uma pasta por tabela; esquema no Glue Data Catalog | SQL no Athena, que lê só as colunas pedidas | A análise agrega poucas colunas de muitas linhas; o formato colunar reduz em 17 vezes o volume lido |
| Camada bruta (nexo_raw) | Fracamente estruturado: CSV com cabeçalho, todo em texto; o esquema é aplicado na leitura | Uma tabela por arquivo de origem, como o sistema entregou | CSV no S3, uma pasta por dia; partições declaradas por projeção | SQL no Athena, que só abre as pastas do período pedido | Preserva o dado original e permite reprocessar um dia; os tipos são resolvidos na transformação |
| Resultados do painel em cache | Fracamente estruturado: documento JSON com listas aninhadas | Um documento por combinação de filtros | Objeto JSON no S3; a chave reúne a versão do dado e os filtros | Leitura direta pela chave, sem consulta | O acesso é sempre pela chave inteira; um banco de dados seria custo sem ganho |
| Log da máquina de estados | Fracamente estruturado: eventos JSON cujos campos variam com o tipo do evento | Um evento por registro | CloudWatch Logs, com retenção de 30 dias | Logs Insights: filtro por campo e extração de valores por padrão | Os campos mudam a cada tipo de evento; um esquema fixo não os acomodaria |
| Log do job do Glue | Não estruturado: texto livre e rastro de pilha | Sem modelo: linha de texto com o horário | CloudWatch Logs | Busca textual por expressão regular | A mensagem é escrita para leitura humana, no diagnóstico de uma falha |
!Fonte: elaborado pelos autores (2026).

A separação segue o uso de cada dado. O que será consultado muitas vezes, por agregação, vai para o modelo mais rígido e mais barato de ler. O que precisa ser guardado como chegou fica em formato flexível, com o esquema aplicado só na leitura. E o que serve ao diagnóstico fica como texto, pesquisável quando necessário. Um banco relacional gerenciado atenderia ao primeiro caso, mas exigiria um servidor ligado, incompatível com o laboratório (seção 7.4); o S3 com o Athena entrega o mesmo SQL sem servidor. Os limites dessa escolha são conhecidos: o Athena não impõe chaves nem restrições de integridade, por isso a conferência entre origem e destino (seção 10.5) faz esse papel, e cada consulta leva de um a três segundos, o que o cache dos resultados compensa.

## 11.4 Indicadores e filtros

O Quadro 17 define os indicadores do painel. As fórmulas são as das consultas do servidor (painel/servidor/consultas.ts), que seguem as definições das perguntas de negócio da Etapa 3 (etapa-3/sql/03_perguntas.sql).

^Quadro 17 – Indicadores do painel
| Indicador | Definição | Página |
|---|---|---|
| Conversão | Contratos ganhos ÷ oportunidades | Todas |
| Tempo até o primeiro contato | Horas entre a criação da oportunidade e o primeiro contato, em cinco faixas | Aquisição |
| Custo de aquisição (CAC) de mídia | Investimento na Meta Ads ÷ contratos atribuídos a campanha | Aquisição |
| CAC por plano | Investimento de cada campanha rateado entre os planos que ela fechou, na proporção dos contratos, ÷ contratos do plano | Aquisição |
| Retorno | Receita de 12 meses dos contratos atribuídos ÷ investimento | Aquisição |
| Ticket médio | Receita de 12 meses ÷ contratos | Aquisição |
| Erro de rastreio | Leads pagos sem UTM ou com UTM não substituída ÷ leads pagos | Aquisição |
| Escore da fila | Conversão histórica da combinação de origem, temperatura, porte e plano, com intervalo de confiança de 95% | Fila |
| Atingimento | Valor vendido pelos closers no mês de fechamento ÷ meta mensal | Times |
| Mediana até o primeiro contato | Mediana das horas até o primeiro contato, por pré-vendedor | Times |
!Fonte: elaborado pelos autores (2026).

Os filtros, mostrados na Figura 11, mudam conforme a página, para que cada uma ofereça só o que faz sentido nela. Ano e mês de competência valem nas três. Origem do lead e campanha aparecem na página de aquisição, onde se comparam canais e mídia. A página da fila não filtra por origem, porque a origem é um dos atributos do próprio escore. A página dos times filtra pelo time do vendedor. Ao trocar de página, os filtros que não existem na nova são retirados. O painel abre na competência de 2026, com todos os meses. Cada filtro vira uma condição WHERE no SQL enviado ao Athena: filtrar é consultar o banco de novo, e não esconder linhas já carregadas no navegador. Para não reescrever as treze consultas, o servidor troca cada tabela de fato por uma subconsulta já filtrada com o mesmo nome, e o SQL das perguntas permanece idêntico ao do documento. Algumas regras dão sentido aos filtros: o time recorta as oportunidades atendidas pelos vendedores daquele time e as metas deles; a competência recorta as oportunidades pela data de criação, mas o realizado contra a meta pela data de fechamento, que é quando a venda conta para o vendedor; o investimento é recortado pela data do gasto; e escolher uma origem sem anúncio (orgânico, indicação) zera a mídia, porque esses leads não têm custo de anúncio. Os valores recebidos são validados contra listas e formatos fixos antes de entrar no SQL.

^Figura 11 – Filtros aplicados: outubro de 2026, só leads da Meta Ads
@figuras/filtros-01-outubro-meta-ads.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

## 11.5 Técnicas de análise

O Quadro 18 resume as técnicas empregadas. As três últimas vão além da estatística descritiva prevista na proposta: servem para dizer quanto cada número merece de confiança e quais diferenças são reais.

^Quadro 18 – Técnicas de análise
| Técnica | Para quê | Onde |
|---|---|---|
| Estatística descritiva (contagens, taxas, mediana exata) | Medir o funil, o custo e o desempenho | Todas as páginas |
| Análise de coorte por mês de criação | Comparar meses sem misturar oportunidades que ainda não tiveram tempo de fechar | Conversão mês a mês |
| Rateio proporcional | Distribuir o investimento de cada campanha entre os planos que ela fechou | CAC por plano |
| Intervalo de confiança de Wilson a 95% | Dizer o quanto a taxa de cada combinação é confiável, inclusive com poucas vendas | Escore da fila |
| Teste qui-quadrado de independência | Verificar se a conversão muda entre os níveis de um atributo além do que o acaso explicaria | Conversão por atributo |
| V de Cramér e razão entre taxas | Medir o tamanho do efeito, que o p-valor sozinho não mostra | Conversão por atributo |
!Fonte: elaborado pelos autores (2026).

Duas dessas técnicas merecem uma explicação simples. O **intervalo de confiança** responde quanto se pode confiar numa taxa: uma combinação com 12% de conversão em 300 oportunidades pode, na verdade, converter entre 9% e 17%; com menos oportunidades, a faixa fica mais larga. Foi usado o método de Wilson, indicado quando a taxa é baixa e a amostra é pequena, que é o caso das combinações da fila (WILSON, 1927; AGRESTI, 2013). O **teste qui-quadrado** responde se a diferença de conversão entre os grupos de um atributo é real ou poderia ser acaso. Como o teste diz se a diferença existe, mas não se ela é grande, ele é acompanhado de uma medida de tamanho: a razão entre a conversão do melhor e do pior grupo e o V de Cramér, que vai de 0 a 1 e é lido pelas faixas de Cohen (1988). O intervalo é calculado no próprio SQL do Athena, e o teste, no servidor, a partir das contagens devolvidas pelo banco.

## 11.6 Painéis

O painel tem três páginas, uma por frente de análise, e pode ser visto em modo claro ou escuro, por um botão na barra superior: Aquisição responde à pergunta 2, Fila responde à pergunta 1, e Times acompanha quem trabalha o funil. As figuras desta seção foram capturadas do painel conectado ao Athena, com o filtro padrão — competência de 2026, todos os meses, todas as origens e campanhas. Por causa desse filtro, os números do painel diferem ligeiramente dos do capítulo 9: lá, as consultas consideram todas as 36.654 oportunidades do CRM; aqui, só as 35.802 criadas em 2026, sem as 852 herdadas dos meses de aquecimento.

### 11.6.1 Aquisição

A página de aquisição reúne o funil e o custo de conquistar um cliente. A faixa de indicadores (Figura 12) resume o período: 35.802 oportunidades criadas em 2026, 977 contratos, conversão de 2,73%, R$ 803.556 investidos na Meta Ads, custo de aquisição de mídia de R$ 1.466 sobre os 548 contratos atribuídos a campanha, receita de 12 meses de R$ 3,94 milhões e ticket médio de R$ 4.036. O retorno de 2,58 significa que cada real investido em anúncio trouxe R$ 2,58 em contratos de 12 meses.

^Figura 12 – Indicadores da página de aquisição
@figuras/aquisicao-01-indicadores.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

A Figura 13 traz os dois gráficos centrais da página. À esquerda, a conversão por tempo de resposta é o achado que sustenta a pergunta 1: a oportunidade contatada na primeira hora converte 4,60%, e a que espera mais de 72 horas, 1,08% — mais de quatro vezes menos. As 4.532 oportunidades nunca contatadas, 12,7% do total, não geraram nenhum contrato. À direita, o custo de aquisição por campanha responde à pergunta 2 pelo canal: a campanha de geração de leads para o pequeno varejo é a mais barata, R$ 1.188 por contrato, e a de vídeo sobre estoque, de objetivo de alcance, a mais cara, R$ 1.984, 67% acima.

^Figura 13 – Conversão por tempo de resposta e custo de aquisição por campanha
@figuras/par_aquisicao_1.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

A tabela de desempenho por campanha (Figura 14) completa o quadro com o investimento, a receita e o retorno de cada uma. Orgânico e indicação aparecem como origens sem mídia; somados, respondem por 410 contratos e R$ 1,82 milhão em receita, quase metade do total, sem custo de anúncio. A última linha reúne o erro de rastreio.

^Figura 14 – Desempenho por campanha
@figuras/aquisicao-06-desempenho-por-campanha.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

Na Figura 15, o gráfico da esquerda acompanha a conversão de cada coorte de criação, mês a mês. Ela fica entre 2,6% e 3,3% de janeiro a outubro. A queda de novembro e, sobretudo, de dezembro não é piora de desempenho: as oportunidades criadas no fim do ano ainda estavam em negociação quando a base termina, e o ciclo de venda mediano é de 34 dias. O gráfico da direita responde à pergunta 2 pelo plano. Os três custam quase o mesmo para conquistar, de R$ 1.439 a R$ 1.518, mas rendem de forma muito diferente: um contrato Essencial, de R$ 190 por mês, leva cerca de oito meses para pagar a mídia que custou; um Corporativo, de R$ 990, menos de dois.

^Figura 15 – Conversão mês a mês e custo de aquisição por plano
@figuras/par_aquisicao_2.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

A Figura 16 fecha a página. À esquerda, o custo de não ter rastreio separa os quatro destinos de uma oportunidade quanto à campanha: atribuída a campanha (26.844), orgânico ou indicação (8.480), pago sem UTM (386) e UTM não substituída (92). Só os dois últimos são erro, e somam 1,7% dos leads pagos e 19 contratos. À direita, os dez maiores vendedores por receita.

^Figura 16 – O custo de não ter rastreio e os dez maiores closers por receita
@figuras/par_aquisicao_3.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

### 11.6.2 Fila

A página da fila responde à pergunta 1: como ordenar o atendimento pela chance de conversão. Os indicadores (Figura 17) mostram que o escore usa 35 combinações de atributos com pelo menos 100 oportunidades cada, que cobrem 95% do funil. O topo da fila converte 12,50%, e o fim, 0,90%, cerca de catorze vezes menos. Doze combinações ficam acima da média, de 2,66%, com 95% de confiança: são as que o time deve atender primeiro.

^Figura 17 – Indicadores da página da fila
@figuras/fila-01-indicadores.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

A tabela do escore (Figura 18) é o critério de ordenação em si. Cada oportunidade nova recebe como escore a conversão histórica da sua combinação de origem, temperatura, porte e plano, atributos conhecidos no momento em que ela entra. A régua de cada linha é o intervalo de confiança: o ponto é a taxa observada, e o traço, a faixa em que a taxa verdadeira está com 95% de confiança. Combinações com poucas oportunidades têm traço largo, e duas combinações cujos traços se sobrepõem não são, de fato, distinguíveis. Em linha com o capítulo 4, o escore define só a ordem de atendimento: ninguém sai da fila.

^Figura 18 – O escore da fila, com o intervalo de confiança de cada combinação
@figuras/fila-02-o-escore-da-fila.png | 14
!Fonte: elaborado pelos autores (2026), captura do painel.

Os quatro gráficos de conversão por atributo (Figura 19) mostram a conversão de cada grupo e, no rodapé, a leitura do teste qui-quadrado: se a diferença é real e quantas vezes o melhor grupo converte em relação ao pior. Eles respondem se cada atributo do escore merece estar nele; a análise está na seção 11.8.

^Figura 19 – Conversão por origem, temperatura, porte e plano de interesse
@figuras/grade_fila_atributos.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

### 11.6.3 Times

A página dos times mostra quem trabalha o funil, contra que meta, e o que a base permite afirmar sobre cada função. Os indicadores (Figura 20) mostram o efetivo de 30 pessoas em quatro frentes e o atingimento do período: os closers venderam R$ 4,34 milhões contra uma meta de R$ 4,93 milhões, 88,1%. O gráfico de realizado contra a meta (Figura 21) mostra que a meta, igual em todos os meses, foi batida em três: maio, agosto e novembro. A meta aparece como régua tracejada, e não como segunda barra, justamente por ser constante.

^Figura 20 – Indicadores da página dos times
@figuras/times-01-indicadores.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

^Figura 21 – Realizado contra a meta, mês a mês
@figuras/times-02-realizado-contra-a-meta-mes-a-mes.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

A Figura 22 compara as conversões. Por time, há um alerta sobre o denominador: o pré-vendedor vê toda oportunidade que entra, e o closer só as que foram repassadas, por isso as taxas das duas funções não são comparáveis entre si. Entre os closers, o Pequeno Varejo converte 9,8%, e as Contas Corporativas, 8,0%. Por tier, o nível do vendedor não separa desempenho: tier 1 converte 10,2%; tier 2, 8,8%; tier 3, 10,1%. Como o tier define a faixa de comissão, é um critério de remuneração sem lastro no resultado.

^Figura 22 – Conversão por time e por tier do closer
@figuras/par_times_1.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

A tabela de performance por time (Figura 23) detalha meta, realizado e atingimento de cada closer, agrupados por time. Com o filtro de time, o contraste fica claro: o Pequeno Varejo fechou o ano em 100% da meta, e as Contas Corporativas, em 60%.

^Figura 23 – Performance por time
@figuras/times-05-performance-por-time.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

Na Figura 24, a tabela de pré-vendas mostra o que é possível medir da função: a mediana de horas até o primeiro contato, de 8,5 a 11,1 horas entre os pré-vendedores — bem acima da primeira hora em que a conversão é máxima. A tabela ao lado registra, como limitação, as metas cujo evento comprovador não está no modelo estrela: reuniões realizadas, do pré-vendedor, e contratos recuperados, do recuperador.

^Figura 24 – Pré-vendas e metas que a base não fecha
@figuras/par_times_2.png | 16
!Fonte: elaborado pelos autores (2026), captura do painel.

## 11.7 Perguntas e métricas do projeto no painel

O Quadro 19 retoma as perguntas e as métricas definidas no início do projeto — no capítulo 3 e nas consultas da Etapa 3 — e indica onde cada uma é respondida no painel.

^Quadro 19 – Perguntas e métricas do projeto e onde são respondidas
| Pergunta ou métrica | Página e visual | Resposta em 2026 |
|---|---|---|
| 1. Como ordenar a fila de atendimento por chance de conversão? | Fila — O escore da fila (Figura 18) | 35 combinações ordenadas, de 12,50% a 0,90% |
| 1.a Qual o efeito do tempo de resposta na conversão? | Aquisição — Conversão por tempo de resposta (Figura 13) | 4,60% na primeira hora contra 1,08% após 72 horas |
| 1.b Quais atributos definem o escore? | Fila — Conversão por atributo (Figura 19) | Origem e temperatura; porte e plano têm efeito desprezível |
| Parcela sem contato em 72 horas (31% no capítulo 3) | Aquisição — Conversão por tempo de resposta (Figura 13) | 31,0% |
| Conversão do funil (3% no capítulo 3) | Aquisição — Indicadores (Figura 12) e mês a mês (Figura 15) | 2,73% no ano; 2,6% a 3,3% nos meses com ciclo completo |
| 2. Quanto custa conquistar um cliente, por canal e por plano? | Aquisição — CAC por campanha e por plano (Figuras 13 e 15) | R$ 1.466 em média |
| 2.a Custo de aquisição por campanha | Aquisição — CAC por campanha (Figura 13) e Desempenho por campanha (Figura 14) | De R$ 1.188 a R$ 1.984 |
| 2.b Custo de aquisição por plano | Aquisição — CAC por plano (Figura 15) | De R$ 1.439 a R$ 1.518 |
| Retorno sobre o investimento em mídia | Aquisição — Indicadores (Figura 12) e Desempenho por campanha (Figura 14) | 2,58 vezes; de 2,06 a 3,10 por campanha |
| Parte do funil sem campanha identificada | Aquisição — O custo de não ter rastreio (Figura 16) | 1,7% dos leads pagos |
| Meta contra realizado do time comercial | Times — Realizado contra a meta (Figura 21) e Performance por time (Figura 23) | 88,1% da meta; batida em 3 de 12 meses |
!Fonte: elaborado pelos autores (2026).

## 11.8 Análises realizadas

**A velocidade de resposta é a alavanca mais barata.** A conversão cai a cada faixa de espera, de 4,60% na primeira hora para 1,08% depois de três dias, e as oportunidades nunca contatadas não convertem. Enquanto isso, a mediana de horas até o primeiro contato fica entre 8,5 e 11,1 horas para todos os pré-vendedores. Se as 6.578 oportunidades atendidas depois de 72 horas tivessem convertido como as atendidas entre 1 e 24 horas (3,13%), seriam cerca de 135 contratos a mais no ano, perto de R$ 545 mil em receita de 12 meses ao ticket médio — sem nenhum real a mais em mídia.

**A fila pode ser ordenada, e com segurança estatística.** As 35 combinações vão de 12,50% a 0,90% de conversão. O intervalo de confiança mostra que a diferença não é acaso: no topo, a taxa verdadeira está entre 9,28% e 16,63%; no fim, entre 0,31% e 2,60%, faixas que nem se aproximam. Doze combinações ficam acima da média com 95% de confiança.

**Nem todo atributo do escore merece estar nele.** O escore usa quatro atributos, e a pergunta é quais deles realmente ajudam a prever a venda. Para responder, foi aplicado a cada um o teste qui-quadrado, que verifica se a diferença de conversão entre os grupos é real ou se poderia ser obra do acaso. A Tabela 6 resume o resultado, e duas colunas bastam para a leitura. O p-valor é a chance de a diferença ser só acaso: abaixo de 0,05, considera-se que ela é real. A coluna seguinte mostra o tamanho da diferença: quantas vezes o melhor grupo converte em relação ao pior.

^Tabela 6 – Quais atributos do escore fazem diferença na conversão
| Atributo | p-valor | A diferença é real? | Melhor grupo ÷ pior grupo | Qui-quadrado (graus de liberdade) | V de Cramér |
|---|---|---|---|---|---|
| Temperatura | < 0,001 | Sim | 3,9 vezes | 347,79 (2) | 0,099 |
| Origem do lead | < 0,001 | Sim | 3,5 vezes | 294,86 (3) | 0,091 |
| Plano de interesse | 0,003 | Sim, mas pequena | 1,4 vez | 11,65 (2) | 0,018 |
| Porte da empresa | 0,050 | No limite | 1,2 vez | 6,00 (2) | 0,013 |
!Fonte: elaborado pelos autores (2026), a partir de nexo_dw.fato_oportunidade.

Os quatro atributos passam no teste, mas isso é esperado: com 35.802 oportunidades, até diferenças mínimas aparecem como reais. O que separa os atributos é o tamanho da diferença. Na temperatura, o *lead* quente converte 3,9 vezes o frio; na origem, a indicação converte 3,5 vezes a Meta Ads. No plano e no porte, o melhor grupo converte no máximo 1,4 vez o pior, diferença pequena demais para mudar a ordem de atendimento. O escore pode, portanto, ser simplificado para origem e temperatura: são doze combinações em vez de 35, cada uma com mais oportunidades, e um critério mais fácil de explicar ao time comercial. As duas últimas colunas da tabela trazem os números técnicos do teste. O V de Cramér é a medida padrão do tamanho do efeito, de 0 a 1; ele fica baixo em todos os atributos porque a venda é um evento raro, 2,7% das oportunidades, e por isso a razão entre as conversões é a leitura mais clara.

**O canal mais barato não é anúncio.** Orgânico e indicação respondem por 24% das oportunidades, mas por 42% dos contratos e 46% da receita, sem custo de mídia. A indicação é a origem que mais converte, 7,1%. Um programa de indicação tende a render mais, por real gasto, do que qualquer campanha.

**Entre as campanhas, o objetivo importa.** As duas campanhas de geração de leads e a de remarketing têm custo de aquisição entre R$ 1.188 e R$ 1.535 e retorno de 2,48 a 3,10. As de tráfego e de alcance custam R$ 1.706 e R$ 1.984 por contrato e retornam cerca de 2,1. Deslocar orçamento das últimas para as primeiras reduz o custo médio sem cortar volume.

**O plano não muda o custo, muda o retorno.** Conquistar um cliente custa praticamente o mesmo em qualquer plano, mas o Corporativo paga a própria mídia em menos de dois meses, e o Essencial, em cerca de oito. A decisão de mídia deveria olhar o plano que cada campanha traz, e não só o custo por contrato.

**O rastreio deixou de ser problema.** Com o modelo de URL das campanhas corrigido, o erro de rastreio caiu para 1,7% dos leads pagos e 19 contratos, R$ 54 mil em receita sem campanha identificada. O custo de aquisição por campanha passa a ser medido sobre quase todo o funil pago.

**O tier não explica o desempenho.** As três faixas de vendedor convertem entre 8,8% e 10,2%, sem ordem. Como o tier define a comissão, vale revisar o critério de enquadramento — por exemplo, pela conversão e pela receita dos últimos meses.

## 11.9 Potencial de análise da base final

O modelo estrela guarda mais do que o painel mostra hoje. O Quadro 20 lista análises que a base final já permite, sem nenhuma nova origem, e o que falta para as que ela ainda não permite.

^Quadro 20 – Potencial de análise do repositório final
| Análise | Colunas usadas | Situação |
|---|---|---|
| Conversão por estado e por segmento do varejo | uf, segmento_varejo | Possível com a base atual |
| Motivos de perda por etapa do funil | motivo_perda, status | Possível com a base atual |
| Conversão por dia da semana e fim de semana da entrada | dim_data.dia_semana, fim_de_semana | Possível com a base atual |
| Efeito do número de tentativas de contato | qtd_tentativas_contato | Possível com a base atual |
| Funil da mídia: impressões, cliques, leads e custo por lead | impressoes, cliques, leads, investimento | Possível com a base atual |
| Migração entre o plano de interesse e o contratado | plano_interesse, plano_contratado | Possível com a base atual |
| Desconto concedido sobre a mensalidade de tabela | valor_mensal_negociado, dim_plano.mensalidade | Possível com a base atual |
| Desempenho por tempo de casa do vendedor | dim_colaborador.data_admissao | Possível com a base atual |
| Valor do cliente ao longo do contrato (LTV) e payback real | — | Exige a plataforma de cobrança como nova origem |
| Atingimento das metas de pré-vendas e de recuperação | — | Exige levar a data da reunião e o recuperador ao fato |
!Fonte: elaborado pelos autores (2026).

## 11.10 Mudanças em relação às etapas anteriores

Cinco mudanças da Etapa 5 alteram o que foi registrado antes:

- **Base ampliada para 2026 inteiro.** As bases sintéticas passaram de março a agosto para janeiro a dezembro de 2026, regeradas pelo mesmo gerador da Etapa 2, com os mesmos parâmetros do caso — volume, conversão, tempo de resposta, planos, campanhas e time — e com o erro de rastreio reduzido de 7% para 1,5% de leads pagos sem UTM e de 2% para 0,3% com UTM não substituída. A nova base tem 36.654 oportunidades, 1.825 registros de investimento e 360 metas. Os capítulos 5, 8, 9 e 10 foram atualizados para ela; os números da base de março a agosto ficam registrados nos documentos das Etapas 3 e 4. O script etapa-5/gerar_bases_2026.py só ajusta os parâmetros; o gerador original não foi alterado. A faixa de partições da camada bruta no Athena foi ampliada por ALTER TABLE (etapa-5/sql/01_ampliar_janela.sql).
- **Canais sem mídia na dimensão de campanha.** Orgânico e indicação deixaram o membro "(sem UTM)" e ganharam membros próprios (seção 11.3).
- **Correção do tipo da meta.** Ao conectar o painel, a primeira consulta às metas falhou: o *job* gravava valor_meta como inteiro no Parquet, e o Athena, que declara a coluna como decimal, recusava a leitura. O *job* passou a fixar o tipo. O episódio mostrou um limite da conferência por contagem, discutido na seção 10.5.
- **Observabilidade ampliada.** O painel do CloudWatch passou a mostrar o código e a causa de cada falha, o resultado da conferência por execução e um alarme, e o teste de falha passou a cobrir todos os desvios de erro do fluxo (capítulo 10).
- **Execução do pipeline.** Depois das mudanças, o fluxo do Step Functions foi executado de novo e concluiu com sucesso, inclusive o estado de conferência entre origem e destino, que não encontrou divergência.

## 11.11 Reprodução

Com a sessão do laboratório ativa e as credenciais gravadas, o painel é reproduzido a partir da pasta etapa-5 do repositório:

1. python gerar_bases_2026.py dados — gera as bases de 2026.
2. python ../etapa-3/particionar.py dados dados_particionados e python ../etapa-3/subir_s3.py dados_particionados --bucket nexo-eixo4-dados --confirmar — organiza e envia a camada bruta.
3. python ../etapa-3/rodar_athena.py sql/01_ampliar_janela.sql — amplia a faixa de partições.
4. Executar a máquina de estados nexo-carga — reconstrói o modelo estrela e confere origem e destino.
5. Na pasta painel: npm install, npm run build e npm run servidor — o painel fica em http://localhost:8787.
6. python publicar_lambda.py — publica o painel na AWS Lambda e imprime a URL pública.
7. npm run aquecer e npm run copia — deixam prontas no cache as combinações de filtro mais usadas e regravam a cópia exibida quando não há conexão.
8. node ../capturar_telas.mjs telas — refaz as capturas de tela deste capítulo.

# 12 REPOSITÓRIO

O código do projeto está disponível em: https://github.com/grupotbd19h-rgb/eixo4-nexo-sistemas.

O painel de negócio está publicado em: https://xlhkw5kfp3xfqkaijmz3rs3tbe0jpwze.lambda-url.us-east-1.on.aws/

O repositório reúne, na pasta da Etapa 2, o programa que gera as bases sintéticas das três origens e os arquivos de dados da janela de março a agosto. A pasta da Etapa 3 traz o *pipeline*: os *scripts* de particionamento e envio ao S3, os comandos SQL das camadas bruta e estrela e das perguntas de negócio, o código do *job* do Glue, a definição da máquina de estados e os *scripts* que criam cada recurso na AWS. Os arquivos da Etapa 4 ficam na mesma pasta, porque operam sobre o mesmo fluxo: a consulta de conferência (sql/04_conferencia.sql), o *script* que publica o painel e o alarme do CloudWatch (criar_painel_cloudwatch.py), o teste de falha (testar_falha.py) e os programas que capturam o painel no console (url_console.py e capturar_painel_cloudwatch.mjs).

A pasta da Etapa 5 reúne o painel de negócio: em painel/servidor, a conexão com o Athena (athena.ts), as consultas e os filtros (consultas.ts), o teste qui-quadrado (estatistica.ts), as rotas da API (api.ts), o servidor local (index.ts), a função Lambda (lambda.ts) e o gravador da cópia (copia.ts); em painel/src, as três páginas e os componentes gráficos. Na mesma pasta estão o programa que publica o painel na AWS Lambda (publicar_lambda.py), o gerador das bases de 2026 (gerar_bases_2026.py), o comando que amplia as partições (sql/01_ampliar_janela.sql), o programa que desenha as figuras do capítulo 11 (desenhar_figuras.py), o que captura as telas do painel (capturar_telas.mjs) e, em documento, o texto-fonte deste documento, suas figuras e o programa que o gera.

# *REFERÊNCIAS

AGRESTI, Alan. **Categorical data analysis**. 3. ed. Hoboken: Wiley, 2013.

AMAZON WEB SERVICES. **AWS Academy Learner Lab**: educator guide. [*S. l.*]: Amazon Web Services, [2026a]. Disponível em: https://d1.awsstatic.com/AWS%20Academy%20Learner%20Lab%20Educator%20Guide.pdf. Acesso em: 24 set. 2026.

AMAZON WEB SERVICES. **Partition projection with Amazon Athena**. [*S. l.*]: Amazon Web Services, [2026b]. Disponível em: https://docs.aws.amazon.com/athena/latest/ug/partition-projection.html. Acesso em: 25 out. 2026.

AMAZON WEB SERVICES. **Amazon Athena pricing**. [*S. l.*]: Amazon Web Services, [2026c]. Disponível em: https://aws.amazon.com/athena/pricing/. Acesso em: 25 out. 2026.

AMAZON WEB SERVICES. **AWS Glue pricing**. [*S. l.*]: Amazon Web Services, [2026d]. Disponível em: https://aws.amazon.com/glue/pricing/. Acesso em: 25 out. 2026.

AMAZON WEB SERVICES. **AWS Step Functions pricing**. [*S. l.*]: Amazon Web Services, [2026e]. Disponível em: https://aws.amazon.com/step-functions/pricing/. Acesso em: 25 out. 2026.

AMAZON WEB SERVICES. **Amazon CloudWatch pricing**. [*S. l.*]: Amazon Web Services, [2026f]. Disponível em: https://aws.amazon.com/cloudwatch/pricing/. Acesso em: 9 nov. 2026.

AMAZON WEB SERVICES. **Monitoring Step Functions metrics using Amazon CloudWatch**. [*S. l.*]: Amazon Web Services, [2026g]. Disponível em: https://docs.aws.amazon.com/step-functions/latest/dg/procedure-cw-metrics.html. Acesso em: 9 nov. 2026.

AMAZON WEB SERVICES. **Monitor Athena query metrics with CloudWatch**. [*S. l.*]: Amazon Web Services, [2026h]. Disponível em: https://docs.aws.amazon.com/athena/latest/ug/query-metrics-viewing.html. Acesso em: 9 nov. 2026.

AMAZON WEB SERVICES. **Amazon S3 metrics and dimensions**. [*S. l.*]: Amazon Web Services, [2026i]. Disponível em: https://docs.aws.amazon.com/AmazonS3/latest/userguide/metrics-dimensions.html. Acesso em: 9 nov. 2026.

AMAZON WEB SERVICES. **AWS SDK for JavaScript v3**: Athena client. [*S. l.*]: Amazon Web Services, [2026j]. Disponível em: https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/athena/. Acesso em: 6 dez. 2026.

BRASIL. **Lei nº 13.709, de 14 de agosto de 2018**. Lei Geral de Proteção de Dados Pessoais (LGPD). Brasília, DF: Presidência da República, 2018. Disponível em: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm. Acesso em: 30 ago. 2026.

CASTELLS, Manuel. **A sociedade em rede**. São Paulo: Paz e Terra, 1999. (A era da informação: economia, sociedade e cultura, v. 1).

COHEN, Jacob. **Statistical power analysis for the behavioral sciences**. 2. ed. Hillsdale: Lawrence Erlbaum, 1988.

KIMBALL, Ralph; ROSS, Margy. **The data warehouse toolkit**: the definitive guide to dimensional modeling. 3. ed. Indianapolis: Wiley, 2013.

MICROSOFT. **Amazon Athena**: Power Query connector. [*S. l.*]: Microsoft, [2026]. Disponível em: https://learn.microsoft.com/power-query/connectors/amazon-athena. Acesso em: 6 dez. 2026.

WILSON, Edwin B. Probable inference, the law of succession, and statistical inference. **Journal of the American Statistical Association**, [*s. l.*], v. 22, n. 158, p. 209-212, 1927.
