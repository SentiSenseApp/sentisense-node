/** `kb-person-65` from the older `kb/person/65`; anything else comes back as it was. @internal */
export function publicId<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  const old = /^kb\/([^/]+)\/([^/]+)$/.exec(value);
  return old ? `kb-${old[1]}-${old[2]}` : value;
}

/**
 * Give every `kbEntityId` and `entityId` in a response its one spelling, in place, so a result reads
 * the same whichever spelling the API sent. @internal
 */
export function withPublicIds<T>(value: T): T {
  if (Array.isArray(value)) {
    for (const item of value) withPublicIds(item);
  } else if (value !== null && typeof value === "object") {
    const row = value as Record<string, unknown>;
    for (const key of Object.keys(row)) {
      if (key === "kbEntityId" || key === "entityId") row[key] = publicId(row[key]);
      else withPublicIds(row[key]);
    }
  }
  return value;
}
