import { describe, expect, it } from "vitest";
import {
  isAllowedPushEndpointUrl,
  isPrivateOrReservedIp,
  validatePushSubscriptionInput,
} from "../validate-endpoint";

const VALID_P256DH = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const VALID_AUTH = "tBHItJI5svbpez7KI4CCXg";

describe("Web Push endpoint SSRF validation (C-3)", () => {
  it("allows standard HTTPS Web Push vendor endpoints", () => {
    expect(
      isAllowedPushEndpointUrl("https://fcm.googleapis.com/fcm/send/abc123")
    ).toBe(true);
    expect(
      isAllowedPushEndpointUrl("https://updates.push.services.mozilla.com/wpush/v2/token")
    ).toBe(true);
    expect(
      isAllowedPushEndpointUrl("https://web.push.apple.com/QSomeTokenHere")
    ).toBe(true);
    expect(
      isAllowedPushEndpointUrl("https://wns2-bl2p.notify.windows.com/w/?token=xyz")
    ).toBe(true);
  });

  it("blocks HTTP, private IPs, metadata endpoints, credentials, custom ports, and suffix tricks", () => {
    expect(isAllowedPushEndpointUrl("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://127.0.0.1/admin")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://localhost:3000/api/internal")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://fcm.googleapis.com.evil.com/send/abc")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://storage.googleapis.com/bucket/key")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://user:pass@fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://fcm.googleapis.com:8443/fcm/send/abc")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://fcm.googleapis.com/")).toBe(false);
  });

  it("identifies IPv4 and IPv6 private/loopback/metadata ranges accurately", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("142.250.190.78")).toBe(false);
    expect(isPrivateOrReservedIp("2607:f8b0:4005:80b::200e")).toBe(false);
  });

  it("blocks DNS rebinding to private IPs and accepts valid public resolution", async () => {
    const blocked = await validatePushSubscriptionInput(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/test-token",
        p256dh: VALID_P256DH,
        auth: VALID_AUTH,
      },
      async () => [{ address: "169.254.169.254" }]
    );
    expect(blocked.ok).toBe(false);

    const allowed = await validatePushSubscriptionInput(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/test-token",
        p256dh: VALID_P256DH,
        auth: VALID_AUTH,
      },
      async () => [{ address: "142.250.190.78" }]
    );
    expect(allowed.ok).toBe(true);
  });
});
