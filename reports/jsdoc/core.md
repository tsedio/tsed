### Ts.ED Core — JSDoc Coverage Tracker (packages/core/src)

Purpose

- Track documentation coverage for exported symbols in `packages/core/src`.
- Same rules as the other trackers: document exported symbols only, in English, without the `@example` tag.
- Status legend:
  - [x] Documented (English JSDoc present and conforms to symbols-only)
  - [~] Partial (basic JSDoc present, needs polish/validation)
  - [ ] Pending (no/insufficient JSDoc)

How to use

- Add a file below when you document or change the JSDoc of one of its exported symbols.
- Validate with `pnpm api:build`.

---

## Summary table (per file)

#### utils

- [x] packages/core/src/utils/deepClone.ts — `deepClone` lists the supported values, primitive wrappers included
- [x] packages/core/src/utils/isBoolean.ts — `isBoolean` is primitive only and points to `isBooleanOrBooleanClass` for constructors and wrappers
- [x] packages/core/src/utils/mayBeThenable.ts — `mayBeThenable` tells whether `await` could adopt a value, without reading `then`
- [x] packages/core/src/utils/isPrimitive.ts — `isPrimitive` is primitive only and points to `isPrimitiveOrPrimitiveClass` for constructors and wrappers; `isPrimitiveArray` documents holes, boxed values and the empty array
- [x] packages/core/src/utils/classOf.ts — `classOf` holds the implementation and points to `typeOf` for external data; `getClass` is its deprecated alias
- [x] packages/core/src/utils/typeOf.ts — `typeOf` reads the class from the prototype chain and ignores the own `constructor` / `prototype` keys that `classOf` reads
- [x] packages/core/src/utils/http/redactHeaders.ts — `redactHeaders` copies only on a replaced value, accepts a single name and falls back to `DEFAULT_REDACTED_HEADERS` on invalid values; `RedactHeadersSetting` documents the list, function and `false` forms
- [x] packages/core/src/utils/inheritedDescriptorOf.ts — `inheritedDescriptorOf` starts from the real prototype of an instance and ignores its own `prototype` / `constructor` keys
- [x] packages/core/src/utils/isAssignable.ts — `isAssignable` lists the inherited members an external key must not shadow

---

Last updated: 2027-01-01
