/**
 * Launch options for the worker's Chromium.
 *
 * `channel: "chromium"` runs the full Chromium build instead of the default
 * `chromium-headless-shell`, which differs from a real browser in many
 * signals. Headful (`headless: false`, under Xvfb in Docker) also drops the
 * "HeadlessChrome" user agent. No custom flags, user-agent spoofing or stealth
 * plugins: see docs/arca-automation-research.md.
 */
export function browserLaunchOptions(options: { headless: boolean }): {
  channel: "chromium";
  headless: boolean;
} {
  return { channel: "chromium", headless: options.headless };
}
