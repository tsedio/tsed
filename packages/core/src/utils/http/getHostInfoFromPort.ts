/**
 * Parses an address-port combination and returns host information with protocol.
 *
 * Accepts either a numeric port or a string in the format "address:port" (including bracketed IPv6 "[::1]:port").
 * Returns an object with protocol, address, port, and a toString method for URL formatting.
 *
 * @public
 * @since v7.0.0
 */
export function getHostInfoFromPort(protocol: string, addressPort: any) {
  let address = "0.0.0.0";
  let port = addressPort;

  if (typeof addressPort === "string") {
    if (addressPort.startsWith("[")) {
      const closingBracket = addressPort.indexOf("]");

      if (closingBracket > -1) {
        address = addressPort.slice(1, closingBracket);
        port = addressPort[closingBracket + 1] === ":" ? +addressPort.slice(closingBracket + 2) : undefined;
      }
    } else if (addressPort.indexOf(":") > -1) {
      [address, port] = addressPort.split(":");
      port = +port;
    }
  }

  return {
    protocol,
    address,
    port: port as number,
    toString() {
      const host = this.address.includes(":") ? `[${this.address}]` : this.address;
      return [`${this.protocol}://${host}`, typeof this.port === "number" && this.port].filter(Boolean).join(":");
    }
  };
}

/**
 * Type alias for the return value of {@link getHostInfoFromPort}.
 *
 * @public
 * @since v7.0.0
 */
export type ReturnHostInfoFromPort = ReturnType<typeof getHostInfoFromPort>;
