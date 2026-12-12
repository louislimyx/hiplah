import "server-only";

export const NOTE_AUTHOR_MAX_LENGTH = 40;
export const NOTE_BODY_MAX_LENGTH = 400;

export function normalizeNoteBody(input: unknown) {
  if (typeof input !== "string") return null;
  const body = input.trim();
  return body.length >= 1 && body.length <= NOTE_BODY_MAX_LENGTH ? body : null;
}
