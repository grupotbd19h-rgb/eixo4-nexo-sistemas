"""
Gera uma URL de entrada no console da AWS a partir das credenciais do laboratório.

    python url_console.py [janela]        janela no formato do CloudWatch: PT6H, P14D...

O Learner Lab entrega credenciais temporárias, e o console só abre pelo botão do
laboratório. Para capturar o painel por programa (capturar_painel_cloudwatch.mjs),
as mesmas credenciais são trocadas por um token de login federado, que abre o
console direto no painel nexo-observabilidade. A URL vale por 15 minutos e dá o
mesmo acesso que as credenciais já dão: não deve ser compartilhada.
"""
import json
import sys
import urllib.parse
import urllib.request

import boto3

PAINEL = "nexo-observabilidade"
REGIAO = "us-east-1"
FEDERACAO = "https://signin.aws.amazon.com/federation"


def main():
    janela = sys.argv[1] if len(sys.argv) > 1 else "PT6H"
    c = boto3.Session().get_credentials().get_frozen_credentials()
    sessao = json.dumps({"sessionId": c.access_key, "sessionKey": c.secret_key, "sessionToken": c.token})
    resposta = urllib.request.urlopen(f"{FEDERACAO}?Action=getSigninToken&Session={urllib.parse.quote_plus(sessao)}")
    token = json.loads(resposta.read())["SigninToken"]
    destino = (f"https://{REGIAO}.console.aws.amazon.com/cloudwatch/home?region={REGIAO}"
               f"#dashboards/dashboard/{PAINEL}?start={janela}")
    print(f"{FEDERACAO}?Action=login&Issuer=nexo&Destination={urllib.parse.quote_plus(destino)}&SigninToken={token}")


if __name__ == "__main__":
    main()
