import {describe, expect, it} from "vitest";
import {isModernProtocolRequest} from "./isModernProtocolRequest.js";

describe("isModernProtocolRequest()", () => {
  it.each([
    ["2026-07-28", true],
    ["2027-01-01", true],
    ["2025-11-25", false],
    ["2025-03-26", false],
    ["latest", false],
    [undefined, false],
    [["2026-07-28"], false]
  ])("returns %s => %s", (version, expected) => {
    expect(isModernProtocolRequest({"mcp-protocol-version": version})).toBe(expected);
  });
});
