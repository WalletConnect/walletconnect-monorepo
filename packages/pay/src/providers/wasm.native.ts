/**
 * WASM Backend stub for React Native builds of WalletConnect Pay SDK
 *
 * React Native never uses the WASM provider (see `detectProviderType`), so the
 * React Native build (`dist/index.native.cjs`) swaps `./wasm.js` for this module.
 * This keeps the WebAssembly binary, the wasm-bindgen glue and `brotli` out of
 * React Native bundles, while exposing the same API as `./wasm.ts`.
 */

import type { PayProvider, PayProviderConfig } from "../types/index.js";
import { PayError } from "../types/index.js";
import type { PayBackend } from "./provider.js";

const WASM_UNAVAILABLE_MESSAGE =
  "The WASM Pay provider is not available in React Native. Use the native module instead.";

/**
 * Reset WASM state (for testing only). No-op in React Native.
 */
export function resetWasmState(): void {
  // Nothing to reset: WASM is never loaded in React Native.
}

/**
 * Check if WASM provider is available. Always false in React Native.
 */
export function isWasmProviderAvailable(): boolean {
  return false;
}

/**
 * WASM backend placeholder. Cannot be constructed in React Native.
 */
class WasmBackend implements PayBackend {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  constructor(_config: PayProviderConfig) {
    throw new PayError("INITIALIZATION_ERROR", WASM_UNAVAILABLE_MESSAGE);
  }

  getPaymentOptions(_requestJson: string): Promise<string> {
    return Promise.reject(new PayError("INITIALIZATION_ERROR", WASM_UNAVAILABLE_MESSAGE));
  }

  getRequiredPaymentActions(_requestJson: string): Promise<string> {
    return Promise.reject(new PayError("INITIALIZATION_ERROR", WASM_UNAVAILABLE_MESSAGE));
  }

  confirmPayment(_requestJson: string): Promise<string> {
    return Promise.reject(new PayError("INITIALIZATION_ERROR", WASM_UNAVAILABLE_MESSAGE));
  }
}

/**
 * Create a WASM provider instance. Always throws in React Native.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function createWasmProvider(_config: PayProviderConfig): PayProvider {
  throw new PayError("INITIALIZATION_ERROR", WASM_UNAVAILABLE_MESSAGE);
}

// Export for testing
export { WasmBackend };

/*
 * Compile-time check that this stub keeps the same API as `./wasm.ts`.
 * The published types come from `./wasm.ts`, so any drift here would make the
 * React Native build disagree with its own type declarations. These are
 * type-only references (erased at build time), so the WASM glue is not bundled.
 */
type WasmApi = typeof import("./wasm.js");
type StubApi = typeof import("./wasm.native.js");
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
// Public members only: private fields make class types nominal.
type PublicShape<T> = { [K in keyof T]: T[K] };
type FunctionExports = Exclude<keyof WasmApi, "WasmBackend">;

type SameExportNames = Assert<Exact<keyof WasmApi, keyof StubApi>>;
type SameFunctionSignatures = Assert<
  Exact<Pick<WasmApi, FunctionExports>, Pick<StubApi, FunctionExports>>
>;
type SameBackendConstructor = Assert<
  Exact<
    ConstructorParameters<WasmApi["WasmBackend"]>,
    ConstructorParameters<StubApi["WasmBackend"]>
  >
>;
type SameBackendPublicShape = Assert<
  Exact<
    PublicShape<InstanceType<WasmApi["WasmBackend"]>>,
    PublicShape<InstanceType<StubApi["WasmBackend"]>>
  >
>;

/** @internal Referenced only so the checks above are type-checked. */
export type WasmStubApiCheck = [
  SameExportNames,
  SameFunctionSignatures,
  SameBackendConstructor,
  SameBackendPublicShape,
];
