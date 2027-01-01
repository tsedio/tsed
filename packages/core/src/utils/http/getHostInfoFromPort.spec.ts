import {getHostInfoFromPort} from "./getHostInfoFromPort.js";

describe("buildAddressAndPort()", () => {
  it("should return address and port from a concatened address and port", () => {
    const address = getHostInfoFromPort("http", "0.0.0.0:9000");
    expect(address).toEqual({
      address: "0.0.0.0",
      port: 9000,
      protocol: "http",
      toString: address.toString
    });
  });

  it("should return address and port from a port number", () => {
    const address = getHostInfoFromPort("https", 9000);
    expect(address).toEqual({
      address: "0.0.0.0",
      port: 9000,
      protocol: "https",
      toString: address.toString
    });

    expect(address.toString()).toBe("https://0.0.0.0:9000");
  });

  it("should return unbracketed IPv6 address and port and bracket host in toString()", () => {
    const loopback = getHostInfoFromPort("http", "[::1]:8080");
    expect(loopback).toEqual({
      address: "::1",
      port: 8080,
      protocol: "http",
      toString: loopback.toString
    });
    expect(loopback.toString()).toBe("http://[::1]:8080");

    const anyAddr = getHostInfoFromPort("https", "[::]:3000");
    expect(anyAddr).toEqual({
      address: "::",
      port: 3000,
      protocol: "https",
      toString: anyAddr.toString
    });
    expect(anyAddr.toString()).toBe("https://[::]:3000");

    const fullAddr = getHostInfoFromPort("http", "[2001:db8::1]:8443");
    expect(fullAddr).toEqual({
      address: "2001:db8::1",
      port: 8443,
      protocol: "http",
      toString: fullAddr.toString
    });
    expect(fullAddr.toString()).toBe("http://[2001:db8::1]:8443");
  });

  it("should handle bracketed IPv6 address without a port", () => {
    const address = getHostInfoFromPort("http", "[::1]");
    expect(address).toEqual({
      address: "::1",
      port: undefined,
      protocol: "http",
      toString: address.toString
    });
    expect(address.toString()).toBe("http://[::1]");
  });
});
