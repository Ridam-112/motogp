/**
 * What a copy of the game can list. The repository carries no car and no circuit: every one, RISE Motordrome and the
 * LC26 and LC25 Prototypes among them, lives on librecorsa.org only, in the librecorsa-assets R2 bucket, which
 * `cloudflare/worker.js` serves from the same paths. So a build of a clone lists nothing (its pages say where the game
 * is played), `npm run dev` lists the few below, and the deploy (`.github/workflows/deploy-pages.yml`) sets
 * `NEXT_PUBLIC_HOSTED_CONTENT=1` to list everything. Set it in `.env.local` too if you have the hosted files in
 * `public/` (they are gitignored).
 */
const HOSTED_LISTED = process.env.NEXT_PUBLIC_HOSTED_CONTENT === "1";

/**
 * With `NEXT_PUBLIC_HOSTED_CONTENT=1`, `NEXT_PUBLIC_HOSTED_ALLOW` (car and circuit ids, comma-separated) lists only those
 * of the hosted ones: the App Store build (`apple/build-web.mjs`) names the hosted content cleared for the stores
 */
const HOSTED_ALLOW: ReadonlySet<string> | null = process.env.NEXT_PUBLIC_HOSTED_ALLOW
  ? new Set(process.env.NEXT_PUBLIC_HOSTED_ALLOW.split(",").map((id) => id.trim()).filter(Boolean))
  : null;

/**
 * Whether every hosted file is this build's: on librecorsa.org and in the desktop app. Not in a clone, nor in the App
 * Store build, which lists only the hosted cars and circuits it names: the hosted sounds and tyre art that go beyond a
 * listed car's own files (another modder's engine sound, the Pirelli sidewalls) follow this, not the lists.
 */
export const HOSTED_CONTENT = HOSTED_LISTED && HOSTED_ALLOW === null;

/** The site that serves the hosted cars and circuits */
export const HOSTED_ORIGIN = "";

const hostedListed = (id: string): boolean => HOSTED_LISTED && (HOSTED_ALLOW === null || HOSTED_ALLOW.has(id));

/** The cars in the repository: MotoGP factory bikes (no sealed F1/GT3 car assets) */
export const REPO_CAR_IDS: ReadonlySet<string> = new Set(["motogp-s1000rr", "motogp-zx10r", "motogp-mt09"]);

/** The circuits in the repository: real unsealed track_data circuits (rendered procedurally without sealed GLBs) */
export const REPO_TRACK_IDS: ReadonlySet<string> = new Set([
  "rwanda_official_short",
  "rwanda_official",
  "chang",
  "sachsenring",
  "spielberg",
  "valencia",
  "road_america_moto",
  "qiddiya",
  "istanbul_park",
  "oschersleben",
  "grobnik",
  "okayama",
  "monaco",
  "watkins_glen",
  "vir",
  "le_mans_82",
  "willow_springs",
]);

/**
 * Only MotoGP bikes and our local unsealed tracks are listed in dev/export builds (no sealed F1 cars).
 */
const DEV_LISTED_IDS: ReadonlySet<string> = new Set([]);

/** Whether this copy lists a car */
export const carListed = (id: string): boolean => REPO_CAR_IDS.has(id) || DEV_LISTED_IDS.has(id) || hostedListed(id);

/** Whether this copy lists a circuit */
export const trackListed = (id: string): boolean => REPO_TRACK_IDS.has(id) || DEV_LISTED_IDS.has(id) || hostedListed(id);
