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
  // The site reads the pipelines' outputs, not their code (code review 3, C1). Code both need lives
  // in shared/ or schema/; the one import allowed is the dataset registry, whose places() say which
  // places a pipeline covers.
  {
    files: ["site/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)pipeline/(?!layers\\.ts$)",
              message:
                "The site doesn't import pipeline code: move what both need to shared/ or schema/.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["shared/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)(pipeline|site)/",
              message: "shared/ is imported by the pipelines and the site, and imports neither.",
            },
          ],
        },
      ],
    },
  },
);
