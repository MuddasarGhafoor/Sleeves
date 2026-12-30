/** Unpacks a text from a zip. The phone app has its own version (mobile/src/device/inflate.ts). */
export const inflateText = (packed: ArrayBuffer): Promise<string> =>
  new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
