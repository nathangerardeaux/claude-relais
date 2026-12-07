// electron-builder afterPack hook: electronDist (package.json) reuses the Electron already downloaded by
// npm (no 2nd download into %LOCALAPPDATA%\electron on C:), but its demo app comes along: removed here,
// before the installer is made. Mac app (outils/config-mac.cjs): the same file inside Relais.app, if any.
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function apresEmpaquetage(contexte) {
  const ressources = contexte.electronPlatformName === 'darwin'
    ? path.join(contexte.appOutDir, `${contexte.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(contexte.appOutDir, 'resources');
  fs.rmSync(path.join(ressources, 'default_app.asar'), { force: true });
};
