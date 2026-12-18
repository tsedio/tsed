import "../../test/app/controllers/oidc/InteractionsCtrl.js";
import {Env} from "@tsed/core";
import {OidcProvider} from "./OidcProvider.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {runInContext} from "@tsed/di";

describe("OidcProvider", () => {
  describe("Production", () => {
    beforeEach(() =>
      PlatformTest.create({
        env: Env.PROD,
        oidc: {
          issuer: "http://localhost:8081",
          secureKey: ["secureKey"]
        }
      })
    );
    afterEach(() => PlatformTest.reset());

    it("should create oidc instance", () => {
      const oidcProvider = PlatformTest.get<OidcProvider>(OidcProvider);

      // @ts-ignore
      expect(oidcProvider.getInteractionsUrl()({}, {uid: "uid"})).toEqual("/interaction/uid");
    });
  });
  describe("createErrorHandler()", () => {
    beforeEach(() =>
      PlatformTest.create({
        env: Env.PROD,
        oidc: {
          issuer: "http://localhost:8081",
          secureKey: ["secureKey"]
        }
      })
    );
    afterEach(() => PlatformTest.reset());

    it("should intercept all oidc errors", async () => {
      const oidcProvider = PlatformTest.get<OidcProvider>(OidcProvider);
      const $ctx = PlatformTest.createDIContext();
      vi.spyOn($ctx.logger, "error");

      const fn = (oidcProvider as any).createErrorHandler("event");
      await runInContext($ctx, () =>
        fn(
          {
            headers: {
              origin: "origin"
            },
            oidc: {
              params: {
                client_id: "client_id"
              }
            }
          },
          {error: "error", error_description: "error_description", error_detail: "error_detail"},
          "account_id",
          "sid"
        )
      );

      expect($ctx.logger.error).toHaveBeenCalledWith({
        account_id: "account_id",
        error: {error_description: "error_description", error_detail: "error_detail", error: "error"},
        event: "OIDC_ERROR",
        headers: {
          origin: "origin"
        },
        params: {client_id: "client_id"},
        sid: "sid",
        type: "event"
      });
    });
    it("should intercept all oidc errors (in request context)", async () => {
      const oidcProvider = PlatformTest.get<OidcProvider>(OidcProvider);
      const ctx = PlatformTest.createRequestContext();

      vi.spyOn(ctx.logger, "error");

      const fn = (oidcProvider as any).createErrorHandler("event");

      await runInContext(ctx, () => {
        fn(
          {
            headers: {
              origin: "origin"
            },
            oidc: {
              params: {
                client_id: "client_id"
              }
            }
          },
          {error: "error", error_description: "error_description", error_detail: "error_detail"},
          "account_id",
          "sid"
        );
      });

      expect(ctx.logger.error).toHaveBeenCalledWith({
        account_id: "account_id",
        error: {error_description: "error_description", error_detail: "error_detail", error: "error"},
        event: "OIDC_ERROR",
        headers: {
          origin: "origin"
        },
        params: {client_id: "client_id"},
        sid: "sid",
        type: "event"
      });
    });
    it("should redact sensitive headers and params", async () => {
      const oidcProvider = PlatformTest.get<OidcProvider>(OidcProvider);
      const $ctx = PlatformTest.createDIContext();
      vi.spyOn($ctx.logger, "error");

      const fn = (oidcProvider as any).createErrorHandler("event");
      await runInContext($ctx, () =>
        fn(
          {
            headers: {
              origin: "origin",
              authorization: "Basic secret",
              Cookie: "_session=secret",
              "set-cookie": ["a=secret"],
              "proxy-authorization": "Bearer secret",
              "x-api-key": "secret"
            },
            oidc: {
              params: {
                client_id: "client_id",
                grant_type: "authorization_code",
                client_secret: "secret",
                code: "secret",
                refresh_token: "secret",
                code_verifier: "secret",
                client_assertion: "secret",
                id_token_hint: "secret",
                password: "secret",
                access_token: "secret",
                token: "secret",
                subject_token: "secret",
                logout_token: "secret",
                device_code: "secret",
                auth_req_id: "secret"
              }
            }
          },
          {error: "error"},
          "account_id",
          "sid"
        )
      );

      const logged = vi.mocked($ctx.logger.error).mock.calls[0][0] as any;

      expect(logged.headers).toEqual({
        origin: "origin",
        authorization: "[REDACTED]",
        Cookie: "[REDACTED]",
        "set-cookie": "[REDACTED]",
        "proxy-authorization": "[REDACTED]",
        "x-api-key": "[REDACTED]"
      });
      expect(logged.params).toEqual({
        client_id: "client_id",
        grant_type: "authorization_code",
        client_secret: "[REDACTED]",
        code: "[REDACTED]",
        refresh_token: "[REDACTED]",
        code_verifier: "[REDACTED]",
        client_assertion: "[REDACTED]",
        id_token_hint: "[REDACTED]",
        password: "[REDACTED]",
        access_token: "[REDACTED]",
        token: "[REDACTED]",
        subject_token: "[REDACTED]",
        logout_token: "[REDACTED]",
        device_code: "[REDACTED]",
        auth_req_id: "[REDACTED]"
      });
    });
  });
  describe("createErrorHandler() with logRedact settings", () => {
    beforeEach(() =>
      PlatformTest.create({
        env: Env.PROD,
        oidc: {
          issuer: "http://localhost:8081",
          secureKey: ["secureKey"],
          logRedact: {
            headers: ["X-Custom-Secret"],
            params: ["custom_param"]
          }
        }
      })
    );
    afterEach(() => PlatformTest.reset());

    it("should replace the default lists with the configured ones", async () => {
      const oidcProvider = PlatformTest.get<OidcProvider>(OidcProvider);
      const $ctx = PlatformTest.createDIContext();
      vi.spyOn($ctx.logger, "error");

      const fn = (oidcProvider as any).createErrorHandler("event");
      await runInContext($ctx, () =>
        fn(
          {
            headers: {authorization: "Basic value", "x-custom-secret": "secret"},
            oidc: {params: {client_secret: "value", custom_param: "secret"}}
          },
          {error: "error"},
          "account_id",
          "sid"
        )
      );

      const logged = vi.mocked($ctx.logger.error).mock.calls[0][0] as any;

      expect(logged.headers).toEqual({authorization: "Basic value", "x-custom-secret": "[REDACTED]"});
      expect(logged.params).toEqual({client_secret: "value", custom_param: "[REDACTED]"});
    });
  });
  describe("createErrorHandler() with logRedact functions or false", () => {
    const redactParams = vi.fn((key: string, value: unknown) => (key.endsWith("_secret") ? "***" : value));

    beforeEach(() =>
      PlatformTest.create({
        env: Env.PROD,
        oidc: {
          issuer: "http://localhost:8081",
          secureKey: ["secureKey"],
          logRedact: {
            headers: false,
            params: redactParams
          }
        }
      })
    );
    afterEach(() => PlatformTest.reset());

    const ctx = {
      headers: {authorization: "Basic value"},
      oidc: {params: {client_id: "client_id", client_secret: "secret"}}
    };

    async function logError() {
      const oidcProvider = PlatformTest.get<OidcProvider>(OidcProvider);
      const $ctx = PlatformTest.createDIContext();
      vi.spyOn($ctx.logger, "error");

      const fn = (oidcProvider as any).createErrorHandler("event");
      await runInContext($ctx, () => fn(ctx, {error: "error"}, "account_id", "sid"));

      return vi.mocked($ctx.logger.error).mock.calls[0][0] as any;
    }

    it("should apply a function setting", async () => {
      const logged = await logError();

      expect(logged.params).toEqual({client_id: "client_id", client_secret: "***"});
      expect(redactParams).toHaveBeenCalledWith("client_secret", "secret", ctx);
    });
    it("should keep the values as is with false", async () => {
      const logged = await logError();

      expect(logged.headers).toEqual({authorization: "Basic value"});
    });
  });
});
