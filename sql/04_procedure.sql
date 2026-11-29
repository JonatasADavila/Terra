USE terra_a3;

DROP PROCEDURE IF EXISTS sp_resumo_mobilidade;

DELIMITER $$
CREATE PROCEDURE sp_resumo_mobilidade(
    IN p_inicio_ms BIGINT UNSIGNED,
    IN p_fim_ms BIGINT UNSIGNED
)
SQL SECURITY INVOKER
READS SQL DATA
BEGIN
    IF p_inicio_ms IS NULL OR p_fim_ms IS NULL OR p_inicio_ms >= p_fim_ms THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Informe inicio menor que fim, em milissegundos UTC.';
    END IF;

    -- Cenário de comparação: 10 km/L e 2,035 kg de CO2 por litro.
    -- O resultado é uma estimativa de emissões diretas evitadas, sem medir a qualidade do ar.
    SELECT modal, origem, COUNT(*) AS registros,
           ROUND(SUM(metros) / 1000, 3) AS distancia_km,
           ROUND(SUM(CAST(metros_carro_substituidos AS DECIMAL(16,3))) * 2.035 / 10000, 3)
                AS co2_evitado_estimado_kg
    FROM vw_deslocamentos
    WHERE ocorrido_em_ms >= p_inicio_ms AND ocorrido_em_ms < p_fim_ms
    GROUP BY modal, origem
    ORDER BY modal, origem;
END$$
DELIMITER ;
