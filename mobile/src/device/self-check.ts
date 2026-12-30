import { argon2id } from "~/device/argon2";

/**
 * Only while the app is being built (__DEV__): does this phone's encryption give exactly what the
 * website gives? If not, a red screen says so before anyone writes a note with it.
 */
const MASTER = "eb487f89b034d8a0036465f256edd0c4926795f2afbd3dbc651ca48a46ad1870";
const PROOF = "584c73cc2a4de2794f20899a855be43d485f08169a38378c20b498c710819ddb";
const SEALED = "1c4928cede509c78349c3627845b30b506d8823f198ba0828b3c26a2bc2efc25a6eefb48f64c0b";

const text = (value: string) => new TextEncoder().encode(value);
const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const bytes = (value: string) => Uint8Array.from(value.match(/../g)!, (pair) => parseInt(pair, 16));
const hkdf = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: text(info) });

export async function checkEncryption() {
  const problems: string[] = [];
  const same = (name: string, got: string, wanted: string) => got !== wanted && problems.push(name);
  try {
    const master = await argon2id({ password: "Sleeves pässwörd", salt: new Uint8Array(16).fill(7), memorySize: 1024, iterations: 3, parallelism: 1, hashLength: 32, outputType: "binary" });
    same("Argon2", hex(master), MASTER);
    const known = bytes(MASTER);
    const forBits = await crypto.subtle.importKey("raw", known, "HKDF", false, ["deriveBits"]);
    same("HKDF", hex(new Uint8Array(await crypto.subtle.deriveBits(hkdf("check/proof"), forBits, 256))), PROOF);
    const forKey = await crypto.subtle.importKey("raw", known, "HKDF", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(hkdf("check/key"), forKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const settings = { name: "AES-GCM", iv: new Uint8Array(12).fill(9), additionalData: text("check") };
    same("AES", hex(new Uint8Array(await crypto.subtle.encrypt(settings, key, text("Only you can read this.")))), SEALED);
    const opened = new TextDecoder().decode(await crypto.subtle.decrypt(settings, key, bytes(SEALED)));
    same("AES back", opened, "Only you can read this.");
  } catch (error) {
    problems.push(String(error));
  }
  if (problems.length > 0) console.error("[encryption] This phone's encryption is not the same as the website's:", problems.join(", "));
  else console.log("[encryption] The same as on the website.");
}
