import {DITest} from "@tsed/di";

import {defaultAlterLog} from "./defaultAlterLog.js";

function createCtx(headers: Record<string, unknown>) {
  return {
    request: {
      method: "GET",
      url: "url",
      headers,
      route: "route"
    }
  } as never;
}

describe("defaultAlterLog", () => {
  afterEach(() => DITest.reset());

  it("should return the expected log object", () => {
    expect(
      defaultAlterLog("info", {test: "test"}, {
        request: {
          method: "GET",
          url: "url",
          headers: {
            "x-forwarded-for": "value"
          },
          route: "route"
        }
      } as never)
    ).toEqual({
      method: "GET",
      route: "route",
      test: "test",
      url: "url"
    });
  });
  it("should return the expected log object (without route)", () => {
    expect(
      defaultAlterLog("info", {test: "test"}, {
        request: {
          method: "GET",
          url: "url",
          headers: {
            "x-forwarded-for": "value"
          }
        }
      } as never)
    ).toEqual({
      method: "GET",
      route: "url",
      test: "test",
      url: "url"
    });
  });
  it("should return the expected log object with extras info", () => {
    expect(
      defaultAlterLog("error", {test: "test"}, {
        request: {
          method: "GET",
          url: "url",
          headers: {
            "x-forwarded-for": "value"
          },
          route: "route"
        }
      } as never)
    ).toEqual({
      method: "GET",
      route: "route",
      test: "test",
      url: "url",
      body: undefined,
      headers: {
        "x-forwarded-for": "value"
      },
      params: undefined,
      query: undefined
    });
  });

  describe("redact", () => {
    const headers = {
      Authorization: "Bearer token",
      cookie: "sid=1",
      "set-cookie": ["sid=1"],
      "proxy-authorization": "Basic xxx",
      "X-Api-Key": "key",
      "x-forwarded-for": "value"
    };

    it("should redact the sensitive headers by default (case-insensitive)", () => {
      DITest.create();
      const ctx = createCtx(headers);

      const log: Record<string, unknown> = defaultAlterLog("error", {}, ctx);

      expect(log.headers).toEqual({
        Authorization: "[REDACTED]",
        cookie: "[REDACTED]",
        "set-cookie": "[REDACTED]",
        "proxy-authorization": "[REDACTED]",
        "X-Api-Key": "[REDACTED]",
        "x-forwarded-for": "value"
      });
      // the request headers are left untouched
      expect((ctx as any).request.headers.Authorization).toEqual("Bearer token");
    });

    it("should redact only the configured headers", () => {
      DITest.create({logger: {redact: ["cookie"]}});

      const log: Record<string, unknown> = defaultAlterLog("error", {}, createCtx(headers));

      expect(log.headers).toEqual({...headers, cookie: "[REDACTED]"});
    });

    it("should keep the headers when redact is false", () => {
      DITest.create({logger: {redact: false}});

      const log: Record<string, unknown> = defaultAlterLog("error", {}, createCtx(headers));

      expect(log.headers).toBe(headers);
    });

    it("should not throw on a single header name from an env configuration", () => {
      DITest.create({logger: {redact: "authorization"}});

      const log: Record<string, unknown> = defaultAlterLog("error", {}, createCtx(headers));

      expect(log.headers).toEqual({...headers, Authorization: "[REDACTED]"});
    });

    it("should keep the headers and params already carried by the log entry", () => {
      DITest.create();

      const entry = {headers: {"x-custom-secret": "[REDACTED]"}, params: {client_secret: "[REDACTED]"}};
      const log: Record<string, unknown> = defaultAlterLog("error", entry, createCtx({...headers, "x-custom-secret": "secret"}));

      expect(log.headers).toEqual({"x-custom-secret": "[REDACTED]"});
      expect(log.params).toEqual({client_secret: "[REDACTED]"});
    });

    it("should use the redact setting given as argument", () => {
      const log: Record<string, unknown> = defaultAlterLog("error", {}, createCtx(headers), ["cookie"]);

      expect(log.headers).toEqual({...headers, cookie: "[REDACTED]"});
    });

    it("should use the redact function", () => {
      DITest.create({
        logger: {
          redact: (key: string, value: unknown) => (key === "x-forwarded-for" ? "[HIDDEN]" : value)
        }
      });

      const log: Record<string, unknown> = defaultAlterLog("error", {}, createCtx(headers));

      expect(log.headers).toEqual({...headers, "x-forwarded-for": "[HIDDEN]"});
    });
  });
});
