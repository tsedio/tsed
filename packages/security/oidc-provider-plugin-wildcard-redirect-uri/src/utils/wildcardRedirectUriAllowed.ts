const hasWildcardHost = (redirectUri: string) => {
  const {hostname} = new URL(redirectUri);
  return hostname.includes("*");
};

const parseUrl = (uri: string) => {
  try {
    return new URL(uri);
  } catch {
    return undefined;
  }
};

const escapeRegExp = (value: string) => value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

// `*` matches one or more DNS label characters and never crosses a dot.
const hostnamePattern = (wildcardHostname: string) =>
  new RegExp("^" + wildcardHostname.split("*").map(escapeRegExp).join("[a-z0-9-]+") + "$");

const wildcardMatches = (redirectUri: string, wildcardUri: string) => {
  const actual = parseUrl(redirectUri);
  const expected = parseUrl(wildcardUri);

  if (!actual || !expected || actual.username || actual.password) {
    return false;
  }

  return (
    actual.protocol === expected.protocol &&
    actual.port === expected.port &&
    actual.pathname === expected.pathname &&
    actual.search === expected.search &&
    actual.hash === expected.hash &&
    hostnamePattern(expected.hostname).test(actual.hostname)
  );
};

export function wildcardRedirectUriAllowed(
  originalRedirectUriAllowed: any,
  redirectUriOrPostLogoutRedirectUri: "redirectUris" | "postLogoutRedirectUris"
) {
  return function (
    this: {
      redirectUris?: string[];
      postLogoutRedirectUris?: string[];
    },
    redirectUri: string
  ) {
    const uris = this[redirectUriOrPostLogoutRedirectUri] || [];

    if (uris.some(hasWildcardHost)) {
      const wildcardUris = uris.filter(hasWildcardHost);
      return wildcardUris.some(wildcardMatches.bind(undefined, redirectUri)) || originalRedirectUriAllowed.call(this, redirectUri);
    }
    return originalRedirectUriAllowed.call(this, redirectUri);
  };
}
