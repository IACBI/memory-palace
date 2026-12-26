import { defineConfig, devices } from "@playwright/test";

/**
 * Two builds, in desktop Chromium:
 *
 * - `server` runs against `next start`, the default server-capable build.
 * - `export` runs against the `GITHUB_PAGES=true` static export served from
 *   `out/` under its `/memory-palace` base path — the artifact that actually
 *   ships. Export-only breakage (base-path-relative URLs, anything that needs
 *   a server) is invisible to the `server` project.
 *
 * `npm run test:e2e` builds the export first and the server build second, so
 * both `out/` and `.next` are present and valid when the servers start.
 *
 * And four browsers, all on the export, since that is what readers get:
 * `firefox`, `webkit` (Safari's engine), and two emulated phones, `iphone` on
 * WebKit and `pixel` on Chromium. `npm run test:browsers` runs those. Emulation
 * is an engine with a phone's window, touch and user agent, not a phone: there
 * is no on-screen keyboard, no collapsing address bar and no screen reader.
 */

/**
 * Ports, overridable for local runs.
 *
 * `reuseExistingServer` is on outside CI, so whatever already answers on these
 * ports is what the suite tests. When another project's dev server holds 3000,
 * every `server` test fails against a stranger's HTML and reads as ~85 product
 * bugs. Overriding the port sidesteps that without stopping someone else's
 * work: `PW_SERVER_PORT=3100 npx playwright test`. CI passes neither and keeps
 * the defaults.
 */
const SERVER_PORT = process.env.PW_SERVER_PORT ?? "3000";
const EXPORT_PORT = process.env.PW_EXPORT_PORT ?? "4173";
/**
 * Leaves out `server` and the `next start` it needs, so that the browsers can
 * be run from an export alone. Set by `npm run test:browsers`.
 */
const EXPORT_ONLY = process.env.PW_EXPORT_ONLY === "1";
const EXPORT_URL = `http://localhost:${EXPORT_PORT}/memory-palace/`;

/**
 * What the site sends rather than how it is drawn: the same bytes whatever the
 * window, and each phone's engine is asked about them by a desktop project.
 */
const NOT_ABOUT_PHONES = ["**/assets.spec.ts", "**/security.spec.ts"];

/**
 * How long an assertion waits in the engines drawn in software here. Entering a
 * room is a navigation, a hydration and a render, and with other workers beside
 * it that outlasts the default five seconds. It changes no assertion, only how
 * soon a slow machine is reported as a broken page.
 */
const PATIENT = { timeout: 15_000 };

/**
 * Not the 2 and 3 of real hardware. WebKit is drawn in software here, where a
 * retina frame took over half a second and clicks timed out waiting for two.
 */
const WEBKIT_SCALE = { deviceScaleFactor: 1 };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",

  /**
   * Above Playwright's 30s default.
   *
   * Every test gets a fresh context, and a fresh context installs the service
   * worker, which precaches the shell — the app's whole JavaScript payload.
   * With several workers doing that at once against a single-threaded static
   * server, a page load that takes a moment locally is not a product problem
   * and should not be reported as one.
   */
  timeout: 60_000,

  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    // Both base URLs end in a slash so specs can navigate with relative paths
    // (`./palace/`) and resolve correctly under the export's base path.
    ...(EXPORT_ONLY
      ? []
      : [
          {
            name: "server",
            use: {
              ...devices["Desktop Chrome"],
              baseURL: `http://localhost:${SERVER_PORT}/`,
            },
          },
        ]),
    {
      name: "export",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: EXPORT_URL,
      },
    },
    {
      name: "firefox",
      expect: PATIENT,
      use: { ...devices["Desktop Firefox"], baseURL: EXPORT_URL },
    },
    {
      name: "webkit",
      expect: PATIENT,
      use: {
        ...devices["Desktop Safari"],
        ...WEBKIT_SCALE,
        baseURL: EXPORT_URL,
      },
    },
    {
      name: "iphone",
      expect: PATIENT,
      testIgnore: NOT_ABOUT_PHONES,
      use: { ...devices["iPhone 15"], ...WEBKIT_SCALE, baseURL: EXPORT_URL },
    },
    {
      name: "pixel",
      testIgnore: NOT_ABOUT_PHONES,
      use: { ...devices["Pixel 7"], baseURL: EXPORT_URL },
    },
  ],

  webServer: [
    ...(EXPORT_ONLY
      ? []
      : [
          {
            command: `npm run start -- --port ${SERVER_PORT}`,
            url: `http://localhost:${SERVER_PORT}`,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ]),
    {
      command: `npm run serve:export -- --port ${EXPORT_PORT}`,
      url: EXPORT_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
