import dns from "node:dns/promises";
import net from "node:net";

const MAX_ENDPOINT_LENGTH = 2048;

const EXACT_ALLOWED_PUSH_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "api.push.apple.com",
]);

const SUFFIX_ALLOWED_PUSH_HOSTS = [
  ".push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
  ".push.samsungosp.com",
] as const;

const BASE64URL_RE = /^[A-Za-z0-9\-_]+=*$/;

function isAllowedPushHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  if (net.isIP(host) !== 0) return false;
  if (EXACT_ALLOWED_PUSH_HOSTS.has(host)) return true;
  return SUFFIX_ALLOWED_PUSH_HOSTS.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length
  );
}

/**
 * Pure URL syntax and allowlist validator for Web Push endpoints (safe to call
 * synchronously before outbound delivery as defense in depth).
 */
export function isAllowedPushEndpointUrl(rawEndpoint: string): boolean {
  const endpoint = rawEndpoint.trim();
  if (!endpoint || endpoint.length > MAX_ENDPOINT_LENGTH) return false;

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;
  if (!parsed.pathname || parsed.pathname === "/") return false;

  return isAllowedPushHostname(parsed.hostname);
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, RFC1918 private,
 * link-local (including cloud metadata 169.254.169.254), CGNAT, or reserved ranges.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const octets = parseIpv4Octets(ip);
    if (!octets) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0) return true; // 192.0.0.0/24 & 192.0.2.0/24
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // IPv6
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("::ffff:")) {
    const mappedV4 = ip.slice("::ffff:".length);
    if (net.isIP(mappedV4) === 4) {
      return isPrivateOrReservedIp(mappedV4);
    }
    return true;
  }
  const firstHextet = parseInt(ip.split(":")[0] || "0", 16);
  if (Number.isNaN(firstHextet)) return true;
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

export interface PushSubscriptionValidationResult {
  ok: boolean;
  error?: string;
}

/**
 * Full server-side validator for Web Push subscriptions:
 * 1) Strict HTTPS + known Web Push vendor hostname allowlist
 * 2) DNS resolution check blocking private/loopback/metadata IPs
 * 3) VAPID encryption key format and length checks (p256dh, auth)
 */
export async function validatePushSubscriptionInput(
  input: { endpoint: string; p256dh: string; auth: string },
  lookupFn: DnsLookupFn = (hostname) => dns.lookup(hostname, { all: true })
): Promise<PushSubscriptionValidationResult> {
  const endpoint = input.endpoint.trim();
  const p256dh = input.p256dh.trim();
  const auth = input.auth.trim();

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, error: "Suscripción push incompleta." };
  }

  if (!isAllowedPushEndpointUrl(endpoint)) {
    return {
      ok: false,
      error: "El endpoint de notificación push no corresponde a un proveedor permitido.",
    };
  }

  if (
    p256dh.length < 40 ||
    p256dh.length > 200 ||
    !BASE64URL_RE.test(p256dh) ||
    auth.length < 16 ||
    auth.length > 64 ||
    !BASE64URL_RE.test(auth)
  ) {
    return { ok: false, error: "Llaves de cifrado push inválidas." };
  }

  try {
    const hostname = new URL(endpoint).hostname;
    const records = await lookupFn(hostname);
    if (!records || records.length === 0) {
      return { ok: false, error: "No se pudo verificar el servidor de notificaciones push." };
    }
    if (records.some((r) => isPrivateOrReservedIp(r.address))) {
      return {
        ok: false,
        error: "El endpoint de notificación push apunta a una red no permitida.",
      };
    }
  } catch {
    return { ok: false, error: "No se pudo verificar el servidor de notificaciones push." };
  }

  return { ok: true };
}
