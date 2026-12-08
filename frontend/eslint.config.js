// ESLint 配置：TypeScript + React Hooks + React Refresh 规则
import js from "@eslint/js";                          // ESLint 核心规则
import reactHooks from "eslint-plugin-react-hooks";   // React Hooks 规则
import reactRefresh from "eslint-plugin-react-refresh"; // 快速刷新规则
import tseslint from "typescript-eslint";             // TypeScript 规则

export default tseslint.config(
  { ignores: ["dist", "src/api/schema.ts", "openapi.json"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        window: "readonly",
        document: "readonly",
        localStorage: "readonly",
        navigator: "readonly",
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        fetch: "readonly",
      },
    },
  }
);
