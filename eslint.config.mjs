import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Server-only modules: they touch the file system, SQLite or child processes.
// Client code may import their types, never their values.
const serverOnlyModules = [
  "@/lib/db/*",
  "@/lib/services/*",
  "@/lib/parser/*",
  "@/lib/websocket/*",
  "@/lib/api/*",
  "@/lib/hooks/*",
  "@/lib/sources",
  "@/lib/session-cost",
  "@/lib/pricing/pricebank",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Import boundaries: code flows one way, shared -> features -> app.
  // See CODING_STANDARDS.md ("Architecture").
  {
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            {
              target: ["./lib", "./types", "./components", "./hooks", "./store"],
              from: "./app",
              message: "Only Next.js routes live in app/; move shared code out instead of importing from it.",
            },
            {
              target: ["./lib", "./types"],
              from: ["./components", "./hooks", "./store"],
              message: "lib/ and types/ sit below the UI and must not import from it.",
            },
            {
              target: "./types",
              from: "./lib",
              message: "types/ holds plain declarations and imports nothing from lib/.",
            },
            {
              target: "./components/ui",
              from: ["./components", "./store"],
              except: ["./ui"],
              message: "components/ui holds generic primitives with no app knowledge.",
            },
            {
              target: "./components/shared",
              from: "./components",
              except: ["./shared", "./ui", "./theme-toggle.tsx", "./source-switcher.tsx"],
              message: "components/shared must not depend on a feature folder.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["components/**", "hooks/**", "store/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: serverOnlyModules,
              allowTypeImports: true,
              message: "Server-only module: client code may import its types only (use `import type`).",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
