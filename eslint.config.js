import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // Only the code folders and the root config files, so a scratch folder at the root can't fail
  // `npm run check`. .prettierignore keeps the same list.
  {
    ignores: [
      "*",
      "!api/",
      "!e2e/",
      "!pipeline/",
      "!schema/",
      "!scripts/",
      "!shared/",
      "!site/",
      "!tests/",
      "!*.js",
      "!*.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      // A leading underscore marks a value left out on purpose (e.g. `const { end: _end, ...rest } = spec`).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^_", argsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" },
      ],
    },
  },
);
