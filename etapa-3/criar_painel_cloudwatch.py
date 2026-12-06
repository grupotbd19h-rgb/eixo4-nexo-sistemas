"""
Cria o painel de observabilidade da carga no CloudWatch.

    python criar_painel_cloudwatch.py            publica o painel e o alarme
    python criar_painel_cloudwatch.py --imagens pasta   grava também um PNG de cada gráfico

Os quatro indicadores que a etapa pede saem de métricas que a AWS já publica
sozinha e do log da máquina de estados — não há agente para instalar nem
métrica própria para manter:

  volume de dados processado   ProcessedBytes do Athena + tamanho do bucket
  número de erros              execuções por resultado, alarme, falhas por código
                               de erro e a lista de cada falha, com a causa
  tempo de processamento       ExecutionTime do Step Functions
  origem x destino             o resultado da conferência de cada execução

O painel mostra todo erro que a carga pode ter, e não só "falhou":

  CamadaBrutaVazia             não chegou dado ao S3
  JobGlueFalhou                a transformação não rodou ou quebrou
  ModeloEstrelaVazio           o job terminou, mas não gravou nada
  OrigemDestinoDivergentes     o destino não bate com a origem
  States.TaskFailed e outros   falha não prevista (consulta recusada, permissão...)

O código e a causa de cada falha vêm do log da máquina de estados, ligado por
criar_fluxo.py no grupo /aws/vendedlogs/states/nexo-carga. Por isso a
conferência não precisa de métrica própria (US$ 0,30 por mês cada): o número
de divergências de cada execução é lido direto do log.
"""
import argparse
import json
from pathlib import Path

import boto3

NOME = "nexo-observabilidade"
ALARME = "nexo-carga-falhou"
BUCKET = "nexo-eixo4-dados"
MAQUINA = "nexo-carga"
REGIAO = "us-east-1"
LOG_FLUXO = "/aws/vendedlogs/states/nexo-carga"
LOG_JOB = "/aws-glue/python-jobs"


def arn_da_maquina(sf):
    for m in sf.list_state_machines()["stateMachines"]:
        if m["name"] == MAQUINA:
            return m["stateMachineArn"]
    raise SystemExit(f"Máquina de estados {MAQUINA} não encontrada; rode criar_fluxo.py antes.")


def widget(x, y, largura, altura, titulo, metricas, periodo, estatistica, extras=None):
    propriedades = {
        "title": titulo,
        "region": REGIAO,
        "metrics": metricas,
        "period": periodo,
        "stat": estatistica,
        "view": "timeSeries",
        "stacked": False,
    }
    propriedades.update(extras or {})
    return {"type": "metric", "x": x, "y": y, "width": largura, "height": altura,
            "properties": propriedades}


def consulta(x, y, largura, altura, titulo, grupo, texto, visao="table"):
    return {"type": "log", "x": x, "y": y, "width": largura, "height": altura,
            "properties": {"title": titulo, "region": REGIAO, "view": visao,
                           "query": f"SOURCE '{grupo}'\n{texto}"}}


# As consultas de log do painel, também usadas para conferir os números no documento.
CONSULTAS = {
    "falhas_por_erro": (LOG_FLUXO,
        "| filter type = 'ExecutionFailed'\n"
        "| stats count(*) as falhas by details.error as erro\n"
        "| sort falhas desc"),
    "falhas_detalhe": (LOG_FLUXO,
        "| filter type = 'ExecutionFailed'\n"
        "| fields @timestamp, details.error as erro, details.cause as causa, execution_arn\n"
        "| sort @timestamp desc\n"
        "| limit 30"),
    "conferencia": (LOG_FLUXO,
        "| filter type = 'TaskStateExited' and details.name = 'LerDivergencias'\n"
        "| parse details.output '\"bruta\":{\"linhas\":\"*\"}' as oportunidades_origem\n"
        "| parse details.output '\"estrela\":{\"linhas\":\"*\"}' as oportunidades_destino\n"
        "| parse details.output '\"conferencia\":{\"total\":\"*\"}' as divergencias\n"
        "| display @timestamp, oportunidades_origem, oportunidades_destino, divergencias, execution_arn\n"
        "| sort @timestamp desc\n"
        "| limit 20"),
    "job_erros": (f"{LOG_JOB}/error",
        "| filter @message like /Error|Exception|Traceback/\n"
        "| fields @timestamp, @message\n"
        "| sort @timestamp desc\n"
        "| limit 20"),
    "job_saida": (f"{LOG_JOB}/output",
        "| fields @timestamp, @message\n"
        "| sort @timestamp desc\n"
        "| limit 40"),
}


