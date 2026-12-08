import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const next = require.resolve("next/dist/bin/next");
const env = {
  ...process.env,
  JWT_SECRET: randomBytes(32).toString("hex"),
  TRUST_CLOUDFLARE_PROXY: "0",
  HFUTMC_UI_DEMO: "1",
  NEXT_PUBLIC_API_URL: "/api",
};
for (const key of Object.keys(env)) {
  if (/^(AI_|CF_|FEISHU_|R2_)/i.test(key)) env[key] = "";
}
const child = spawn(process.execPath, [next, "dev", "--hostname", "127.0.0.1"], {
  stdio: "inherit",
  env,
});
child.on("error", error => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", code => { process.exitCode = code ?? 0; });
