import { DEMO_EMAIL, assertSafeDemoEmail, createDemoAdminClient } from "./env.mjs";

/**
 * Generates a one-time Supabase admin magic link for DEMO_EMAIL and completes
 * SSR OTP cookie exchange inside Playwright so recordings run authenticated
 * without storing or handling passwords, strictly locked to Papel (light) theme.
 */
export async function createAuthenticatedStorageState(
  browser,
  baseUrl,
  demoUserId = null
) {
  assertSafeDemoEmail(DEMO_EMAIL);
  const admin = createDemoAdminClient();

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: DEMO_EMAIL,
  });

  const hashedToken = data?.properties?.hashed_token;
  if (error || !hashedToken) {
    throw new Error(
      `Failed generating demo magic link: ${error?.message ?? "missing hashed_token"}`
    );
  }

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "es-GT",
    colorScheme: "light",
  });

  const page = await context.newPage();
  const confirmUrl = `${baseUrl}/auth/confirm?token_hash=${encodeURIComponent(
    hashedToken
  )}&type=magiclink`;

  await page.goto(confirmUrl, { waitUntil: "networkidle", timeout: 45_000 });
  await page.goto(`${baseUrl}/finanzas`, {
    waitUntil: "networkidle",
    timeout: 45_000,
  });

  // Pre-dismiss banners, contextual hints, and tour v2, and pin Papel ("blanco") light mode
  await page.evaluate((uid) => {
    try {
      window.localStorage.setItem("colibri-finanzas-theme-v2", "blanco");
      window.localStorage.removeItem("bosque-theme");
      window.localStorage.setItem("colibri-onboarding-dismissed:v1", "1");
      window.localStorage.setItem("colibri-install-banner-dismissed:v1", "1");
      window.localStorage.setItem("colibri-calendar-visited:v1", "1");
      window.localStorage.setItem(
        "colibri-finanzas-install-snooze-until",
        String(Date.now() + 30 * 86_400_000)
      );
      if (uid) {
        window.localStorage.setItem(
          `colibri-welcome-tour:v2:${uid}`,
          JSON.stringify({
            completedAt: new Date().toISOString(),
            goal: "spending",
            version: 2,
          })
        );
        for (const hintId of [
          "chat-whatsapp-gestures",
          "payables-voice-tip",
          "accounts-ocr-shortcut",
        ]) {
          window.localStorage.setItem(`colibri-hint-seen:v1:${uid}:${hintId}`, "1");
        }
      }
    } catch {
      /* ignore */
    }
  }, demoUserId);

  // Reload to verify Papel ("blanco") boots cleanly before exporting storageState
  await page.goto(`${baseUrl}/finanzas`, {
    waitUntil: "networkidle",
    timeout: 45_000,
  });
  const activeTheme = await page.evaluate(() =>
    document.documentElement.getAttribute("data-theme")
  );
  if (activeTheme !== "blanco") {
    throw new Error(
      `Expected Papel ("blanco") theme after auth, got "${activeTheme ?? "null"}"`
    );
  }

  const storageState = await context.storageState();
  await context.close();
  return storageState;
}
