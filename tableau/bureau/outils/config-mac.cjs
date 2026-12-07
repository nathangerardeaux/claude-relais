// electron-builder configuration of the Mac app: package.json > build (same files, same embedded
// catalogue) minus the Windows-only parts, plus a universal .dmg (Intel + Apple Silicon).
// Used by `npm run construire:mac`, on macOS only (GitHub Actions: .github/workflows/mac.yml).
//   - electronDist removed: it points to the Electron of the build machine (one architecture); a
//     universal app needs both, downloaded by electron-builder.
//   - No Apple Developer ID: ad-hoc signature (identity "-"), required for Apple Silicon to start the app.
//     macOS shows a warning on first launch (see README), and the app cannot update itself: it offers
//     the release page instead (maj-mac.mjs). relaisMaj tells it which repo to check.
const pkg = require('../package.json');

const { electronDist, win, nsis, publish, ...commun } = pkg.build;
const cible = publish?.[0] || {};

module.exports = {
  ...commun,
  electronLanguages: ['fr', 'en'], // .lproj folders of the Mac app
  extraMetadata: { ...commun.extraMetadata, relaisMaj: { owner: cible.owner, repo: cible.repo } },
  mac: {
    target: [{ target: 'dmg', arch: ['universal'] }],
    icon: 'icone/relais-mac.png',
    category: 'public.app-category.developer-tools',
    identity: '-',
    hardenedRuntime: false,
    gatekeeperAssess: false,
    minimumSystemVersion: '12.0',
  },
  dmg: {
    artifactName: 'Relais-${version}-mac.${ext}',
    title: 'Relais ${version}',
  },
};
