USE terra_a3;

DROP TRIGGER IF EXISTS trg_confirmacao_inserir;
DROP TRIGGER IF EXISTS trg_confirmacao_atualizar;

DELIMITER $$
CREATE TRIGGER trg_confirmacao_inserir
BEFORE INSERT ON confirmations
FOR EACH ROW
BEGIN
    IF EXISTS (SELECT 1 FROM alerts WHERE id = NEW.alert_id AND user_id = NEW.user_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'O autor nao pode confirmar o proprio alerta.';
    END IF;
END$$

CREATE TRIGGER trg_confirmacao_atualizar
BEFORE UPDATE ON confirmations
FOR EACH ROW
BEGIN
    IF EXISTS (SELECT 1 FROM alerts WHERE id = NEW.alert_id AND user_id = NEW.user_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'O autor nao pode confirmar o proprio alerta.';
    END IF;
END$$
DELIMITER ;
