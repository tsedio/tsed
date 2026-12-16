import {wildcardRedirectUriAllowed} from "./wildcardRedirectUriAllowed.js";

describe("wildcardRedirectUriAllowed()", () => {
  it("should call the original function if there is no wildcard in client redirect_uris", () => {
    const originalRedirectUriAllowed = vi.fn();
    wildcardRedirectUriAllowed(originalRedirectUriAllowed, "redirectUris").call(
      {
        redirectUris: ["https://redirect.test.com"]
      },
      "https://redirect.test.com"
    );
    expect(originalRedirectUriAllowed).toHaveBeenCalledWith("https://redirect.test.com");
  });

  it("should return original function result if client has wildcard uris but not used", () => {
    const originalRedirectUriAllowed = vi.fn().mockReturnValue(true);
    const result = wildcardRedirectUriAllowed(originalRedirectUriAllowed, "redirectUris").call(
      {
        redirectUris: ["https://test.com/titi", "https://*.test.com/toto"]
      },
      "https://test.com/titi"
    );
    expect(originalRedirectUriAllowed).toHaveBeenCalledWith("https://test.com/titi");
    expect(result).toEqual(true);
  });
  it("should return true if the redirect_uri match client redirect_uri with wildcard", () => {
    const originalRedirectUriAllowed = vi.fn();
    const result = wildcardRedirectUriAllowed(originalRedirectUriAllowed, "redirectUris").call(
      {
        redirectUris: ["https://*.test.com/"]
      },
      "https://toto.test.com/"
    );
    expect(originalRedirectUriAllowed).not.toHaveBeenCalledWith();
    expect(result).toEqual(true);
  });
  it("should return true if the post_logout_redirect_uri match client redirect_uri with wildcard", () => {
    const originalRedirectUriAllowed = vi.fn();
    const result = wildcardRedirectUriAllowed(originalRedirectUriAllowed, "postLogoutRedirectUris").call(
      {
        postLogoutRedirectUris: ["https://*.test.com/"]
      },
      "https://toto.test.com/"
    );
    expect(originalRedirectUriAllowed).not.toHaveBeenCalledWith();
    expect(result).toEqual(true);
  });

  describe("wildcard matching", () => {
    const allowed = (redirectUri: string, pattern = "https://*.example.com/cb") =>
      wildcardRedirectUriAllowed(vi.fn().mockReturnValue(false), "redirectUris").call({redirectUris: [pattern]}, redirectUri);

    it.each(["https://a.example.com/cb", "https://a-b.example.com/cb", "https://A.Example.com/cb"])("should accept %s", (redirectUri) => {
      expect(allowed(redirectUri)).toEqual(true);
    });

    it("should accept a prefixed label wildcard", () => {
      expect(allowed("https://app-1.example.com/cb", "https://app-*.example.com/cb")).toEqual(true);
    });

    it.each([
      // userinfo
      "https://evil.com@sub.example.com/cb",
      "https://user:pass@sub.example.com/cb",
      // pattern suffix hidden in path, query or hash
      "https://evil.com/.example.com/cb",
      "https://evil.com/?.example.com/cb",
      "https://evil.com/#.example.com/cb",
      "https://evil.com?x=.example.com/cb",
      // wildcard must not cross labels or become empty
      "https://a.b.example.com/cb",
      "https://.example.com/cb",
      "https://example.com/cb",
      "https://evilexample.com/cb",
      "https://a.example.com.evil.com/cb",
      // other port, path, protocol, query or hash
      "https://a.example.com:8443/cb",
      "https://a.example.com/cb/extra",
      "https://a.example.com/other",
      "http://a.example.com/cb",
      "https://a.example.com/cb?x=1",
      "https://a.example.com/cb#x",
      "not a url"
    ])("should reject %s", (redirectUri) => {
      expect(allowed(redirectUri)).toEqual(false);
    });
  });
});
