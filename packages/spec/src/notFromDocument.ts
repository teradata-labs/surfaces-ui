/**
 * The exports of `@surfaces-ui/document` that `@surfaces-ui/spec` does not pass on, each with why. Everything else
 * `document` exports is listed in `fromDocument.ts`; `passedOn.test.ts` holds the two lists to every export of
 * `document`. This file is not part of the package's API: no index exports it.
 */
export const NOT_FROM_DOCUMENT: Readonly<Record<string, string>> = {};
