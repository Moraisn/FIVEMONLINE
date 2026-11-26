import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { splitStatements } from '../../tools/migrate/split.ts';

test('découpe simple, commentaires ignorés', () => {
  const s = splitStatements('-- c\nCREATE TABLE a (id INT);\n\nINSERT INTO a VALUES (1);\n');
  assert.deepEqual(s, ['CREATE TABLE a (id INT)', 'INSERT INTO a VALUES (1)']);
});

test('DELIMITER : le corps d\'une procédure reste une seule instruction', () => {
  const sql = 'DELIMITER //\nCREATE PROCEDURE p()\nBEGIN\n  SELECT 1;\n  SELECT 2;\nEND //\nDELIMITER ;\nSELECT 3;';
  const s = splitStatements(sql);
  assert.equal(s.length, 2);
  assert.match(s[0], /^CREATE PROCEDURE p\(\)[\s\S]*SELECT 2;\nEND$/);
  assert.equal(s[1], 'SELECT 3');
});

test('instruction non terminée → erreur', () => {
  assert.throws(() => splitStatements('SELECT 1'), /unterminated/);
});

test('les migrations du dépôt se découpent sans erreur', () => {
  const dir = join(import.meta.dirname, '..', '..', 'database', 'migrations');
  const counts: Record<string, number> = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql'))) counts[f] = splitStatements(readFileSync(join(dir, f), 'utf8')).length;
  assert.ok(counts['0001_foundations.sql'] > 20);
  assert.equal(counts['0002_ledger_procedure.sql'], 2); // ALTER + CREATE PROCEDURE
});
