import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "./username";

const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    // The same password can be typed as different characters on different keyboards.
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) => (error ? reject(error) : resolve(key))),
  );

export const passwordFits = (input: unknown): input is string =>
  typeof input === "string" && input.length >= PASSWORD_MIN && input.length <= PASSWORD_MAX;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}

/** Takes as long without a saved hash, so the wait doesn't tell who has an account. */
export async function checkPassword(password: string, saved: string | null | undefined) {
  const [salt, key] = (saved ?? "").split(".");
  const given = await derive(password, salt ? Buffer.from(salt, "base64url") : randomBytes(16));
  const expected = Buffer.from(key ?? "", "base64url");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
