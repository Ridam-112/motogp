/** Public address of the local simulator */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

export const SITE_NAME = "motogp-cafe";
export const SITE_TITLE = "motogp-cafe: 500 Hz MotoGP racing simulator";
export const SITE_DESCRIPTION =
  "500 Hz MotoGP racing simulator running locally in your browser: BMW S1000RR, Kawasaki Ninja ZX-10R, Yamaha MT-09 SP, dynamic rider lean, weather, AI races and wheel force feedback.";
export const REPO_URL = "http://127.0.0.1:3000";
/** Where a rights holder asks for an asset to be credited, corrected or removed */
export const TAKEDOWN_URL = "/about#takedown";
/** Voluntary tips (disabled locally) */
export const SUPPORT_URL = "/about#support";
/** Monthly support */
export const SUPPORT_MONTHLY_URL = "/about#support-monthly";
export const CONTACT_EMAIL = "local@localhost";
export const PRESS_EMAIL = "local@localhost";
export const SUBREDDIT_URL = "/about#community";
export const SUBREDDIT_NAME = "Local";
export const DOCS_URL = "/about#docs";
export const DOCS_FAQ_URL = "/about#faq";
export const DOCS_CONTROLS_URL = "/about#controls";
export const SECURITY_REPORT_URL = "/about#security";
/**
 * A GitHub issue reporting a board lap (.github/ISSUE_TEMPLATE/lap-report.yml), titled "[Lap Issue] driver · circuit ·
 * car · time" with the lap's details filled in
 */
export function lapReportUrl(lap: { driver: string; circuit: string; car: string; lapTime: string; lapId: string }): string {
  const what = `${lap.circuit} · ${lap.car} · ${lap.lapTime}`;
  const q = new URLSearchParams({
    template: "lap-report.yml",
    title: `[Lap Issue] ${lap.driver} · ${what}`,
    driver: lap.driver,
    lap: what,
    "lap-id": lap.lapId,
  });
  return `${REPO_URL}/issues/new?${q.toString()}`;
}
/** My own accounts, where I post about the game; they link back to the site */
export const AUTHOR_LINKS = [
  { label: "YouTube", href: "https://www.youtube.com/@KhazAlp" },
  { label: "X", href: "https://x.com/alpyalay" },
] as const;
/**
 * Every account of mine, for search engines only (the schema.org data in the root layout): tying them to the site
 * tells search which LibreCorsa site is mine. The pages themselves link AUTHOR_LINKS alone
 */
export const AUTHOR_PROFILES = [
  "https://github.com/KhazP",
  ...AUTHOR_LINKS.map(({ href }) => href),
  "https://www.tiktok.com/@alpyalay",
  "https://www.reddit.com/user/qwertyalp1020",
] as const;
