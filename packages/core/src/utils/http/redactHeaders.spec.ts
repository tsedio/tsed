import {DEFAULT_REDACTED_HEADERS, redactHeaders} from "./redactHeaders.js";

describe("redactHeaders", () => {
  const headers = {
    Authorization: "Bearer token",
    cookie: "sid=1",
    "set-cookie": ["sid=1"],
    "proxy-authorization": "Basic xxx",
    "X-Api-Key": "key",
    "x-forwarded-for": "value"
  };
  const redacted = {
    Authorization: "[REDACTED]",
    cookie: "[REDACTED]",
    "set-cookie": "[REDACTED]",
    "proxy-authorization": "[REDACTED]",
    "X-Api-Key": "[REDACTED]",
    "x-forwarded-for": "value"
  };

  it("should redact the default headers (case-insensitive) without changing the input", () => {
    expect(redactHeaders(headers, DEFAULT_REDACTED_HEADERS)).toEqual(redacted);
    expect(headers.Authorization).toEqual("Bearer token");
  });
  it("should redact only the given headers", () => {
    expect(redactHeaders(headers, ["cookie"])).toEqual({...headers, cookie: "[REDACTED]"});
  });
  it("should accept a single header name", () => {
    expect(redactHeaders(headers, "COOKIE")).toEqual({...headers, cookie: "[REDACTED]"});
  });
  it("should return the headers as is when redact is false", () => {
    expect(redactHeaders(headers, false)).toBe(headers);
  });
  it("should return the same object when no header matches", () => {
    const other = {"x-forwarded-for": "value"};

    expect(redactHeaders(other, DEFAULT_REDACTED_HEADERS)).toBe(other);
  });
  it("should return undefined headers as is", () => {
    expect(redactHeaders(undefined, DEFAULT_REDACTED_HEADERS)).toBeUndefined();
  });
  it("should call the function with the key, the value and the context", () => {
    const ctx = {id: "ctx"};
    const fn = vi.fn((key: string, value: unknown) => (key === "x-forwarded-for" ? "[HIDDEN]" : value));

    expect(redactHeaders(headers, fn, ctx)).toEqual({...headers, "x-forwarded-for": "[HIDDEN]"});
    expect(fn).toHaveBeenCalledWith("cookie", "sid=1", ctx);
  });
  it("should see the changes of a mutable list", () => {
    const names = ["authorization"];

    expect(redactHeaders(headers, names).cookie).toEqual("sid=1");
    names.push("cookie");
    expect(redactHeaders(headers, names).cookie).toEqual("[REDACTED]");
  });
  it("should give the same result for a frozen list on each call", () => {
    const names = Object.freeze(["cookie"]);

    expect(redactHeaders(headers, names)).toEqual({...headers, cookie: "[REDACTED]"});
    expect(redactHeaders(headers, names)).toEqual({...headers, cookie: "[REDACTED]"});
  });
  it("should redact nothing with an empty list", () => {
    expect(redactHeaders(headers, [])).toBe(headers);
  });
  it("should use the default list when the list holds a non-string value", () => {
    expect(redactHeaders(headers, [null] as never)).toEqual(redacted);
    expect(redactHeaders(headers, ["cookie", 1] as never)).toEqual(redacted);
  });
  it.each([true, 1, null, undefined, {}])("should use the default list for an invalid value (%s)", (value) => {
    expect(redactHeaders(headers, value as never)).toEqual(redacted);
  });
});
