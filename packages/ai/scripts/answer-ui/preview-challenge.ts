/** Run from apps/web so the production runner resolves its agent-browser dependency. */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { UserId } from "@avenire/contracts";
import { WIDGET_THEME_TOKENS } from "@avenire/ui/tokens";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import { wrapWidget } from "../../src/outputs/widgets.ts";
import { createLocalRunner } from "../../src/tools/preview/runner.ts";

const dir = process.argv[2];
if (!dir) throw new Error("Pass a challenge directory containing widget.html.");
const width = Number(process.argv[3] ?? 736);
if (!Number.isInteger(width) || width < 240 || width > 1600)
  throw new Error("Choose a width between 240 and 1600.");
const appearance = process.argv[4] === "light" ? "light" : "dark";
const requireWebGL = process.argv.includes("--require-webgl");
const output = resolve(dir, `${appearance}-${width}`);
const html = await readFile(resolve(dir, "widget.html"), "utf8");
const runner = createLocalRunner(
  await Effect.runPromise(
    Config.all({
      PATH: Config.String("PATH"),
      HOME: Config.String("HOME"),
      XDG_RUNTIME_DIR: Config.String("XDG_RUNTIME_DIR").pipe(Config.withDefault("")),
    }),
  ),
);
const ctx = {
  userId: UserId.make("challenge"),
  agent: "ruth" as const,
  fullAccess: false,
  timeZone: "UTC",
};
const report = await runner(
  {
    width,
    appearance,
    requireWebGL,
    tokens: WIDGET_THEME_TOKENS[appearance],
    document: (origin) =>
      Effect.runPromise(wrapWidget(ctx, { title: "Preview", html }, origin, appearance)),
  },
  AbortSignal.timeout(60000),
);
const { screenshot, screenshots, ...rest } = report;
await Promise.all(
  screenshots.map(async ({ image }, i) => {
    if (image.data) await writeFile(`${output}-${i}.png`, Buffer.from(image.data, "base64"));
  }),
);
if (screenshot) await writeFile(`${output}-sheet.png`, Buffer.from(screenshot.data, "base64"));
await writeFile(
  output + ".json",
  JSON.stringify({ ...rest, captures: screenshots.map((s) => s.label) }, null, 2),
);
process.stdout.write(
  JSON.stringify({
    ok: report.ok,
    width,
    appearance,
    rendering: report.rendering,
    summary: report.summary,
    errors: report.errors.slice(0, 2),
    actions: report.interactions.length,
    accessibility: report.accessibility.length,
  }) + "\n",
);
if (!report.ok) process.exitCode = 1;
