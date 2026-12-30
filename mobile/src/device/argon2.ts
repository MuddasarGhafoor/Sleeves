import { argon2 } from "react-native-quick-crypto";

/**
 * Takes the place of hash-wasm on the phone (metro.config.js), which can't run WebAssembly. Must
 * give exactly the same bytes: the password opens the same notes here and on the website.
 */
type Options = {
  password: string;
  salt: Uint8Array;
  memorySize: number;
  iterations: number;
  parallelism: number;
  hashLength: number;
  outputType: "binary";
};

export const argon2id = ({ password, salt, memorySize, iterations, parallelism, hashLength }: Options) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const settings = { message: password, nonce: salt, memory: memorySize, passes: iterations, parallelism, tagLength: hashLength };
    argon2("argon2id", settings, (error, bytes) => (error ? reject(error) : resolve(new Uint8Array(bytes))));
  });
