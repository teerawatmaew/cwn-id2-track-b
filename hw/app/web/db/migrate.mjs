import { readFile } from 'node:fs/promises';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const users = [
  { username: 'staff1', role: 'staff', unit_code: 'U1' },
  { username: 'staff2', role: 'staff', unit_code: 'U2' },
  { username: 'reviewer1', role: 'reviewer', unit_code: null },
  { username: 'admin1', role: 'admin', unit_code: null },
];

try {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(schema);
  await pool.query(`INSERT INTO units (code, name) VALUES ('U1', 'ชายฝั่ง'), ('U2', 'ตอนใน') ON CONFLICT (code) DO NOTHING`);
  const passwordHash = await bcrypt.hash('Hw-test-pass', 12);
  for (const user of users) {
    await pool.query(
      `INSERT INTO users (username, password_hash, role, unit_code)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE SET role = EXCLUDED.role, unit_code = EXCLUDED.unit_code`,
      [user.username, passwordHash, user.role, user.unit_code],
    );
  }
} finally {
  await pool.end();
}
