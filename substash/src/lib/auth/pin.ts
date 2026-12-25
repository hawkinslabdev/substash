import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { sha256hex, timingSafeEqual } from "@/lib/utils/crypto";

const scryptAsync = promisify<string, string, number, Buffer>(scrypt);

export async function hashPin(
  pin: string,
  salt = randomBytes(16).toString("hex"),
): Promise<string> {
  const key = await scryptAsync(pin, salt, 32);
  return `${salt}:${key.toString("hex")}`;
}

/** Hashes from before scrypt are a bare SHA-256, without a salt */
export const isLegacyHash = (stored: string) => !stored.includes(":");

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const actual = isLegacyHash(stored)
    ? await sha256hex(pin)
    : await hashPin(pin, stored.split(":")[0]);
  return timingSafeEqual(actual, stored);
}
