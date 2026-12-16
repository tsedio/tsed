import type {Adapter} from "@tsed/adapters";
import type {Configuration, KoaContextWithOIDC} from "oidc-provider";
import type {JwksKeyParameters} from "@tsed/jwks";
import type {OidcAccountsMethods} from "./OidcAccountsMethods.js";
import type {RedactHeadersSetting, Type} from "@tsed/core";

export interface OidcSettings extends Configuration {
  /**
   * force the secure cookie. By default, in dev mode it's disabled and in production it's enabled.
   */
  secureCookies?: boolean;
  /**
   * Path on which the oidc-provider instance is mounted.
   */
  path?: string;
  /**
   * Issuer URI. By default, Ts.ED create issuer with http://localhost:${httpPort}
   */
  issuer?: string;
  /**
   * Path to store jwks keys.
   */
  jwksPath?: string;
  /**
   * Generate jwks from given certificates
   */
  certificates?: JwksKeyParameters[];
  /**
   * Secure keys.
   */
  secureKey?: string[];
  /**
   * Enable proxy.
   */
  proxy?: boolean;
  /**
   * Allow redirect_uri on HTTP protocol and localhost domain.
   */
  allowHttpLocalhost?: boolean;
  /**
   * Injectable service to manage accounts.
   */
  Accounts?: Type<OidcAccountsMethods>;
  /**
   * Injectable adapter to manage database connexion.
   */
  Adapter?: Type<Adapter>;
  /**
   * Use the connection name for the OIDCRedisAdapter.
   */
  connectionName?: string;

  plugins?: TsED.OIDCPluginSettings;

  /**
   * Values replaced by `"[REDACTED]"` in the OIDC error logs. Each option accepts the same values as
   * [`logger.redact`](https://tsed.dev/docs/logger.html#redact-sensitive-headers): a key name or a list of key names
   * (case-insensitive, a list replaces the default one), a function `(key, value, ctx) => value`, or `false` to log
   * the values as is.
   */
  logRedact?: {
    /**
     * Request headers to redact. Default: `DEFAULT_REDACTED_HEADERS` from `@tsed/core`.
     */
    headers?: RedactHeadersSetting<KoaContextWithOIDC>;
    /**
     * OAuth params to redact. Default: `DEFAULT_OIDC_REDACTED_PARAMS`.
     */
    params?: RedactHeadersSetting<KoaContextWithOIDC>;
  };

  render?: {
    /**
     * By default ["clientSecret"] is omitted
     */
    omitClientProps?: string[];
  };
}

declare global {
  namespace TsED {
    interface OIDCPluginSettings {}

    interface Configuration {
      oidc: OidcSettings;
    }
  }
}
