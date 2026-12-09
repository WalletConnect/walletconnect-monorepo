/**
 * React Native build tests
 *
 * The React Native entry (`dist/index.native.cjs`) swaps the WASM provider for a
 * stub, so RN bundles never load the WebAssembly binary or the wasm-bindgen glue.
 */

import { describe, it, expect } from "vitest";
import { rollup } from "rollup";
import * as wasmProvider from "../src/providers/wasm.js";
import * as wasmProviderNative from "../src/providers/wasm.native.js";
import { PayError, type PayProviderConfig } from "../src/types/index.js";
import { reactNativeBuild } from "../rollup.config.js";

const TEST_CONFIG: PayProviderConfig = {
  baseUrl: "https://pay.walletconnect.com",
  projectId: "test-project-id",
  sdkName: "@walletconnect/pay",
  sdkVersion: "1.0.0",
  sdkPlatform: "test",
  bundleId: "com.test.app",
};

describe("React Native WASM stub", () => {
  it("should expose the same exports as the WASM provider", () => {
    // #given
    const wasmExports = Object.keys(wasmProvider).sort();

    // #when
    const nativeExports = Object.keys(wasmProviderNative).sort();

    // #then
    expect(nativeExports).toEqual(wasmExports);
  });

  it("should report WASM as unavailable", () => {
    expect(wasmProviderNative.isWasmProviderAvailable()).toBe(false);
  });

  it("should throw a PayError when creating a WASM provider", () => {
    expect(() => wasmProviderNative.createWasmProvider(TEST_CONFIG)).toThrow(PayError);
  });

  it("should throw a PayError when constructing a WASM backend", () => {
    expect(() => new wasmProviderNative.WasmBackend(TEST_CONFIG)).toThrow(PayError);
  });

  it("should not throw when resetting WASM state", () => {
    expect(() => wasmProviderNative.resetWasmState()).not.toThrow();
  });
});

describe("React Native bundle", () => {
  it("should not include the WASM provider, wasm-bindgen glue, WASM binary or brotli", async () => {
    // #given
    const bundle = await rollup({
      input: reactNativeBuild.input,
      plugins: reactNativeBuild.plugins,
      external: reactNativeBuild.external,
      onwarn: () => undefined,
    });

    // #when
    const { output } = await bundle.generate({ format: "cjs", exports: "named" });
    await bundle.close();
    const [chunk] = output;
    const moduleIds = Object.keys(chunk.modules);
    const imports = chunk.imports;

    // #then
    expect(moduleIds.some((id) => id.endsWith("/src/providers/wasm.native.ts"))).toBe(true);
    expect(moduleIds.some((id) => id.endsWith("/src/providers/wasm.ts"))).toBe(false);
    expect(moduleIds.some((id) => id.includes("/src/providers/wasm/"))).toBe(false);
    expect(imports.some((id) => id.startsWith("brotli"))).toBe(false);
    expect(chunk.code).not.toContain("TextDecoder");
  });
});
