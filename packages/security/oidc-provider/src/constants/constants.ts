export const INTERACTION_CONTEXT = "interactionContext";
export const INTERACTION_PARAMS = "interactionParams";
export const INTERACTION_GRANT_ID = "interactionGrantId";
export const INTERACTION_PROMPT = "interactionPrompt";
export const INTERACTION_UID = "interactionUid";
export const INTERACTION_SESSION = "interactionSession";
export const INTERACTION_DETAILS = "interactionDetails";
export const INTERACTION_OPTIONS = "interactionOptions";
export const INTERACTION = "interaction";
export const INTERACTIONS = "interactions";

/**
 * OAuth params replaced by `"[REDACTED]"` in the OIDC error logs when `oidc.logRedact.params` is not set.
 */
export const DEFAULT_OIDC_REDACTED_PARAMS: readonly string[] = Object.freeze([
  "access_token",
  "actor_token",
  "auth_req_id",
  "client_assertion",
  "client_secret",
  "code",
  "code_verifier",
  "device_code",
  "id_token_hint",
  "logout_token",
  "password",
  "refresh_token",
  "subject_token",
  "token"
]);
