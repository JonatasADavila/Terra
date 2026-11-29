-- Entrega acadêmica Terra A3: execute em uma instância MySQL 8.4.
CREATE DATABASE IF NOT EXISTS terra_a3 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs;
USE terra_a3;

-- Terra A3 · MySQL 8.4 · UTC timestamps are stored as epoch milliseconds.
-- Execute in an empty database selected by the client.
CREATE TABLE users (
  id VARCHAR(255) COLLATE utf8mb4_0900_bin PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'citizen',
  consent TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ranking_alias VARCHAR(20) COLLATE utf8mb4_0900_bin UNIQUE,
  created BIGINT UNSIGNED NOT NULL,
  CHECK (role IN ('citizen','manager')),
  CHECK (consent IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;

CREATE TABLE favorites (
  id VARCHAR(36) COLLATE utf8mb4_0900_bin PRIMARY KEY,
  user_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL,
  name VARCHAR(140) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  lat DOUBLE NOT NULL,
  lng DOUBLE NOT NULL,
  created BIGINT UNSIGNED NOT NULL,
  CONSTRAINT favorites_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX favorites_user_created (user_id,created),
  CHECK (kind IN ('home','work','place')),
  CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;

CREATE TABLE alerts (
  id VARCHAR(36) COLLATE utf8mb4_0900_bin PRIMARY KEY,
  user_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL,
  category VARCHAR(24) NOT NULL,
  description VARCHAR(300) NOT NULL,
  lat DOUBLE NOT NULL,
  lng DOUBLE NOT NULL,
  severity TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  created BIGINT UNSIGNED NOT NULL,
  expires BIGINT UNSIGNED NOT NULL,
  CONSTRAINT alerts_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX alerts_geo (lat,lng),
  INDEX alerts_status_expiry (status,expires),
  CHECK (severity BETWEEN 1 AND 3),
  CHECK (status IN ('active','resolved')),
  CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;

CREATE TABLE confirmations (
  alert_id VARCHAR(36) COLLATE utf8mb4_0900_bin NOT NULL,
  user_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL,
  created BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (alert_id,user_id),
  CONSTRAINT confirmations_alert_fk FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE,
  CONSTRAINT confirmations_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;

CREATE TABLE journeys (
  id VARCHAR(36) COLLATE utf8mb4_0900_bin PRIMARY KEY,
  user_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL,
  mode VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  started BIGINT UNSIGNED NOT NULL,
  finished BIGINT UNSIGNED,
  meters DOUBLE NOT NULL DEFAULT 0,
  seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,
  points BIGINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT journeys_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX journeys_user_status_time (user_id,status,finished),
  INDEX journeys_user_started (user_id,started),
  INDEX journeys_rank_period (status,finished,user_id),
  CHECK (mode IN ('foot','bike','scooter')),
  CHECK (status IN ('active','cancelled','completed')),
  CHECK (meters>=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;

CREATE TABLE provider_gate (
  id VARCHAR(512) COLLATE utf8mb4_0900_bin PRIMARY KEY,
  last BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;
CREATE TABLE IF NOT EXISTS mobility_logs (
 id VARCHAR(36) COLLATE utf8mb4_0900_bin PRIMARY KEY,
 user_id VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL,
 mode VARCHAR(16) NOT NULL,
 traveled_at BIGINT UNSIGNED NOT NULL,
 meters INT UNSIGNED NOT NULL,
 replaced_car TINYINT UNSIGNED NOT NULL DEFAULT 0,
 created BIGINT UNSIGNED NOT NULL,
 CONSTRAINT mobility_logs_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX mobility_logs_user_date (user_id,traveled_at),
 CHECK (mode IN ('foot','bike','scooter','transit','car')),
 CHECK (meters BETWEEN 100 AND 1000000),
 CHECK (replaced_car IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;
