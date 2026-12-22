import { SentiSenseError } from "./errors.js";

/** The error for a member of the client that 1.0.0 removed. @internal */
export function removedError(name: string, instead: string): SentiSenseError {
  return new SentiSenseError(`${name} was removed in sentisense 1.0.0. ${instead}`, undefined, "removed");
}

/** Fields 1.0.0 removed that the API can still send, by the kind of row they are on. @internal */
export const REMOVED_FIELDS = {
  entityRow: ["id", "iconUrl"],
  entity: ["iconUrl"],
  statement: ["sharesOutstanding", "source", "dataSource"],
  documents: ["searchTicker"],
  rating: ["betaNotice"],
  consensusDay: ["source"],
  breakdownRow: ["hierarchicalKey"],
} as const;

/**
 * Delete the removed fields from a response row, in place. The row stays an ordinary object: a getter
 * that throws would break code that copies every property, such as immer 10. @internal
 */
export function withoutRemoved<T>(row: T, removed: readonly string[]): T {
  if (row !== null && typeof row === "object") {
    for (const name of removed) delete (row as Record<string, unknown>)[name];
  }
  return row;
}

/** {@link withoutRemoved} over a list; anything else comes back as it was. @internal */
export function rowsWithoutRemoved<T>(rows: T, removed: readonly string[]): T {
  if (Array.isArray(rows)) for (const row of rows) withoutRemoved(row, removed);
  return rows;
}
