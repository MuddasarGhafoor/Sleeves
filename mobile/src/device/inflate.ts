import { inflateSync } from "fflate";

/** Takes the place of lib/vault/inflate.ts (metro.config.js): phones have no DecompressionStream. */
export const inflateText = async (packed: ArrayBuffer): Promise<string> => new TextDecoder().decode(inflateSync(new Uint8Array(packed)));
