import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.com",
  "instance-data",
]);

const ALLOWED_PORTS = new Set(["", "80", "443"]);

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const v = Number(part);
    if (v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}

function inCidr4(ip: string, base: string, bits: number): boolean {
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

function expandIpv6(ip: string): string[] | null {
  const lower = ip.toLowerCase();
  if (lower.includes(".")) {
    const lastColon = lower.lastIndexOf(":");
    const v4 = lower.slice(lastColon + 1);
    const head = lower.slice(0, lastColon + 1);
    const n = ipv4ToInt(v4);
    if (n === null) return null;
    const hi = ((n >>> 16) & 0xffff).toString(16);
    const lo = (n & 0xffff).toString(16);
    return expandIpv6(`${head}${hi}:${lo}`);
  }
  const halves = lower.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && left.length !== 8) return null;
  const fill = 8 - left.length - right.length;
  if (fill < 0) return null;
  const groups = [...left, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...right];
  if (groups.length !== 8) return null;
  return groups.map((g) => g.padStart(4, "0"));
}

export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    return (
      inCidr4(ip, "0.0.0.0", 8) ||
      inCidr4(ip, "10.0.0.0", 8) ||
      inCidr4(ip, "100.64.0.0", 10) ||
      inCidr4(ip, "127.0.0.0", 8) ||
      inCidr4(ip, "169.254.0.0", 16) ||
      inCidr4(ip, "172.16.0.0", 12) ||
      inCidr4(ip, "192.0.0.0", 24) ||
      inCidr4(ip, "192.0.2.0", 24) ||
      inCidr4(ip, "192.168.0.0", 16) ||
      inCidr4(ip, "198.51.100.0", 24) ||
      inCidr4(ip, "203.0.113.0", 24) ||
      inCidr4(ip, "224.0.0.0", 4) ||
      inCidr4(ip, "240.0.0.0", 4)
    );
  }
  if (version === 6) {
    const groups = expandIpv6(ip);
    if (!groups) return true;
    const joined = groups.join(":");
    if (
      joined === "0000:0000:0000:0000:0000:0000:0000:0001" ||
      joined === "0000:0000:0000:0000:0000:0000:0000:0000"
    ) {
      return true;
    }
    if (groups[0] === "0000" && groups.slice(0, 5).every((g) => g === "0000") && groups[5] === "ffff") {
      const hi = parseInt(groups[6], 16);
      const lo = parseInt(groups[7], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isBlockedIp(v4);
    }
    const first = parseInt(groups[0], 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return true; // multicast
    if (groups[0] === "2001" && groups[1] === "0db8") return true; // documentation
    return false;
  }
  return true;
}

export function normalizePublicUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) throw new SsrfError("Enter a public URL.");
  if (trimmed.length > 2048) throw new SsrfError("URL is too long.");
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new SsrfError("That does not look like a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError("Only http and https URLs can be audited.");
  }
  if (url.username || url.password) {
    throw new SsrfError("URLs with credentials are not allowed.");
  }
  const port = url.port;
  if (!ALLOWED_PORTS.has(port)) {
    throw new SsrfError("Only ports 80 and 443 can be audited.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!host) throw new SsrfError("URL is missing a hostname.");
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new SsrfError("Private or local hostnames cannot be audited.");
  }
  if (isIP(host) && isBlockedIp(host)) {
    throw new SsrfError("Private, loopback, and reserved IP addresses cannot be audited.");
  }
  url.hash = "";
  return url;
}

export async function assertPublicHost(hostname: string): Promise<void> {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  if (isIP(host)) {
    if (isBlockedIp(host)) {
      throw new SsrfError("Private, loopback, and reserved IP addresses cannot be audited.");
    }
    return;
  }
  let records: { address: string; family: number }[];
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new SsrfError(`Could not resolve hostname ${host}.`);
  }
  if (records.length === 0) {
    throw new SsrfError(`Could not resolve hostname ${host}.`);
  }
  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new SsrfError("That hostname resolves to a private or reserved address and cannot be audited.");
    }
  }
}

export function domainKey(url: URL | string): string {
  const parsed = typeof url === "string" ? new URL(url) : url;
  return parsed.hostname.replace(/\.$/, "").toLowerCase().replace(/^www\./, "");
}
