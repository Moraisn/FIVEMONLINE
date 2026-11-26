-- 0002_ledger_procedure.sql — Écriture atomique et idempotente du registre (D-102).
-- Un seul point d'écriture pour le jeu ET les services web : CALL ledger_post(...).
-- STATUT : écrite, NON exécutée. Points à vérifier en intégration (K-008) :
--   * JSON_TABLE dans un UPDATE multi-table (MariaDB 10.11)
--   * ordre d'acquisition des verrous (scan PK croissant attendu)

ALTER TABLE ledger_transactions ADD COLUMN fingerprint VARCHAR(512) NOT NULL DEFAULT '' AFTER idempotency_key;

DELIMITER //
CREATE PROCEDURE ledger_post(
  IN p_tx_id       CHAR(26),
  IN p_key         VARCHAR(128),
  IN p_fingerprint VARCHAR(512),
  IN p_reason      VARCHAR(64),
  IN p_origin      VARCHAR(64),
  IN p_actor       BIGINT UNSIGNED,
  IN p_postings    JSON,          -- [{"a": accountId, "v": signedAmount}, ...]
  IN p_metadata    JSON
)
proc: BEGIN
  DECLARE v_existing_id CHAR(26) DEFAULT NULL;
  DECLARE v_existing_fp VARCHAR(512) DEFAULT NULL;
  DECLARE v_count INT DEFAULT 0;
  DECLARE v_distinct INT DEFAULT 0;
  DECLARE v_sum BIGINT DEFAULT 0;
  DECLARE v_locked INT DEFAULT 0;
  DECLARE v_bad INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;

  START TRANSACTION;

  SELECT id, fingerprint INTO v_existing_id, v_existing_fp
    FROM ledger_transactions WHERE idempotency_key = p_key FOR UPDATE;
  IF v_existing_id IS NOT NULL THEN
    COMMIT;
    IF v_existing_fp <> p_fingerprint THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'IDEMPOTENCY_CONFLICT';
    END IF;
    SELECT 'REPLAYED' AS status, v_existing_id AS tx_id;
    LEAVE proc;
  END IF;

  SELECT COUNT(*), COUNT(DISTINCT account_id), COALESCE(SUM(amount), 0)
    INTO v_count, v_distinct, v_sum
    FROM JSON_TABLE(p_postings, '$[*]' COLUMNS (account_id BIGINT UNSIGNED PATH '$.a', amount BIGINT PATH '$.v')) jt;
  IF v_count < 2 OR v_distinct <> v_count THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_REQUEST'; END IF;
  IF v_sum <> 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNBALANCED'; END IF;

  -- Verrouillage des comptes concernés (scan de clé primaire croissant).
  SELECT COUNT(*) INTO v_locked FROM ledger_accounts
    WHERE id IN (SELECT account_id FROM JSON_TABLE(p_postings, '$[*]' COLUMNS (account_id BIGINT UNSIGNED PATH '$.a')) j)
    FOR UPDATE;
  IF v_locked <> v_count THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNKNOWN_ACCOUNT'; END IF;

  SELECT COUNT(*) INTO v_bad FROM ledger_accounts
    WHERE frozen AND id IN (SELECT account_id FROM JSON_TABLE(p_postings, '$[*]' COLUMNS (account_id BIGINT UNSIGNED PATH '$.a')) j);
  IF v_bad > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ACCOUNT_FROZEN'; END IF;

  SELECT COUNT(*) INTO v_bad
    FROM ledger_accounts la
    JOIN JSON_TABLE(p_postings, '$[*]' COLUMNS (account_id BIGINT UNSIGNED PATH '$.a', amount BIGINT PATH '$.v')) jt ON jt.account_id = la.id
    WHERE NOT la.allow_negative AND la.balance + jt.amount < 0;
  IF v_bad > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INSUFFICIENT_FUNDS'; END IF;

  INSERT INTO ledger_transactions (id, idempotency_key, fingerprint, reason, origin, actor_character_id, metadata, created_at)
    VALUES (p_tx_id, p_key, p_fingerprint, p_reason, p_origin, p_actor, p_metadata, UTC_TIMESTAMP(3));

  UPDATE ledger_accounts la
    JOIN JSON_TABLE(p_postings, '$[*]' COLUMNS (account_id BIGINT UNSIGNED PATH '$.a', amount BIGINT PATH '$.v')) jt ON jt.account_id = la.id
    SET la.balance = la.balance + jt.amount, la.version = la.version + 1;

  INSERT INTO ledger_entries (tx_id, account_id, amount, balance_after)
    SELECT p_tx_id, la.id, jt.amount, la.balance
    FROM ledger_accounts la
    JOIN JSON_TABLE(p_postings, '$[*]' COLUMNS (account_id BIGINT UNSIGNED PATH '$.a', amount BIGINT PATH '$.v')) jt ON jt.account_id = la.id
    ORDER BY la.id;

  COMMIT;
  SELECT 'POSTED' AS status, p_tx_id AS tx_id;
END //
DELIMITER ;
