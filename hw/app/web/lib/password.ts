// Password hashing (bcrypt, same as the seed in db/migrate.mjs).
import bcrypt from 'bcryptjs';

// Compared against when the username does not exist, so both paths cost the same.
const DUMMY_HASH = '$2a$12$ExAgFAh12oNjEe5ueeOhnO24YEDvLJoZc4c6YH5bi5COdUMyDHhg2';

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  try {
    const ok = await bcrypt.compare(plain, hash || DUMMY_HASH);
    return ok && !!hash;
  } catch {
    return false;
  }
}
