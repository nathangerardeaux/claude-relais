// Updates on macOS. The Mac app is not signed with an Apple Developer ID (ad-hoc signature only), and
// macOS refuses to install an update into an app that is not properly signed: no automatic update on
// Mac. The app only checks the latest GitHub release of the repo and, when a newer version ships a
// .dmg, offers to open the release page in the browser (the user downloads and replaces the app).
// Pure functions, no Electron: tested by tableau/tester.mjs.

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** true when `candidate` (e.g. "v1.0.9") is strictly newer than `actuelle` ("1.0.8"). Pre-releases are refused. */
export function plusRecente(candidate, actuelle) {
  const a = VERSION.exec(String(candidate || '').trim());
  const b = VERSION.exec(String(actuelle || '').trim());
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) {
    if (Number(a[i]) !== Number(b[i])) return Number(a[i]) > Number(b[i]);
  }
  return false;
}

/**
 * Reads the answer of GET https://api.github.com/repos/<owner>/<repo>/releases/latest.
 * @returns {{ version: string, notes: string, page: string } | null} null when the release is a draft or a
 *   pre-release, has no .dmg, or its page is not on github.com/<owner>/<repo>/releases/ (the only URL
 *   the app will ever open).
 */
export function lireReleaseMac(release, owner, repo) {
  if (!release || typeof release !== 'object' || release.draft || release.prerelease) return null;
  const version = VERSION.exec(String(release.tag_name || '').trim());
  if (!version) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  if (!assets.some((a) => typeof a?.name === 'string' && /\.dmg$/i.test(a.name))) return null;
  const page = String(release.html_url || '');
  if (!pageAutorisee(page, owner, repo)) return null;
  return { version: `${version[1]}.${version[2]}.${version[3]}`, notes: typeof release.body === 'string' ? release.body : '', page };
}

/** Only https://github.com/<owner>/<repo>/releases/... may be opened in the browser. */
export function pageAutorisee(url, owner, repo) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password && !u.port
      && u.pathname.toLowerCase().startsWith(`/${owner}/${repo}/releases/`.toLowerCase());
  } catch { return false; }
}
