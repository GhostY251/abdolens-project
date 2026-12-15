import bcrypt from "bcryptjs";

const COST = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// Used when the Staff ID does not exist, so the answer takes the same time
// as for a real account (an attacker cannot guess which IDs exist).
export const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", COST);