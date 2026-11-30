import fs from "node:fs/promises";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function devCopyEditsPlugin(): Plugin {
  const editsFile = path.resolve(process.cwd(), ".copy-edits-app.json");
  return {
    name: "studiobooth-dev-copy-edits",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/copy-edits", async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        if (req.method === "GET") {
          try {
            const raw = await fs.readFile(editsFile, "utf-8");
            res.end(raw);
          } catch {
            res.end(JSON.stringify({ updatedAt: null, pageUrl: null, edits: [] }));
          }
          return;
        }
        if (req.method === "DELETE") {
          try {
            await fs.unlink(editsFile);
          } catch {
            // ignore
          }
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (req.method === "POST") {
          let body = "";
          req.on("data", (chunk) => {
            body += String(chunk);
          });
          req.on("end", async () => {
            try {
              const payload = JSON.parse(body || "{}");
              const out = {
                updatedAt: new Date().toISOString(),
                pageUrl: typeof payload?.pageUrl === "string" ? payload.pageUrl : null,
                edits: Array.isArray(payload?.edits) ? payload.edits : [],
              };
              await fs.writeFile(editsFile, JSON.stringify(out, null, 2) + "\n", "utf-8");
              res.end(JSON.stringify({ ok: true, count: out.edits.length, file: ".copy-edits-app.json" }));
            } catch (err) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
          return;
        }
        res.statusCode = 405;
        res.end(JSON.stringify({ error: "Method not allowed" }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devCopyEditsPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**", "**/worker/**"],
    },
  },
});
