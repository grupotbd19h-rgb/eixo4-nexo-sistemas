-- Etapa 5: amplia a janela da camada bruta para 2026 inteiro.
--
-- As tabelas já existem (etapa-3/sql/01_raw.sql usa CREATE ... IF NOT EXISTS),
-- então a nova faixa de partições é aplicada por ALTER TABLE. A projeção de
-- partições não procura pastas fora da faixa declarada: sem este passo, o
-- Athena simplesmente não enxergaria os meses novos, sem dar erro nenhum.
--
--    python ../etapa-3/rodar_athena.py sql/01_ampliar_janela.sql

ALTER TABLE nexo_raw.crm_oportunidades
SET TBLPROPERTIES ('projection.dt.range' = '2025-11-01,2026-12-31');

ALTER TABLE nexo_raw.meta_insights_diario
SET TBLPROPERTIES ('projection.dt.range' = '2026-01-01,2026-12-31');

ALTER TABLE nexo_raw.planilhas_metas_mensais
SET TBLPROPERTIES ('projection.dt.range' = '2026-01-01,2026-12-01');
