USE terra_a3;

-- GPS concluído e diário manual são registros de fontes distintas. Uma viagem
-- registrada duas vezes pelo usuário não é deduplicada por esta visão.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_deslocamentos AS
SELECT user_id, mode AS modal, finished AS ocorrido_em_ms, meters AS metros,
       0 AS metros_carro_substituidos, 'gps' AS origem
FROM journeys
WHERE status = 'completed' AND finished IS NOT NULL
UNION ALL
SELECT user_id, mode, traveled_at, meters,
       CASE WHEN replaced_car = 1 AND mode IN ('foot', 'bike', 'scooter')
            THEN meters ELSE 0 END, 'manual'
FROM mobility_logs;

CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_alertas_confirmacoes AS
SELECT a.id AS alerta_id, a.category AS categoria, a.severity AS severidade,
       a.status AS estado, a.expires AS expira_em_ms, COUNT(c.alert_id) AS confirmacoes
FROM alerts a
LEFT JOIN confirmations c ON c.alert_id = a.id
GROUP BY a.id, a.category, a.severity, a.status, a.expires;
