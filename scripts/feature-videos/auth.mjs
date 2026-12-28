import { DEMO_EMAIL, assertSafeDemoEmail, createDemoAdminClient } from "./env.mjs";

/**
 * Generates a one-time Supabase admin magic link for DEMO_EMAIL and completes
 * SSR OTP cookie exchange inside Playwright so recordings run authenticated
 * without storing or handling passwords.
 */
export async function createAuthenticatedStorageState(browser, baseUrl) {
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
    colorScheme: "dark",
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

  // Pre-dismiss install banners & ensure Grafito theme is pinned cleanly
  await page.evaluate(() => {
    try {
      window.localStorage.setItem("bosque-theme", "grafito");
      window.localStorage.setItem("colibri-onboarding-dismissed:v1", "1");
      window.localStorage.setItem("colibri-install-banner-dismissed:v1", "1");
    } catch {
      /* ignore */
    }
  });

  const storageState = await context.storageState();
  await context.close();
  return storageState;
}
