import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Rules the code doesn't meet everywhere yet. They warn, and `npm run lint` (scripts/lint.ts)
 * fails when a folder has more warnings of one of them than scripts/lint-baseline.json allows, so
 * the counts only go down. Fix them as files are touched, then lower the baseline
 * (`npm run lint -- --update-baseline`).
 */
const BASELINED = {
  // Being fixed: each leaves this list, and becomes an error, once its count is zero.
  ...Object.fromEntries(
    [
      "no-unnecessary-condition",
      "prefer-optional-chain",
      "prefer-nullish-coalescing",
      "no-deprecated",
      "require-await",
      "restrict-template-expressions",
      "no-base-to-string",
      "no-unsafe-member-access",
      "no-unsafe-argument",
      "no-unsafe-assignment",
      "no-unsafe-call",
      "no-unsafe-return",
      "restrict-plus-operands",
      "no-unnecessary-type-parameters",
      "no-misused-promises",
      "no-dynamic-delete",
      "no-unnecessary-type-assertion",
      "no-confusing-void-expression",
      "no-meaningless-void-operator",
    ].map((rule) => [`@typescript-eslint/${rule}`, "warn"]),
  ),
  // `x!` is a crash with no message: narrow, or use the helpers in shared/must.ts, which say what
  // was missing.
  "@typescript-eslint/no-non-null-assertion": "warn",
  // A cast is a claim the compiler can't check. Data read from disk or the network is parsed with
  // its zod schema (shared/read-json.ts); anything else is narrowed. `as const` and `as unknown`
  // are not casts in this sense.
  "no-restricted-syntax": [
    "warn",
    {
      selector:
        "TSAsExpression:not([typeAnnotation.type='TSUnknownKeyword']):not([typeAnnotation.typeName.name='const'])",
      message:
        "A cast: parse data at its boundary with a zod schema (shared/read-json.ts), or narrow the type.",
    },
    {
      selector: "TSTypeAssertion",
      message: "A cast: write `value as T` only where narrowing can't express it.",
    },
  ],
};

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
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      // Numbers read naturally in messages and file names; anything else in a template (null,
      // undefined, an object) is a bug.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      // `() => list.push(x)` as an arrow shorthand is fine.
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      // A switch over a union names every member, or says what the default stands for.
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      // This one prefers `x!` to `x as T`; both are what BASELINED counts down.
      "@typescript-eslint/non-nullable-type-assertion-style": "off",
      // A leading underscore marks a value left out on purpose (e.g. `const { end: _end, ...rest } = spec`).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^_", argsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" },
      ],
    },
  },
  // After the rules above, so a rule's options stay and only its level changes.
  { rules: BASELINED },
  // HTTP handlers answer and stop in one statement: `return json(res, 400, { error })`.
  {
    files: ["site/ask/**/*.ts", "site/feedback/**/*.ts"],
    rules: { "@typescript-eslint/no-confusing-void-expression": "off" },
  },
  // Plain JavaScript (this file, api/*.js) has no types to check.
  { files: ["**/*.js"], ...tseslint.configs.disableTypeChecked },
  // The site reads the pipelines' outputs, not their code. Code both need lives in shared/ or
  // schema/; the one import allowed is the dataset registry, whose places() say which places a
  // pipeline covers.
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
