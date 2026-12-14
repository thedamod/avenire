import { fileURLToPath } from "node:url";
import "vite-plus/test/config";
import { defineConfig } from "vite-plus";

const IGNORED = [
  "context/**",
  "dist",
  "dist-electron",
  ".next",
  ".expo",
  "node_modules",
  "pnpm-lock.yaml",
  "*.tsbuildinfo",
  "packages/database/drizzle/**",
  "packages/ai/src/skills/skills.ts",
  "apps/mobile/ios/**",
  "apps/mobile/android/**",
];

export default defineConfig({
  test: {
    alias: { "~": fileURLToPath(new URL("./apps/web/src", import.meta.url)) },
    environment: "node",
    exclude: ["**/context/**", "**/node_modules/**", "**/dist/**", "**/.next/**", "**/patches/**"],
    hookTimeout: 60_000,
    testTimeout: 60_000,
  },
  staged: {
    "*": "vp fmt --no-error-on-unmatched-pattern",
  },
  fmt: {
    ignorePatterns: IGNORED,
    sortPackageJson: {},
  },
  lint: {
    ignorePatterns: IGNORED,
    plugins: ["eslint", "oxc", "react", "unicorn", "typescript"],
    categories: {
      correctness: "warn",
      suspicious: "warn",
      perf: "warn",
    },
    rules: {
      "react-in-jsx-scope": "off",
      "react-hooks/exhaustive-deps": "off",
      "eslint/no-shadow": "off",
      "eslint/no-underscore-dangle": "off",
      "unicorn/consistent-function-scoping": "off",
      "unicorn/no-array-sort": "off",
      "oxc/no-map-spread": "off",
      "typescript/no-floating-promises": "off",
    },
    options: {
      reportUnusedDisableDirectives: "error",
      typeAware: false,
      typeCheck: false,
    },
  },
});
