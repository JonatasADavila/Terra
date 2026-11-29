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
