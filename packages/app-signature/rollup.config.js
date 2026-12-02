import esbuild from "rollup-plugin-esbuild";

// Node only (it signs with node:crypto), so no UMD bundle: ESM and CJS, node built-ins external.
const external = (id) => id.startsWith("node:");
const plugins = [esbuild({ tsconfig: "./tsconfig.json", platform: "node", target: "node18" })];

export default [
  {
    input: "./src/index.ts",
    plugins,
    external,
    output: [
      { file: "./dist/index.js", format: "es", sourcemap: true },
      { file: "./dist/index.cjs", format: "cjs", exports: "named", sourcemap: true },
    ],
  },
  {
    input: "./src/cli.ts",
    plugins,
    external,
    output: { file: "./dist/cli.js", format: "es", sourcemap: true },
  },
];
