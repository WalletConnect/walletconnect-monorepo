/**
 * Decoding helpers for the embedded WASM binary.
 *
 * These only rely on web-standard APIs (`atob`, `Uint8Array`) so they work in
 * browsers without a global `Buffer` polyfill. `Buffer` is used only as a
 * fallback base64 decoder when `atob` is not available.
 */

import { PayError } from "../types/index.js";
// eslint-disable-next-line import/no-extraneous-dependencies
import decompress from "brotli/decompress";

/**
 * Decode base64 string to Uint8Array
 */
export function base64Decode(base64: string): Uint8Array {
  if (typeof atob === "function") {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  throw new PayError(
    "INITIALIZATION_ERROR",
    "No base64 decoder available (requires atob or Buffer)",
  );
}

/**
 * Decompress brotli data
 */
export async function decompressBrotli(compressed: Uint8Array): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    try {
      // The brotli decoder only reads `length` and indexed bytes, so a plain
      // Uint8Array works; its type definitions only declare `Buffer`.
      const decompressed = decompress(compressed as Parameters<typeof decompress>[0]);
      resolve(new Uint8Array(decompressed));
    } catch (error) {
      reject(
        new PayError(
          "INITIALIZATION_ERROR",
          `Brotli decompression failed: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
  });
}
