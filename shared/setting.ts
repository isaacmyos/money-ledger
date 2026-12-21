// A switch a person flips by editing one line (site/seo/config.ts's LAUNCHED, the transparency
// scores' PUBLISH_TRANSPARENCY_SCORES). Declared through `setting`, its type is boolean, not
// today's value: the compiler checks the code for both positions, so flipping it never meets code
// that was only ever checked for one. No imports, so any file can use it.

/** A boolean a person sets in one place; code that reads it handles either value. */
export const setting = (on: boolean): boolean => on;
