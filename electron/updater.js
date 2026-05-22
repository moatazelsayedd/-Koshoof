'use strict';

const { app, dialog } = require('electron');
const https = require('https');

// GitHub raw URL for version.json in the EXE repo
// PLACEHOLDER — replace with actual repo URL after GitHub setup
const VERSION_CHECK_URL =
  'https://raw.githubusercontent.com/YOUR_USERNAME/YOUR_EXE_REPO/main/version.json';

const LOCAL_VERSION = app.getVersion(); // reads from package.json

function fetchRemoteVersion() {
  return new Promise((resolve, reject) => {
    https.get(VERSION_CHECK_URL, (res) => {
      // Handle redirects (GitHub raw sometimes redirects)
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
        https.get(res.headers.location, (res2) => {
          let data = '';
          res2.on('data', chunk => data += chunk);
          res2.on('end', () => {
            try { resolve(JSON.parse(data)); }
            catch (e) { reject(e); }
          });
        }).on('error', reject);
        return;
      }

      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function isNewerVersion(remote, local) {
  const r = remote.split('.').map(Number);
  const l = local.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (r[i] > l[i]) return true;
    if (r[i] < l[i]) return false;
  }
  return false;
}

async function checkForMandatoryUpdate(mainWindow) {
  try {
    const remote = await fetchRemoteVersion();

    if (!isNewerVersion(remote.version, LOCAL_VERSION)) {
      return false; // No update needed
    }

    // Block the UI and show mandatory update dialog
    if (mainWindow) mainWindow.hide();

    const choice = await dialog.showMessageBox({
      type: 'warning',
      title: 'إلزامي — تحديث مطلوب / Mandatory Update Required',
      message: `Version ${remote.version} is available.\n` +
               `Current version: ${LOCAL_VERSION}\n\n` +
               `This update is mandatory. The application cannot start without it.\n\n` +
               `Update type: ${remote.type}\n` +
               `Release notes: ${remote.release_notes}`,
      buttons: ['Download & Install Now'],
      defaultId: 0,
      cancelId: 0,
    });

    // Open download URL in browser and quit
    const { shell } = require('electron');
    if (remote.download_url) {
      await shell.openExternal(remote.download_url);
    }
    app.quit();
    return true;

  } catch (err) {
    // If update check fails (no internet for GitHub),
    // allow app to continue — licensing server will catch invalid licenses
    console.warn('[Updater] Could not check for updates:', err.message);
    return false;
  }
}

module.exports = { checkForMandatoryUpdate };
