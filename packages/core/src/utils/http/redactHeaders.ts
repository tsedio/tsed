/**
 * Header names replaced by `"[REDACTED]"` when no redact setting is given:
 * `authorization`, `proxy-authorization`, `cookie`, `set-cookie` and `x-api-key`.
 *
 * @public
 */
export const DEFAULT_REDACTED_HEADERS: readonly string[] = ["authorization", "proxy-authorization", "cookie", "set-cookie", "x-api-key"];

/**
 * Header redaction setting: a list of header names (case-insensitive), a function that returns the value to keep
 * for each header, or `false` to keep all headers as is.
 *
 * @public
 */
export type RedactHeadersSetting<Ctx = unknown> = false | readonly string[] | ((key: string, value: unknown, ctx: Ctx) => unknown);

const REDACTED = "[REDACTED]";
const lists = new WeakMap<readonly string[], Set<string>>();

function toSet(list: readonly string[]) {
  let set = lists.get(list);

  if (!set) {
    set = new Set(list.map((key) => String(key).toLowerCase()));
    lists.set(list, set);
  }

  return set;
}

/**
 * Return the headers with the values matched by `redact` replaced by `"[REDACTED]"` (or by the value
 * returned by the `redact` function).
 *
 * The input is never changed: a copy is made only when a value is replaced, otherwise the same object is returned.
 * `false` returns the headers as is, a single header name is accepted, and any other invalid value falls back to
 * {@link DEFAULT_REDACTED_HEADERS}.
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
      typeof redact === "string"
        ? new Set([(redact as string).toLowerCase()])
        : toSet(Array.isArray(redact) ? redact : DEFAULT_REDACTED_HEADERS);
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
