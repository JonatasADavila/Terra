USE terra_a3;
SET @inicio_ms = 1795132800000;
SET @fim_ms = @inicio_ms + 86400000;

-- 1. JOIN, filtros geográficos e contagem: alertas ativos, inclusive sem confirmação.
SELECT a.id, a.category, a.description, a.severity, v.confirmacoes
FROM alerts a
JOIN vw_alertas_confirmacoes v ON v.alerta_id = a.id
WHERE a.status = 'active' AND a.expires > @inicio_ms
  AND a.lat BETWEEN -23.5800 AND -23.5400
  AND a.lng BETWEEN -46.6500 AND -46.6200
ORDER BY a.severity DESC, v.confirmacoes DESC, a.id;

-- 2. Ranking diário: só viagens concluídas de usuários com adesão ao ranking.
SELECT u.ranking_alias AS apelido, COUNT(*) AS viagens, SUM(j.points) AS pontos
FROM users u
JOIN journeys j ON j.user_id = u.id
WHERE u.ranking_alias IS NOT NULL AND j.status = 'completed'
  AND j.finished >= @inicio_ms AND j.finished < @fim_ms
GROUP BY u.id, u.ranking_alias
ORDER BY pontos DESC, apelido;

-- 3. Subconsulta correlacionada: participantes com alternativa ao carro declarada.
SELECT u.ranking_alias AS apelido
FROM users u
WHERE u.ranking_alias IS NOT NULL AND EXISTS (
    SELECT 1
    FROM mobility_logs l
    WHERE l.user_id = u.id AND l.replaced_car = 1
      AND l.mode IN ('foot','bike','scooter')
      AND l.traveled_at >= @inicio_ms AND l.traveled_at < @fim_ms
)
ORDER BY apelido;

-- 4. Resumo do período: altere os limites para semana, mês ou ano.
CALL sp_resumo_mobilidade(@inicio_ms, @fim_ms);
