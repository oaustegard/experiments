// esbuild driver. @babylonjs/core 9.x lists most modules as side-effect free, but the engine class
// hierarchy and feature registrations (InstancedMesh, shadows...) only initialise when those modules run,
// so every @babylonjs/core module that gets imported is kept. Costs about 7 KB over the tree-shaken bundle.
import { build } from "esbuild";
await build({
  entryPoints: ["src/main.js"], bundle: true, minify: true, format: "esm", target: "es2022",
  legalComments: "none", outfile: "web/app.js", logLevel: "warning",
  plugins: [{ name: "babylon-side-effects", setup(b) {
    b.onResolve({ filter: /\.js$/ }, async (a) => {
      if (a.pluginData === "skip") return;
      const r = await b.resolve(a.path, { resolveDir: a.resolveDir, kind: a.kind, pluginData: "skip" });
      if (/@babylonjs[\\/]core/.test(r.path)) r.sideEffects = true;
      return r;
    });
  } }],
});
