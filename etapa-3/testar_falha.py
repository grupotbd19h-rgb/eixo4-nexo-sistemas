"""
Injeta falhas controladas no fluxo, para provar que cada desvio de erro funciona.

    python testar_falha.py                 roda os seis cenários, um por vez
    python testar_falha.py --cenario job   roda só um

Monitoramento que nunca registrou um erro não provou nada. O fluxo tem quatro
falhas previstas, cada uma com seu estado de falha e seu código de erro, e
qualquer outra falha — a não prevista — derruba a execução com o erro do
próprio serviço. Este teste provoca todas, uma de cada vez:

  cenário            o que é trocado na definição                  erro esperado
  bruta_vazia        a contagem da camada bruta passa a dar zero   CamadaBrutaVazia
  job                o job do Glue passa a ser um que não existe   JobGlueFalhou
  job_quebra         o job inicia com uma origem vazia e quebra    JobGlueFalhou
  estrela_vazia      a contagem do modelo estrela passa a dar zero ModeloEstrelaVazio
  divergencia        a conferência passa a acusar uma divergência  OrigemDestinoDivergentes
  consulta_invalida  a primeira consulta lê tabela que não existe  States.TaskFailed

Só a definição da máquina de estados é trocada, e só durante o teste: nenhum
dado é alterado, nenhum recurso é criado. Nos cenários que passam da etapa de
transformação, o job do Glue é substituído por um estado que não faz nada, para
o teste não reconstruir o modelo estrela à toa. A definição original é devolvida
em `finally`: se o teste for interrompido no meio, a máquina volta ao que era.
"""
import argparse
import json
import time
from pathlib import Path

import boto3

NOME = "nexo-carga"
DEFINICAO = Path(__file__).parent / "stepfunctions" / "fluxo.asl.json"
JOB_INEXISTENTE = "nexo-estrela-que-nao-existe"


def sem_job(estados):
    """Troca a transformação por um estado que só segue adiante: o teste é do desvio, não do job.

    É um Choice, e não um Pass, porque a definição só é aceita se todo estado for
    alcançável; a condição, que nunca é verdadeira, mantém o desvio de falha da
    transformação ligado ao grafo.
    """
    estados["ConstruirEstrela"] = {
        "Type": "Choice",
        "Choices": [{"Variable": "$.bruta.linhas", "StringEquals": "-1", "Next": "FalhaNaTransformacao"}],
        "Default": "ValidarEstrela",
    }


def bruta_vazia(estados):
    estados["ValidarCamadaBruta"]["Parameters"]["QueryString"] += " WHERE 1 = 0"


def job(estados):
    estados["ConstruirEstrela"]["Parameters"]["JobName"] = JOB_INEXISTENTE
    # Sem repetição: o job não existe, repetir três vezes só faria esperar.
    estados["ConstruirEstrela"].pop("Retry", None)


def job_quebra(estados):
    # O job existe e inicia, mas recebe uma origem vazia e para com exceção antes
    # de gravar qualquer coisa: o modelo estrela que já está no S3 não é tocado.
    estados["ConstruirEstrela"]["Parameters"]["Arguments"] = {
        "--origem": "s3://nexo-eixo4-dados/raw-que-nao-existe"}
    estados["ConstruirEstrela"].pop("Retry", None)


def estrela_vazia(estados):
    sem_job(estados)
    estados["ValidarEstrela"]["Parameters"]["QueryString"] += " WHERE 1 = 0"


def divergencia(estados):
    sem_job(estados)
    estados["ConferirOrigemDestino"]["Parameters"]["QueryString"] = "SELECT 1 AS divergencias"


def consulta_invalida(estados):
    estados["ValidarCamadaBruta"]["Parameters"]["QueryString"] = (
        "SELECT count(*) FROM nexo_raw.tabela_que_nao_existe")


CENARIOS = {  # nome: (alteração, erro esperado)
    "bruta_vazia": (bruta_vazia, "CamadaBrutaVazia"),
    "job": (job, "JobGlueFalhou"),
    "job_quebra": (job_quebra, "JobGlueFalhou"),
    "estrela_vazia": (estrela_vazia, "ModeloEstrelaVazio"),
    "divergencia": (divergencia, "OrigemDestinoDivergentes"),
    "consulta_invalida": (consulta_invalida, "States.TaskFailed"),
}


def arn_da_maquina(sf):
    for m in sf.list_state_machines()["stateMachines"]:
        if m["name"] == NOME:
            return m["stateMachineArn"]
    raise SystemExit(f"Máquina de estados {NOME} não encontrada.")


def acompanhar(sf, execucao):
    while True:
        info = sf.describe_execution(executionArn=execucao)
        if info["status"] != "RUNNING":
            return info
        time.sleep(5)


def rodar(sf, arn, original, nome):
    alterar, esperado = CENARIOS[nome]
    quebrada = json.loads(original)
    alterar(quebrada["States"])
    sf.update_state_machine(stateMachineArn=arn, definition=json.dumps(quebrada))
    time.sleep(5)  # a atualização leva alguns segundos para valer

    execucao = sf.start_execution(
        stateMachineArn=arn, name=f"teste-{nome.replace('_', '-')}-{int(time.time())}")["executionArn"]
    info = acompanhar(sf, execucao)
    eventos = sf.get_execution_history(executionArn=execucao, maxResults=1000)["events"]
    concluidos = [e["stateExitedEventDetails"]["name"] for e in eventos if e["type"].endswith("StateExited")]
    falha = next((e["executionFailedEventDetails"] for e in eventos if e["type"] == "ExecutionFailed"), {})
    duracao = (info["stopDate"] - info["startDate"]).total_seconds()
    ok = info["status"] == "FAILED" and falha.get("error") == esperado

    print(f"\n[{nome}] terminou em {info['status']} depois de {duracao:.0f} s")
    print(f"  estados concluídos: {', '.join(concluidos) or 'nenhum'}")
    print(f"  erro:  {falha.get('error')}  (esperado: {esperado})")
    print(f"  causa: {(falha.get('cause') or '')[:200]}")
    print("  resultado:", "o desvio funcionou." if ok else "ATENÇÃO — não falhou como deveria.")
    return ok


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cenario", choices=list(CENARIOS), help="roda só este cenário")
    args = ap.parse_args()

    sf = boto3.client("stepfunctions")
    arn = arn_da_maquina(sf)
    original = DEFINICAO.read_text(encoding="utf-8")
    resultados = []
    try:
        for nome in ([args.cenario] if args.cenario else CENARIOS):
            resultados.append(rodar(sf, arn, original, nome))
    finally:
        sf.update_state_machine(stateMachineArn=arn, definition=original)
        print(f"\nDefinição original restaurada em {NOME}.")

    print(f"{sum(resultados)} de {len(resultados)} cenários falharam como previsto.")
    return 0 if all(resultados) else 1


if __name__ == "__main__":
    raise SystemExit(main())
