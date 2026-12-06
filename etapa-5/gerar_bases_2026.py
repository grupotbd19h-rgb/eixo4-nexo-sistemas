"""
Regera as bases sintéticas para o ano de 2026 inteiro (janeiro a dezembro).

    python gerar_bases_2026.py <pasta_saida>

Usa o gerador da Etapa 2 (etapa-2/gerar_bases.py) sem alterar o arquivo: só
os parâmetros mudam, e o resto do caso — volume, conversão, tempo de resposta,
planos, campanhas, time e metas — segue igual. Escreve o mesmo layout de
etapa-2/dados (crm/, meta_ads/, planilhas_comerciais/), pronto para o
particionar.py da Etapa 3 e para o pipeline.

O que muda em relação à Etapa 2:

- Janela: de março–agosto para janeiro–dezembro de 2026. Novembro e dezembro de
  2025 são simulados como aquecimento, para o funil já chegar cheio em janeiro.
- Rastreio: na Etapa 2, 7% dos leads pagos chegavam sem UTM e 2% com o marcador
  {{campaign.name}} não substituído. A falha foi tratada na origem (modelo de URL
  das campanhas) e cai para 1,5% e 0,3%: continua existindo, como em qualquer
  operação real, mas deixa de distorcer o custo de aquisição por campanha.
- Sazonalidade: os meses fortes do varejo (agosto a novembro) e dezembro mais
  fraco, como a regra das bases já descrevia.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "etapa-2"))
import gerar_bases as gb  # noqa: E402

gb.SEMENTE = 2026
gb.AQUECIMENTO = pd.period_range("2025-11", "2025-12", freq="M")
gb.MESES = pd.period_range("2026-01", "2026-12", freq="M")
gb.INICIO = gb.MESES[0].start_time
gb.FIM = gb.MESES[-1].end_time.floor("s")
gb.SAZONALIDADE = {1: 0.88, 2: 0.90, 8: 1.08, 9: 1.08, 10: 1.08, 11: 1.08, 12: 0.92}
gb.SEM_UTM, gb.UTM_QUEBRADA = 0.015, 0.003
gb.rng = np.random.default_rng(gb.SEMENTE)

if __name__ == "__main__":
    gb.main()
