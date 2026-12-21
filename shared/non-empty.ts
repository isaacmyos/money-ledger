// Settings read from the environment, where an empty variable means the same as an unset one
// (a workflow or a hosting dashboard often sets a name to ""). No imports.

/** The text, or undefined when it is absent or empty: `nonEmpty(env.X) ?? fallback`. */
export const nonEmpty = (text: string | undefined): string | undefined =>
  text === undefined || text === "" ? undefined : text;
