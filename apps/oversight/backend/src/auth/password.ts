import crypto from "node:crypto";

export interface ScryptParameters {
  keyLength: number;
  cost: number;
  blockSize: number;
  parallelization: number;
}

export const passwordParameters: ScryptParameters = {
  keyLength: 64,
  cost: 16384,
  blockSize: 8,
  parallelization: 1,
};

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(
      password,
      salt,
      passwordParameters.keyLength,
      { N: passwordParameters.cost, r: passwordParameters.blockSize, p: passwordParameters.parallelization },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(
          `scrypt$${passwordParameters.cost}$${passwordParameters.blockSize}$${passwordParameters.parallelization}$${salt.toString("base64")}$${derivedKey.toString("base64")}`,
        );
      },
    );
  });
}

export function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return Promise.resolve(false);
  const cost = Number(parts[1]);
  const blockSize = Number(parts[2]);
  const parallelization = Number(parts[3]);
  if (!Number.isInteger(cost) || cost < 1024 ||
      !Number.isInteger(blockSize) || blockSize < 1 ||
      !Number.isInteger(parallelization) || parallelization < 1) {
    return Promise.resolve(false);
  }
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(parts[4], "base64");
    expected = Buffer.from(parts[5], "base64");
  } catch {
    return Promise.resolve(false);
  }
  if (salt.length === 0 || expected.length === 0) return Promise.resolve(false);

  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      expected.length,
      { N: cost, r: blockSize, p: parallelization },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey.length === expected.length &&
          crypto.timingSafeEqual(derivedKey, expected));
      },
    );
  });
}
