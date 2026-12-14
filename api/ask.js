// POST /api/ask: Ask AI. The code is site/ask/handler.ts, which the build bundles with the place
// files it reads into dist/_ask/ (site/ask/build.ts); vercel.json includes them in this function.
export { default } from "../dist/_ask/handler.mjs";
