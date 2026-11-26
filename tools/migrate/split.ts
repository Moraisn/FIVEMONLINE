// Découpe d'un fichier de migration en instructions, avec prise en charge de la directive client `DELIMITER`
// (procédures stockées). Pur, testé (tests/unit/migrate.test.ts).

export function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let delimiter = ';';
  let buf: string[] = [];
  for (const raw of sql.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const directive = /^\s*DELIMITER\s+(\S+)\s*$/i.exec(line);
    if (directive) {
      if (buf.join('\n').trim()) throw new Error('DELIMITER inside an unterminated statement');
      delimiter = directive[1];
      buf = [];
      continue;
    }
    if (buf.length === 0 && (/^\s*--/.test(line) || line.trim() === '')) continue; // commentaires hors instruction
    buf.push(raw);
    if (line.endsWith(delimiter)) {
      const stmt = buf.join('\n').trimEnd();
      const body = stmt.slice(0, stmt.length - delimiter.length).trim();
      if (body) out.push(body);
      buf = [];
    }
  }
  if (buf.join('\n').trim()) throw new Error('unterminated statement at end of file');
  return out;
}
