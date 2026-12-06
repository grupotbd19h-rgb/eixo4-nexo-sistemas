"""
Publica o painel na nuvem, como função AWS Lambda com URL pública.

    python publicar_lambda.py

O que o programa faz, do zero ou por cima do que já existe:

  1. gera a página (vite build) e empacota o servidor (esbuild) numa pasta temporária;
  2. compacta os dois num arquivo .zip;
  3. cria ou atualiza a função nexo-painel, com a role do laboratório (LabRole);
  4. cria a URL pública da função e libera o acesso;
  5. imprime a URL e testa /api/saude.

Por que Lambda: o painel é um servidor pequeno que só trabalha quando alguém
abre a página. Uma máquina EC2 ficaria ligada o tempo todo, gastando o orçamento
do laboratório, que ainda a desliga ao fim de cada sessão. A Lambda cobra por
acesso — as primeiras um milhão de chamadas do mês são gratuitas — e consulta o
Athena com a role da própria função, sem credencial que expire.

O pacote não leva o SDK da AWS: o ambiente Node.js da Lambda já o tem.
"""
import io
import json
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

import boto3

NOME = "nexo-painel"
REGIAO = "us-east-1"
PAINEL = Path(__file__).resolve().parent / "painel"
NPX = "npx.cmd" if sys.platform == "win32" else "npx"


def empacotar():
    pasta = Path(tempfile.mkdtemp(prefix="nexo_lambda_"))
    rodar = lambda *cmd: subprocess.run(cmd, cwd=PAINEL, check=True, capture_output=True, text=True)
    rodar(NPX, "vite", "build", "--base", "./", "--outDir", str(pasta / "dist"), "--emptyOutDir")
    rodar(NPX, "esbuild", "servidor/lambda.ts", "--bundle", "--platform=node", "--target=node20",
          "--format=cjs", "--external:@aws-sdk/*", f"--outfile={pasta / 'index.js'}")
    memoria = io.BytesIO()
    with zipfile.ZipFile(memoria, "w", zipfile.ZIP_DEFLATED) as z:
        for arquivo in sorted(pasta.rglob("*")):
            if arquivo.is_file():
                z.write(arquivo, arquivo.relative_to(pasta).as_posix())
    shutil.rmtree(pasta, ignore_errors=True)
    return memoria.getvalue()


def publicar(pacote):
    lam = boto3.client("lambda", region_name=REGIAO)
    conta = boto3.client("sts").get_caller_identity()["Account"]
    role = f"arn:aws:iam::{conta}:role/LabRole"
    config = dict(Runtime="nodejs20.x", Handler="index.handler", Role=role, Timeout=60, MemorySize=512,
                  Description="Painel comercial da Nexo Sistemas: pagina e API que consulta o Athena (nexo_dw)")
    try:
        lam.get_function(FunctionName=NOME)
        lam.update_function_code(FunctionName=NOME, ZipFile=pacote)
        lam.get_waiter("function_updated_v2").wait(FunctionName=NOME)
        lam.update_function_configuration(FunctionName=NOME, **config)
        print(f"Função {NOME} atualizada.")
    except lam.exceptions.ResourceNotFoundException:
        lam.create_function(FunctionName=NOME, Code={"ZipFile": pacote}, **config)
        print(f"Função {NOME} criada.")
    lam.get_waiter("function_active_v2").wait(FunctionName=NOME)
    lam.get_waiter("function_updated_v2").wait(FunctionName=NOME)

    try:
        url = lam.create_function_url_config(FunctionName=NOME, AuthType="NONE")["FunctionUrl"]
    except lam.exceptions.ResourceConflictException:
        url = lam.get_function_url_config(FunctionName=NOME)["FunctionUrl"]
    # Acesso público à URL: as duas permissões são exigidas para URLs sem autenticação.
    for sid, acao, extra in (("url-publica", "lambda:InvokeFunctionUrl", {"FunctionUrlAuthType": "NONE"}),
                             ("url-publica-invocar", "lambda:InvokeFunction", {"InvokedViaFunctionUrl": True})):
        try:
            lam.add_permission(FunctionName=NOME, StatementId=sid, Action=acao, Principal="*", **extra)
        except lam.exceptions.ResourceConflictException:
            pass
    return url


def main():
    pacote = empacotar()
    print(f"Pacote: {len(pacote) / 1024:.0f} KB")
    url = publicar(pacote)
    print(f"\nPainel publicado em:\n  {url}")
    time.sleep(3)
    try:
        saude = json.loads(urllib.request.urlopen(url + "api/saude", timeout=60).read())
        print(f"Teste de conexão: {'ok' if saude.get('ok') else 'FALHOU'} — "
              f"{saude.get('tabelas', {}).get('fato_oportunidade')} oportunidades em {saude.get('ms')} ms")
    except Exception as erro:  # a URL pode levar alguns segundos para propagar
        print(f"Teste de conexão ainda não respondeu: {erro}")


if __name__ == "__main__":
    main()
