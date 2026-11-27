// IP ranges for the allow list: parse what an admin types, and test an address
// against the list. Pure functions, covered by test/ip.test.mjs.
import { isIP } from "node:net";

/**
 * Normalise "91.183.202.96" or "2a02:1810::/48" into a CIDR string.
 * Returns null when the input is not a single address or range we accept.
 */
export function parseCidr(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return null;
  const [addr, prefixRaw, ...rest] = raw.split("/");
  if (rest.length) return null;
  const version = isIP(addr);
  if (!version) return null;
  const max = version === 4 ? 32 : 128;
  let prefix = max;
  if (prefixRaw !== undefined) {
    if (!/^\d{1,3}$/.test(prefixRaw)) return null;
    prefix = Number(prefixRaw);
  }
  // Wide ranges defeat the point of an allow list. A /16 is a whole provider.
  const min = version === 4 ? 24 : 48;
  if (prefix < min || prefix > max) return null;
  return `${version === 4 ? addr : addr.toLowerCase()}/${prefix}`;
}

function toBigInt(addr) {
  if (isIP(addr) === 4) {
    return addr.split(".").reduce((n, part) => (n << 8n) + BigInt(Number(part)), 0n);
  }
  // Expand "::" and fold an embedded IPv4 tail.
  let a = addr.toLowerCase();
  const v4 = a.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = toBigInt(v4[1]);
    a = a.replace(v4[1], `${(n >> 16n).toString(16)}:${(n & 0xffffn).toString(16)}`);
  }
  const [head, tail] = a.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const fill = a.includes("::") ? Array(8 - h.length - t.length).fill("0") : [];
  return [...h, ...fill, ...t].reduce((n, part) => (n << 16n) + BigInt(parseInt(part || "0", 16)), 0n);
}

/** Is `ip` inside `cidr`? Different address families never match. */
export function inCidr(ip, cidr) {
  const [net, prefixRaw] = cidr.split("/");
  const version = isIP(ip);
  if (!version || version !== isIP(net)) return false;
  const bits = version === 4 ? 32n : 128n;
  const prefix = BigInt(prefixRaw ?? bits);
  const mask = prefix === 0n ? 0n : ((1n << prefix) - 1n) << (bits - prefix);
  return (toBigInt(ip) & mask) === (toBigInt(net) & mask);
}

/**
 * Every address in an X-Forwarded-For header, in order. The load balancer
 * appends the real client, so a caller can add entries but never remove theirs.
 */
export function forwardedIps(header) {
  return String(header ?? "")
    .split(",")
    .map((s) => s.trim().replace(/^::ffff:/, ""))
    .filter((s) => isIP(s));
}

/**
 * Would the caller still get in with this list? Used to refuse a save that
 * locks the admin who makes it out. Matching any forwarded address is enough:
 * a spoofed entry can only fool this check for the person sending it.
 */
export function keepsCallerIn(cidrs, xff) {
  const ips = forwardedIps(xff);
  return ips.some((ip) => cidrs.some((c) => inCidr(ip, c)));
}