def montar(arn, arn_alarme):
    texto = (
        "## Observabilidade da carga — Nexo Sistemas\n"
        "Pipeline **S3 → Glue → Athena**, orquestrado pela máquina de estados "
        f"`{MAQUINA}`.\n\n"
        "**Erros:** a carga pode falhar por quatro motivos previstos — "
        "`CamadaBrutaVazia`, `JobGlueFalhou`, `ModeloEstrelaVazio` e "
        "`OrigemDestinoDivergentes` — ou por uma falha não prevista, que aparece "
        "com o erro do próprio serviço (`States.TaskFailed`). Os blocos de erro "
        "mostram quantas falhas houve, de que tipo e a causa de cada uma.\n\n"
        "**Origem × destino:** a conferência roda dentro do fluxo, no estado "
        "`ConferirOrigemDestino`, e o número de divergências de cada execução "
        "aparece no bloco próprio; qualquer valor diferente de zero reprova a carga.\n\n"
        "**Periodicidade:** a cada execução para erro e tempo; diária para o "
        "volume armazenado, que é a granularidade em que a AWS publica o tamanho do bucket."
    )

    return {
        "widgets": [
            {"type": "text", "x": 0, "y": 0, "width": 24, "height": 5,
             "properties": {"markdown": texto}},

            # ------------------------------------------------------------ erros
            widget(0, 5, 12, 6, "Execuções do fluxo por resultado",
                   [["AWS/States", "ExecutionsSucceeded", "StateMachineArn", arn,
                     {"label": "sucesso", "color": "#2ca02c"}],
                    [".", "ExecutionsFailed", ".", ".", {"label": "falha", "color": "#d62728"}],
                    [".", "ExecutionsAborted", ".", ".", {"label": "abortada", "color": "#ff7f0e"}],
                    [".", "ExecutionsTimedOut", ".", ".", {"label": "tempo esgotado", "color": "#9467bd"}]],
                   300, "Sum", {"yAxis": {"left": {"min": 0}}}),

            {"type": "alarm", "x": 12, "y": 5, "width": 12, "height": 3,
             "properties": {"title": "Alarme: a carga falhou", "alarms": [arn_alarme]}},

            widget(12, 8, 12, 3, "Consultas do Athena recusadas",
                   [["AWS/Athena", "TotalExecutionTime", "WorkGroup", "primary",
                     "QueryState", "FAILED", "QueryType", "DML", {"label": "DML com falha", "color": "#d62728"}],
                    ["...", "DDL", {"label": "DDL com falha", "color": "#ff7f0e"}]],
                   300, "SampleCount", {"yAxis": {"left": {"min": 0}}}),

            consulta(0, 11, 8, 6, "Falhas por código de erro", *CONSULTAS["falhas_por_erro"]),
            consulta(8, 11, 16, 6, "Cada falha: quando, erro e causa", *CONSULTAS["falhas_detalhe"]),

            # ------------------------------------------------ origem x destino
            consulta(0, 17, 12, 5, "Conferência origem × destino: divergências por execução",
                     *CONSULTAS["conferencia"]),

            # ------------------------------------------------------------ tempo
            widget(12, 17, 12, 5, "Tempo de processamento do fluxo",
                   [["AWS/States", "ExecutionTime", "StateMachineArn", arn,
                     {"label": "duração (ms)"}]],
                   300, "Average", {"yAxis": {"left": {"min": 0}}}),

            # ----------------------------------------------------------- volume
            widget(0, 22, 12, 6, "Volume lido pelo Athena",
                   [["AWS/Athena", "ProcessedBytes", "WorkGroup", "primary",
                     "QueryState", "SUCCEEDED", "QueryType", "DML",
                     {"label": "bytes varridos"}]],
                   300, "Sum", {"yAxis": {"left": {"min": 0}}}),

            widget(12, 22, 12, 6, "Armazenamento no S3",
                   [["AWS/S3", "BucketSizeBytes", "BucketName", BUCKET,
                     "StorageType", "StandardStorage", {"label": "bytes"}],
                    [".", "NumberOfObjects", ".", ".", "StorageType", "AllStorageTypes",
                     {"label": "objetos", "yAxis": "right"}]],
                   86400, "Average", {}),

            # ---------------------------------------------------------- job
            consulta(0, 28, 12, 6, "Erros no log do job do Glue", *CONSULTAS["job_erros"]),
            consulta(12, 28, 12, 6, "Últimas mensagens do job do Glue", *CONSULTAS["job_saida"]),
        ]
    }


def criar_alarme(cw, arn):
    """Uma execução com falha em cinco minutos dispara o alarme, que aparece no painel."""
    cw.put_metric_alarm(
        AlarmName=ALARME,
        AlarmDescription="A carga nexo-carga terminou em falha: algum desvio de erro do fluxo foi acionado.",
        Namespace="AWS/States", MetricName="ExecutionsFailed",
        Dimensions=[{"Name": "StateMachineArn", "Value": arn}],
        Statistic="Sum", Period=300, EvaluationPeriods=1, Threshold=1,
        ComparisonOperator="GreaterThanOrEqualToThreshold", TreatMissingData="notBreaching",
    )
    return cw.describe_alarms(AlarmNames=[ALARME])["MetricAlarms"][0]["AlarmArn"]


def gravar_imagens(cw, corpo, pasta, horas):
    """Um PNG de cada gráfico de métrica, desenhado pelo próprio CloudWatch."""
    pasta.mkdir(parents=True, exist_ok=True)
    for i, w in enumerate(corpo["widgets"]):
        if w["type"] != "metric":
            continue
        desenho = dict(w["properties"], width=900, height=330, start=f"-PT{horas}H", end="PT0H",
                       timezone="-0300")
        png = cw.get_metric_widget_image(MetricWidget=json.dumps(desenho))["MetricWidgetImage"]
        arquivo = pasta / f"cloudwatch_{i:02d}.png"
        arquivo.write_bytes(png)
        print(f"  {arquivo.name}  {w['properties']['title']}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--imagens", help="pasta onde gravar um PNG de cada gráfico de métrica")
    ap.add_argument("--horas", type=int, default=6, help="janela das imagens, em horas")
    args = ap.parse_args()

    arn = arn_da_maquina(boto3.client("stepfunctions"))
    cw = boto3.client("cloudwatch")
    corpo = montar(arn, criar_alarme(cw, arn))
    cw.put_dashboard(DashboardName=NOME, DashboardBody=json.dumps(corpo))
    print(f"Painel {NOME} e alarme {ALARME} publicados.")
    print(f"https://{REGIAO}.console.aws.amazon.com/cloudwatch/home"
          f"?region={REGIAO}#dashboards/dashboard/{NOME}")
    if args.imagens:
        gravar_imagens(cw, corpo, Path(args.imagens), args.horas)


if __name__ == "__main__":
    raise SystemExit(main())
