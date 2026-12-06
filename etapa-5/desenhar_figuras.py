"""
Desenha as figuras da Etapa 5 em PNG, no mesmo estilo das figuras da Etapa 2.

    python desenhar_figuras.py <pasta_saida>

- arquitetura_painel.png  o caminho de uma consulta, do navegador ao S3
- modelo_painel.png       o modelo estrela que o painel consulta, com as
                          relações entre as tabelas (o equivalente à aba
                          "Modelo" de uma ferramenta de BI)
"""
import math
import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PASTA_FONTES = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
PRETO, CINZA, BRANCO = (0, 0, 0), (232, 232, 232), (255, 255, 255)
CINZA_ESCURO = (90, 90, 90)


def fonte(tamanho, estilo=""):
    arquivo = {"": "arial.ttf", "b": "arialbd.ttf", "i": "ariali.ttf", "bi": "arialbi.ttf"}[estilo]
    return ImageFont.truetype(str(PASTA_FONTES / arquivo), tamanho)


def medir(d, texto, f):
    x0, y0, x1, y1 = d.multiline_textbbox((0, 0), texto, font=f, align="center", spacing=8)
    return x1 - x0, y1 - y0, x0, y0


def texto_centrado(d, cx, cy, texto, f, cor=PRETO):
    w, h, x0, y0 = medir(d, texto, f)
    d.multiline_text((cx - w / 2 - x0, cy - h / 2 - y0), texto, font=f, fill=cor, align="center", spacing=8)


def caixa(d, cx, cy, w, h, titulo, detalhe=""):
    d.rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], fill=CINZA, outline=PRETO, width=3)
    ft, fd = fonte(30, "b"), fonte(25)
    th = medir(d, titulo, ft)[1]
    if not detalhe:
        texto_centrado(d, cx, cy, titulo, ft)
        return
    dh = medir(d, detalhe, fd)[1]
    total = th + 18 + dh
    texto_centrado(d, cx, cy - total / 2 + th / 2, titulo, ft)
    texto_centrado(d, cx, cy + total / 2 - dh / 2, detalhe, fd)


def linha_tracejada(d, p0, p1, largura=3, traco=18, vao=12):
    comp = math.dist(p0, p1)
    ux, uy = (p1[0] - p0[0]) / comp, (p1[1] - p0[1]) / comp
    pos = 0.0
    while pos < comp:
        fim = min(pos + traco, comp)
        d.line([(p0[0] + ux * pos, p0[1] + uy * pos), (p0[0] + ux * fim, p0[1] + uy * fim)], fill=PRETO, width=largura)
        pos += traco + vao


def seta(d, p0, p1, tracejada=False, dupla=False):
    if tracejada:
        linha_tracejada(d, p0, p1)
    else:
        d.line([p0, p1], fill=PRETO, width=4)
    pontas = [(p0, p1)] + ([(p1, p0)] if dupla else [])
    for a, b in pontas:
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        d.polygon([b] + [(b[0] - 26 * math.cos(ang + s * 0.45), b[1] - 26 * math.sin(ang + s * 0.45)) for s in (1, -1)],
                  fill=PRETO)


def rotulo(d, x, y, texto, f):
    w, h, _, _ = medir(d, texto, f)
    d.rectangle([x - w / 2 - 10, y - h / 2 - 8, x + w / 2 + 10, y + h / 2 + 8], fill=BRANCO)
    texto_centrado(d, x, y, texto, f)


# --------------------------------------------------------------- arquitetura
def arquitetura(saida):
    img = Image.new("RGB", (2500, 1160), BRANCO)
    d = ImageDraw.Draw(img)

    for a, b in [((1290, 40), (2460, 40)), ((2460, 40), (2460, 1120)), ((2460, 1120), (1290, 1120)), ((1290, 1120), (1290, 40))]:
        linha_tracejada(d, a, b)
    d.text((1320, 60), "Nuvem AWS (us-east-1)", font=fonte(30, "b"), fill=PRETO)
    for a, b in [((560, 40), (1230, 40)), ((1230, 40), (1230, 1120)), ((1230, 1120), (560, 1120)), ((560, 1120), (560, 40))]:
        linha_tracejada(d, a, b)
    d.text((590, 60), "Servidor do painel (AWS Lambda)", font=fonte(30, "b"), fill=PRETO)

    y = 470
    caixa(d, 260, y, 420, 330, "Navegador",
          "React + TypeScript\n3 páginas: Aquisição,\nFila e Times")
    caixa(d, 895, y, 560, 330, "API em Node.js\n(TypeScript)",
          "GET /api/saude\nGET /api/painel\ncache de 10 minutos")
    caixa(d, 1600, y, 480, 330, "Amazon Athena",
          "banco nexo_dw\nworkgroup primary\nSQL do painel")
    caixa(d, 2195, 280, 420, 260, "AWS Glue\nData Catalog", "esquema das\n7 tabelas")
    caixa(d, 2195, 680, 420, 300, "Amazon S3",
          "dw/: Parquet do\nmodelo estrela\nathena-results/")
    caixa(d, 895, 900, 560, 220, "Permissão de acesso",
          "role LabRole, na Lambda;\n~/.aws/credentials, no servidor local")
    caixa(d, 260, 900, 420, 220, "Cópia gravada", "src/dados.json\n(sem conexão)")

    seta(d, (470, y), (895 - 280, y), dupla=True)
    rotulo(d, 542, y - 50, "HTTP", fonte(24, "i"))
    seta(d, (895 + 280, y), (1600 - 240, y), dupla=True)
    rotulo(d, 1267, y - 50, "AWS SDK", fonte(24, "i"))
    seta(d, (1840, y - 80), (2195 - 210, 300))
    seta(d, (1840, y + 80), (2195 - 210, 660), dupla=True)
    seta(d, (895, 900 - 110), (895, y + 165), tracejada=True)
    seta(d, (260, 900 - 110), (260, y + 165), tracejada=True)

    img.save(saida, dpi=(200, 200))


