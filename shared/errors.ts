// What a caught error says, for a message that wraps it with where it happened.

/** The message of a caught error, or the thrown value as text when it isn't an Error. */
export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
