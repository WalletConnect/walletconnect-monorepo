import { resolve } from "path";
import pkg from "./package.json" with { type: "json" };
import createConfig, { input, plugins, isExternal } from "../../rollup.config.js";

const external = Object.keys(pkg.dependencies);

const WASM_PROVIDER = resolve("src/providers/wasm.ts");
const WASM_PROVIDER_NATIVE = resolve("src/providers/wasm.native.ts");

// React Native never uses the WASM provider (see `detectProviderType`), but the
// default entry imports it statically, which pulls the wasm-bindgen glue (with
// module-scope TextDecoder calls that crash Hermes without a spec-compliant
// polyfill), the base64 WebAssembly binary and `brotli` into RN bundles.
// The React Native build swaps `providers/wasm.ts` for a stub with the same API.
export const reactNativeWasmStub = {
  name: "react-native-wasm-stub",
  async resolveId(source, importer, options) {
    if (!importer || !source.startsWith(".")) return null;
    const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
    if (resolved?.id === WASM_PROVIDER) {
      return WASM_PROVIDER_NATIVE;
    }
    return null;
  },
};

export const reactNativeBuild = {
  input,
  plugins: [reactNativeWasmStub, ...plugins],
  external: isExternal(external),
  output: {
    file: "./dist/index.native.cjs",
    format: "cjs",
    exports: "named",
    interop: "auto",
    name: pkg.name,
    sourcemap: true,
  },
};

export default createConfig(pkg.name, external, {}, {}, {}, [reactNativeBuild]);
