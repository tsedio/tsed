/**
 * Header names replaced by `"[REDACTED]"` when no redact setting is given:
 * `authorization`, `proxy-authorization`, `cookie`, `set-cookie` and `x-api-key`.
 *
 * @public
 */
export const DEFAULT_REDACTED_HEADERS: readonly string[] = Object.freeze([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key"
]);

/**
 * Header redaction setting: a header name or a list of header names (case-insensitive), a function that returns
 * the value to keep for each header, or `false` to keep all headers as is.
 *
 * @public
 */
export type RedactHeadersSetting<Ctx = unknown> = false | string | readonly string[] | ((key: string, value: unknown, ctx: Ctx) => unknown);

const REDACTED = "[REDACTED]";
const lists = new WeakMap<readonly string[], Set<string>>();

function toSet(list: readonly string[]) {
  if (!list.every((key) => typeof key === "string")) {
    list = DEFAULT_REDACTED_HEADERS;
  }

  // only a frozen list is cached: a mutable one could change between two calls
  const frozen = Object.isFrozen(list);
  let set = frozen ? lists.get(list) : undefined;

  if (!set) {
    set = new Set(list.map((key) => key.toLowerCase()));
    if (frozen) {
      lists.set(list, set);
    }
  }

  return set;
}

/**
 * Return the headers with the values matched by `redact` replaced by `"[REDACTED]"` (or by the value
 * returned by the `redact` function).
 *
 * The input is never changed: a copy is made only when a value is replaced, otherwise the same object is returned.
 * `false` returns the headers as is and `[]` redacts nothing. Any other invalid value, or a list holding a value
 * that is not a string, falls back to {@link DEFAULT_REDACTED_HEADERS}. Freeze the list to reuse its lookup set
 * between calls.
 *
 * @param headers The headers to redact.
 * @param redact The redaction setting.
 * @param ctx A context given to the `redact` function.
 * @public
 */
export function redactHeaders<Headers extends Record<string, unknown> | undefined, Ctx = unknown>(
  headers: Headers,
  redact: RedactHeadersSetting<Ctx>,
  ctx?: Ctx
): Headers {
  if (!headers || redact === false) {
    return headers;
  }

  let replace: (key: string, value: unknown, ctx: Ctx) => unknown;

  if (typeof redact === "function") {
    replace = redact;
  } else {
    // a string can come from an env-based configuration
    const set =
      typeof redact === "string" ? new Set([redact.toLowerCase()]) : toSet(Array.isArray(redact) ? redact : DEFAULT_REDACTED_HEADERS);
    replace = (key, value) => (set.has(key.toLowerCase()) ? REDACTED : value);
  }

  let result: Record<string, unknown> | undefined;

  for (const key of Object.keys(headers)) {
    const value = headers[key];
    const next = replace(key, value, ctx as Ctx);

    if (next !== value) {
      result ??= {...headers};
      result[key] = next;
    }
  }

  return (result ?? headers) as Headers;
}
