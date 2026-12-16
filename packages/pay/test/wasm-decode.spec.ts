/**
 * WASM decode tests
 *
 * The embedded WASM binary must decode in browsers, which have no global `Buffer`.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { base64Decode, decompressBrotli } from "../src/providers/wasm-decode.js";
import { YTTRIUM_PAY } from "../src/providers/wasm/wasm-data.js";

const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d];

describe("WASM decode without a global Buffer", () => {
  const globals = globalThis as { Buffer?: typeof Buffer };
  let originalBuffer: typeof Buffer | undefined;

  beforeEach(() => {
    originalBuffer = globals.Buffer;
    delete globals.Buffer;
  });

  afterEach(() => {
    globals.Buffer = originalBuffer;
  });

  it("should decode and decompress the embedded WASM binary", async () => {
    // #given
    expect(typeof globals.Buffer).toBe("undefined");

    // #when
    const compressed = base64Decode(YTTRIUM_PAY);
    const wasmBytes = await decompressBrotli(compressed);

    // #then
    expect(wasmBytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(wasmBytes.subarray(0, 4))).toEqual(WASM_MAGIC);
    expect(WebAssembly.validate(wasmBytes)).toBe(true);
  });
});

describe("WASM decode with a global Buffer", () => {
  it("should decode base64 with Buffer when atob is unavailable", () => {
    // #given
    const globals = globalThis as { atob?: typeof atob };
    const originalAtob = globals.atob;
    delete globals.atob;

    try {
      // #when
      const bytes = base64Decode("AGFzbQ==");

      // #then
      expect(Array.from(bytes)).toEqual(WASM_MAGIC);
    } finally {
      globals.atob = originalAtob;
    }
  });
});
