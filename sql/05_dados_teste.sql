USE terra_a3;

-- Dados inteiramente fictícios. Base: 2026-11-20 00:00:00 UTC.
SET @base_ms = 1795132800000;

START TRANSACTION;

INSERT INTO users (id, name, role, consent, ranking_alias, created) VALUES
('a3-u1','Cidadã de teste 1','citizen',1,'CicloTeste',@base_ms),
('a3-u2','Cidadão de teste 2','citizen',1,'PassoTeste',@base_ms),
('a3-u3','Gestora de teste','manager',0,NULL,@base_ms);

INSERT INTO favorites (id,user_id,name,kind,lat,lng,created) VALUES
('a3-f1','a3-u1','Parque demonstrativo','place',-23.5500,-46.6300,@base_ms),
('a3-f2','a3-u2','Estação demonstrativa','place',-23.5580,-46.6340,@base_ms);

INSERT INTO alerts (id,user_id,category,description,lat,lng,severity,status,created,expires) VALUES
('a3-a1','a3-u1','cycleway','Bloqueio fictício na ciclovia',-23.5540,-46.6320,2,'active',@base_ms,@base_ms+86400000),
('a3-a2','a3-u2','lighting','Falha fictícia de iluminação',-23.5610,-46.6410,1,'active',@base_ms,@base_ms+86400000),
('a3-a3','a3-u2','obstacle','Obstáculo fictício já removido',-23.5660,-46.6380,1,'resolved',@base_ms,@base_ms+86400000);

INSERT INTO confirmations (alert_id,user_id,created) VALUES
('a3-a1','a3-u2',@base_ms+3600000);

INSERT INTO journeys (id,user_id,mode,status,started,finished,meters,seconds,points) VALUES
('a3-j1','a3-u1','bike','completed',@base_ms+28800000,@base_ms+29700000,2400,900,30),
('a3-j2','a3-u1','foot','completed',@base_ms+36000000,@base_ms+37200000,1500,1200,15),
('a3-j3','a3-u2','scooter','cancelled',@base_ms+39600000,@base_ms+39720000,350,120,0);

INSERT INTO mobility_logs (id,user_id,mode,traveled_at,meters,replaced_car,created) VALUES
('a3-m1','a3-u1','bike',@base_ms+43200000,5000,1,@base_ms+46800000),
('a3-m2','a3-u2','car',@base_ms+43200000,4200,0,@base_ms+46800000),
('a3-m3','a3-u2','transit',@base_ms+61200000,7200,0,@base_ms+64800000);

INSERT INTO provider_gate (id,last) VALUES ('a3:fonte:ficticia',@base_ms);

COMMIT;
