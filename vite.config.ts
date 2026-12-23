import { copyFileSync, createReadStream, existsSync, linkSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import type {} from "vitest/config";

const packages = "node_modules/@langle";

/** Serves the model files from node_modules in dev, and puts them in dist/models when building. */
function models(): Plugin {
  return {
    name: "models",
    configureServer(server) {
      server.middlewares.use("/models", (req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const file = join(packages, path);
        if (!/^\/mt-[a-z-]+\/[\w.-]+$/.test(path) || !existsSync(file)) return next();
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      for (const pkg of readdirSync(packages)) {
        const to = join("dist/models", pkg);
        mkdirSync(to, { recursive: true });
        const manifest = JSON.parse(readFileSync(join(packages, pkg, "manifest.json"), "utf8"));
        const parts = Object.values<{ parts: { path: string }[] }>(manifest.files).flatMap((f) => f.parts.map((p) => p.path));
        for (const f of ["manifest.json", "LICENSE", ...parts]) {
          if (existsSync(join(to, f))) continue;
          // A hard link avoids a second 380 MB copy; fall back to copying across disks.
          try { linkSync(join(packages, pkg, f), join(to, f)); } catch { copyFileSync(join(packages, pkg, f), join(to, f)); }
        }
      }
    },
  };
}

export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], maxWorkers: 4 },
  base: "./",
  plugins: [react(), models()],
  worker: { format: "es" },
  build: { target: "es2023", chunkSizeWarningLimit: 900 },
});
