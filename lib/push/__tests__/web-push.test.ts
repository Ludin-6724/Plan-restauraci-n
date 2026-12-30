import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendNotificationMock, setVapidDetailsMock, selectEqMock, deleteInMock } =
  vi.hoisted(() => ({
    sendNotificationMock: vi.fn(),
    setVapidDetailsMock: vi.fn(),
    selectEqMock: vi.fn(),
    deleteInMock: vi.fn(),
  }));

vi.mock("web-push", () => ({
  sendNotification: sendNotificationMock,
  setVapidDetails: setVapidDetailsMock,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: selectEqMock,
      }),
      delete: () => ({
        in: deleteInMock,
      }),
    }),
  }),
}));

import {
  normalizeVapidSubject,
  partitionSubscriptionsByHost,
  sendPushToUser,
} from "../web-push";

describe("web-push delivery", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "test-public-key";
    process.env.VAPID_PRIVATE_KEY = "test-private-key";
    process.env.VAPID_SUBJECT = "mailto:test@bosque.app";
    process.env.NEXT_PUBLIC_APP_URL = "https://plan-restauraci-n.vercel.app";
    deleteInMock.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("partitions Bosque/legacy subscriptions ahead of Colibrí-origin subscriptions", () => {
    const { primary, colibriFallback } = partitionSubscriptionsByHost([
      { id: "1", app_host: "plan-restauraci-n.vercel.app" },
      { id: "2", app_host: "colibri-bosque.vercel.app" },
      { id: "3", app_host: "" },
    ]);

    expect(primary.map((s) => s.id)).toEqual(["1", "3"]);
    expect(colibriFallback.map((s) => s.id)).toEqual(["2"]);
  });

  it("sends with urgency 'high', canonicalUrl, and skips Colibrí fallback when Bosque succeeds", async () => {
    selectEqMock.mockResolvedValue({
      data: [
        {
          id: "sub-bosque",
          endpoint: "https://fcm.googleapis.com/fcm/send/bosque-token",
          p256dh: "p256dh-1",
          auth: "auth-1",
          app_host: "plan-restauraci-n.vercel.app",
        },
        {
          id: "sub-colibri",
          endpoint: "https://fcm.googleapis.com/fcm/send/colibri-token",
          p256dh: "p256dh-2",
          auth: "auth-2",
          app_host: "colibri-bosque.vercel.app",
        },
      ],
      error: null,
    });
    sendNotificationMock.mockResolvedValue({ statusCode: 201 });

    const res = await sendPushToUser("user-1", {
      title: "📅 Llamar a Henry",
      body: "Personal · Ahora (20:14)",
      url: "/calendario?date=2026-12-20&event=evt-1",
      tag: "cal-evt-1",
      actionLabel: "Abrir calendario",
    });

    expect(res).toEqual({
      sent: 1,
      failed: 0,
      removedStale: 0,
      usedColibriFallback: false,
    });
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);

    const [subArg, bodyArg, optsArg] = sendNotificationMock.mock.calls[0]!;
    expect(subArg.endpoint).toBe("https://fcm.googleapis.com/fcm/send/bosque-token");
    expect(optsArg).toEqual({ TTL: 43200, urgency: "high" });
    expect(JSON.parse(bodyArg)).toEqual({
      title: "📅 Llamar a Henry",
      body: "Personal · Ahora (20:14)",
      url: "/calendario?date=2026-12-20&event=evt-1",
      canonicalUrl: "https://plan-restauraci-n.vercel.app/calendario?date=2026-12-20&event=evt-1",
      tag: "cal-evt-1",
      actionLabel: "Abrir calendario",
    });
  });

  it("falls back to Colibrí subscription and deletes expired 410 Bosque subscriptions", async () => {
    selectEqMock.mockResolvedValue({
      data: [
        {
          id: "sub-bosque-expired",
          endpoint: "https://fcm.googleapis.com/fcm/send/expired-token",
          p256dh: "p256dh-1",
          auth: "auth-1",
          app_host: "plan-restauraci-n.vercel.app",
        },
        {
          id: "sub-colibri-live",
          endpoint: "https://fcm.googleapis.com/fcm/send/colibri-token",
          p256dh: "p256dh-2",
          auth: "auth-2",
          app_host: "colibri-bosque.vercel.app",
        },
      ],
      error: null,
    });

    sendNotificationMock
      .mockRejectedValueOnce({ statusCode: 410, message: "Gone" })
      .mockResolvedValueOnce({ statusCode: 201 });

    const res = await sendPushToUser("user-1", {
      title: "📅 Llamar a Henry",
      body: "Personal · Ahora (20:14)",
      url: "/calendario?date=2026-12-20&event=evt-1",
    });

    expect(res).toEqual({
      sent: 1,
      failed: 1,
      removedStale: 1,
      usedColibriFallback: true,
    });
    expect(deleteInMock).toHaveBeenCalledWith("id", ["sub-bosque-expired"]);
  });

  it("normalizes bare email VAPID_SUBJECT to RFC 8292 mailto: for Apple Web Push", () => {
    expect(normalizeVapidSubject("soporte@colibri.app", null)).toBe(
      "mailto:soporte@colibri.app"
    );
    expect(normalizeVapidSubject("mailto:push@colibri.app", null)).toBe(
      "mailto:push@colibri.app"
    );
    expect(normalizeVapidSubject("https://finanzas-colibri.vercel.app", null)).toBe(
      "https://finanzas-colibri.vercel.app"
    );
    expect(normalizeVapidSubject("", "alerts@bosque.app")).toBe(
      "mailto:alerts@bosque.app"
    );
    expect(normalizeVapidSubject("invalid-subject", "")).toBe(
      "mailto:soporte@bosque.app"
    );
  });

  it("delivers to Apple web.push.apple.com with finance canonicalUrl and logs Apple 403 error bodies", async () => {
    process.env.VAPID_SUBJECT = "ops@colibri.app";
    process.env.NEXT_PUBLIC_FINANCE_URL = "https://finanzas-colibri.vercel.app";

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    selectEqMock.mockResolvedValue({
      data: [
        {
          id: "sub-iphone-finanzas",
          endpoint: "https://web.push.apple.com/QE1234567890abcdef",
          p256dh: "p256dh-apple",
          auth: "auth-apple",
          app_host: "finanzas-colibri.vercel.app",
        },
        {
          id: "sub-iphone-revoked",
          endpoint: "https://web.push.apple.com/QErevokedtoken",
          p256dh: "p256dh-old",
          auth: "auth-old",
          app_host: "finanzas-colibri.vercel.app",
        },
      ],
      error: null,
    });

    sendNotificationMock
      .mockResolvedValueOnce({ statusCode: 201 })
      .mockRejectedValueOnce({
        statusCode: 403,
        body: "BadJwtToken",
        message: "Received unexpected response code",
      });

    const res = await sendPushToUser("user-ios", {
      title: "Colibrí Finanzas",
      body: "Tu tarjeta corta mañana",
      url: "/finanzas?tab=tarjetas",
      tag: "fin-card-1",
    });

    expect(setVapidDetailsMock).toHaveBeenCalledWith(
      "mailto:ops@colibri.app",
      "test-public-key",
      "test-private-key"
    );
    expect(res).toEqual({
      sent: 1,
      failed: 1,
      removedStale: 1,
      usedColibriFallback: false,
    });

    const [, bodyArg] = sendNotificationMock.mock.calls[0]!;
    expect(JSON.parse(bodyArg).canonicalUrl).toBe(
      "https://finanzas-colibri.vercel.app/finanzas?tab=tarjetas"
    );
    expect(deleteInMock).toHaveBeenCalledWith("id", ["sub-iphone-revoked"]);
    expect(warnSpy).toHaveBeenCalledWith(
      "[web-push] delivery error:",
      expect.stringContaining("web.push.apple.com")
    );
    expect(warnSpy).toHaveBeenCalledWith(
      "[web-push] delivery error:",
      expect.stringContaining("BadJwtToken")
    );

    warnSpy.mockRestore();
  });
});