# -------------------------------------------------------------------- modelo
# Tabelas do nexo_dw, com as colunas que o painel usa. "*" marca a chave da
# dimensão; "#" marca a coluna do fato que aponta para uma dimensão.
TABELAS = {
    "dim_data": ((1300, 250), ["*data", "ano", "mes", "dia", "trimestre", "nome_mes", "dia_semana", "fim_de_semana"]),
    "fato_investimento_anuncio": ((380, 900), ["#data", "#id_campanha", "impressoes", "cliques", "leads",
                                               "investimento", "moeda"]),
    "fato_oportunidade": ((1300, 1130), ["id_oportunidade", "#data_criacao", "#id_campanha", "#id_sdr", "#id_closer",
                                         "#plano_interesse", "#plano_contratado", "fonte", "temperatura",
                                         "porte_empresa", "horas_ate_primeiro_contato", "ganha",
                                         "valor_contrato_12m", "status", "motivo_perda", "uf", "segmento_varejo"]),
    "fato_meta_vendedor": ((2220, 900), ["#data", "#id_colaborador", "funcao", "tipo_meta", "valor_meta"]),
    "dim_campanha": ((380, 1760), ["*id_campanha", "nome_campanha", "objetivo", "plataforma"]),
    "dim_colaborador": ((2220, 1760), ["*id_colaborador", "funcao", "tier", "time", "data_admissao"]),
    "dim_plano": ((1300, 1930), ["*id_plano", "mensalidade", "perfil_cliente"]),
}
RELACOES = [  # (fato, dimensão, coluna da junção)
    ("fato_investimento_anuncio", "dim_campanha", "id_campanha"),
    ("fato_investimento_anuncio", "dim_data", "data"),
    ("fato_oportunidade", "dim_campanha", "id_campanha"),
    ("fato_oportunidade", "dim_data", "data_criacao"),
    ("fato_oportunidade", "dim_colaborador", "id_sdr, id_closer"),
    ("fato_oportunidade", "dim_plano", "plano_interesse,\nplano_contratado"),
    ("fato_meta_vendedor", "dim_colaborador", "id_colaborador"),
    ("fato_meta_vendedor", "dim_data", "data"),
]
LARGURA, CAB, LINHA = 600, 70, 40


def tamanho(nome):
    return LARGURA, CAB + LINHA * len(TABELAS[nome][1]) + 20


def borda(nome, alvo):
    (cx, cy), _ = TABELAS[nome]
    w, h = tamanho(nome)
    dx, dy = alvo[0] - cx, alvo[1] - cy
    t = min((w / 2) / abs(dx) if dx else math.inf, (h / 2) / abs(dy) if dy else math.inf)
    return cx + dx * t, cy + dy * t


def tabela(d, nome):
    (cx, cy), colunas = TABELAS[nome]
    w, h = tamanho(nome)
    x0, y0 = cx - w / 2, cy - h / 2
    fato = nome.startswith("fato")
    d.rectangle([x0, y0, x0 + w, y0 + h], fill=BRANCO, outline=PRETO, width=3)
    d.rectangle([x0, y0, x0 + w, y0 + CAB], fill=PRETO if fato else CINZA, outline=PRETO, width=3)
    texto_centrado(d, cx, y0 + CAB / 2, nome, fonte(29, "b"), BRANCO if fato else PRETO)
    for i, col in enumerate(colunas):
        y = y0 + CAB + 12 + i * LINHA
        marca, nome_col = (col[0], col[1:]) if col[0] in "*#" else ("", col)
        f = fonte(25, "b") if marca == "*" else fonte(25, "i") if marca == "#" else fonte(25)
        d.text((x0 + 26, y), nome_col, font=f, fill=PRETO)
        if marca:
            d.text((x0 + w - 70, y), "PK" if marca == "*" else "FK", font=fonte(21, "b"), fill=CINZA_ESCURO)


def modelo(saida):
    img = Image.new("RGB", (2600, 2090), BRANCO)
    d = ImageDraw.Draw(img)
    rotulos = []
    for fato, dim, chave in RELACOES:
        pf, pd_ = TABELAS[fato][0], TABELAS[dim][0]
        a, b = borda(fato, pd_), borda(dim, pf)
        d.line([a, b], fill=PRETO, width=3)
        comp = math.dist(a, b)
        ux, uy = (b[0] - a[0]) / comp, (b[1] - a[1]) / comp
        nx, ny = uy, -ux
        rotulos.append((a[0] + ux * 38 + nx * 24, a[1] + uy * 38 + ny * 24, "N", fonte(28, "b"), False))
        rotulos.append((b[0] - ux * 38 + nx * 24, b[1] - uy * 38 + ny * 24, "1", fonte(28, "b"), False))
        rotulos.append(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, chave, fonte(23, "i"), True))
    for nome in TABELAS:
        tabela(d, nome)
    for x, y, texto, f, fundo in rotulos:
        if fundo:
            rotulo(d, x, y, texto, f)
        else:
            texto_centrado(d, x, y, texto, f)
    img.save(saida, dpi=(200, 200))


if __name__ == "__main__":
    pasta = Path(sys.argv[1])
    pasta.mkdir(parents=True, exist_ok=True)
    arquitetura(pasta / "arquitetura_painel.png")
    modelo(pasta / "modelo_painel.png")
