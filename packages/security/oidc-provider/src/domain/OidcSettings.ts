import type {Adapter} from "@tsed/adapters";
import type {Configuration} from "oidc-provider";
import type {JwksKeyParameters} from "@tsed/jwks";
import type {OidcAccountsMethods} from "./OidcAccountsMethods.js";
import type {Type} from "@tsed/core";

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
   * Keys whose values are replaced with `[REDACTED]` in OIDC error logs. A configured list replaces the default one.
   */
  logRedact?: {
    /**
     * Request headers to redact (case-insensitive).
     * Default: `authorization`, `proxy-authorization`, `cookie`, `set-cookie`, `x-api-key`.
     */
    headers?: string[];
    /**
     * OAuth params to redact (case-insensitive).
     * Default: `access_token`, `actor_token`, `client_assertion`, `client_secret`, `code`, `code_verifier`,
     * `id_token_hint`, `logout_token`, `password`, `refresh_token`, `subject_token`, `token`.
     */
    params?: string[];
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
