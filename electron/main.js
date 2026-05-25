'use strict';

const { app, BrowserWindow, ipcMain, dialog, session, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const fs = require('fs');
const { randomUUID } = require('crypto');
const os = require('os');

// ── Mandatory Auto-Updater ────────────────────────────────────
const { checkForMandatoryUpdate } = require('./updater');

// ── electron-store ────────────────────────────────────────────
function getOrCreateStoreKey() {
  const keyPath = path.join(app.getPath('userData'), '.store_key');
  try {
    if (fs.existsSync(keyPath)) return fs.readFileSync(keyPath, 'utf-8').trim();
  } catch (_) { /* ignore */ }
  const key = require('crypto').randomBytes(32).toString('hex');
  try { fs.writeFileSync(keyPath, key, 'utf-8'); } catch (_) { /* best effort */ }
  return key;
}

function createSafeStore() {
  const Store = require('electron-store');
  const userData = app.getPath('userData');
  const storeName = 'koshoof-license';
  const configFile = path.join(userData, `${storeName}.json`);
  const keyPath = path.join(userData, '.store_key');

  function tryInitStore() {
    const key = getOrCreateStoreKey();
    const store = new Store({
      name: storeName,
      encryptionKey: key,
    });
    store.get('test-init');
    return store;
  }

  try {
    return tryInitStore();
  } catch (e) {
    try {
      if (fs.existsSync(configFile)) {
        fs.unlinkSync(configFile);
      }
      if (fs.existsSync(keyPath)) {
        fs.unlinkSync(keyPath);
      }
    } catch (_) { /* best effort */ }
    return tryInitStore();
  }
}

const store = createSafeStore();

process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';

// Enable Windows native geolocation (bypasses the need for Google API keys)
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('enable-features', 'WinrtGeolocationImplementation');
}

// ─────────────────────────────────────────────────────────────
// LOGGER  — buffers entries until userData path is known,
//           then writes every entry to launch.log immediately.
// ─────────────────────────────────────────────────────────────
let _logPath = null;   // set once app is ready
let _logBuffer = [];     // holds early entries

function ts() { return new Date().toISOString(); }

function log(msg) {
  const line = `[${ts()}] ${msg}`;
  console.log(line);
  if (_logPath) {
    try { fs.appendFileSync(_logPath, line + '\n'); } catch (_) { }
  } else {
    _logBuffer.push(line);
  }
}

function initLogger() {
  _logPath = path.join(app.getPath('userData'), 'launch.log');
  // Rotate: keep last run only
  try { fs.writeFileSync(_logPath, ''); } catch (_) { }
  // Flush buffered early entries
  for (const line of _logBuffer) {
    try { fs.appendFileSync(_logPath, line + '\n'); } catch (_) { }
  }
  _logBuffer = [];
  log(`=== كُشُوف || Koshoof Launch === pid=${process.pid} electron=${process.versions.electron}`);
  log(`userData   : ${app.getPath('userData')}`);
  log(`isPackaged : ${app.isPackaged}`);
  log(`resourcesPath: ${process.resourcesPath || 'n/a'}`);
  log(`__dirname  : ${__dirname}`);
  log(`argv       : ${process.argv.join(' ')}`);
}

// Log immediately (before app.whenReady) so we catch very early crashes
log('process start — waiting for app.whenReady');

// ── Constants ─────────────────────────────────────────────────
const IS_DEV = process.argv.includes('--dev');
const IS_WIN = process.platform === 'win32';

// HF Space: huggingface.co/spaces/moataz-el-sayedd/attendai-licensing-server
const LICENSE_SERVER_URL = 'https://moataz-el-sayedd-attendai-licensing-server.hf.space';
const GRACE_PERIOD_MS = 48 * 60 * 60 * 1000; // 48 hours
const HEARTBEAT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const TIME_TAMPER_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes


// ── Single Instance Lock ─────────────────────────────────────
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  log('Another instance is already running — quitting.');
  app.quit();
}

// ── State ─────────────────────────────────────────────────────
let mainWindow = null;
let activationWindow = null;
let backendProcess = null;
let backendPort = null;
let heartbeatTimer = null;
let activationSucceeded = false;
let lastHeartbeatWasSuccess = false;
let _mainWindowEverShown = false;  // prevents window-all-closed guard from blocking quit
let _backendLaunched = false;      // prevents double launchBackend
let frontendHttpsServer = null;
let frontendHttpsPort = 5000;

function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// ── Paths ─────────────────────────────────────────────────────
const APP_DIR = path.dirname(app.getPath('exe'));

function getResourcePath(...segments) {
  if (app.isPackaged) return path.join(APP_DIR, 'resources', ...segments);
  return path.join(__dirname, '..', ...segments);
}

const BACKEND_EXE = app.isPackaged
  ? getResourcePath('backend', 'koshoof_backend.exe')
  : path.join(__dirname, '..', 'backend', 'dist', 'koshoof_backend.exe');

// Dev: run live Python backend (picks up source fixes without PyInstaller rebuild)
const BACKEND_DEV_DIR = path.join(__dirname, '..', 'backend');
const BACKEND_DEV_SCRIPT = path.join(BACKEND_DEV_DIR, 'run.py');
const USE_DEV_PYTHON_BACKEND =
  !app.isPackaged && fs.existsSync(BACKEND_DEV_SCRIPT);

// ── Persistent Secret Key ─────────────────────────────────────
function getOrCreateSecretKey() {
  const keyPath = path.join(app.getPath('userData'), '.secret_key');
  try {
    if (fs.existsSync(keyPath)) {
      return fs.readFileSync(keyPath, 'utf-8').trim();
    }
  } catch (_) { /* ignore and generate new */ }
  const key = require('crypto').randomBytes(64).toString('hex');
  try { fs.writeFileSync(keyPath, key, 'utf-8'); } catch (_) { /* best effort */ }
  return key;
}

// ── Port Finder ───────────────────────────────────────────────
function findFreePort(startPort = 8700) {
  return new Promise((resolve) => {
    const server = require('net').createServer();
    server.unref();
    server.on('error', () => resolve(findFreePort(startPort + 1)));
    server.listen(startPort, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// ── Backend Health Check ──────────────────────────────────────
function waitForBackend(port, retries = 60, delay = 1000) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    let done = false;
    const check = () => {
      if (done) return;
      attempts++;
      if (attempts % 10 === 1) log(`waitForBackend: attempt ${attempts}/${retries} on port ${port}`);
      const req = http.get(`http://127.0.0.1:${port}/health`, (res) => {
        if (done) return;
        res.resume(); // Consume response data to free up memory
        log(`waitForBackend: HTTP ${res.statusCode} on attempt ${attempts}`);
        if (res.statusCode === 200) {
          done = true;
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', (e) => {
        if (done) return;
        if (attempts % 10 === 1) log(`waitForBackend error: ${e.message}`);
        retry();
      });
      req.setTimeout(1000, () => {
        if (done) return;
        req.destroy(); // This triggers the 'error' event which will call retry()
      });
    };
    const retry = () => {
      if (done) return;
      if (attempts >= retries) {
        done = true;
        log(`waitForBackend: FAILED after ${retries} attempts`);
        reject(new Error(`Backend did not start after ${retries} attempts`));
      } else {
        setTimeout(check, delay);
      }
    };
    check();
  });
}

// ── Launch Backend ────────────────────────────────────────────
async function launchBackend() {
  if (_backendLaunched) {
    log('launchBackend: already launched — skipping duplicate call');
    return;
  }
  _backendLaunched = true;
  log('launchBackend: START');

  log('launchBackend: finding free port...');
  backendPort = await findFreePort(8700);
  log(`launchBackend: port = ${backendPort}`);

  const secretKey = getOrCreateSecretKey();
  const uploadsDir = path.join(app.getPath('userData'), 'uploads', 'profiles');
  const backendEnv = {
    PORT: String(backendPort),
    SECRET_KEY: secretKey,
    KOSHOOF_FEATURES_PATH: getFeaturesPath(),
    UPLOAD_PROFILES_DIR: uploadsDir,
    // System vars required by Python runtime
    PATH: process.env.PATH,
    SYSTEMROOT: process.env.SYSTEMROOT,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    APPDATA: process.env.APPDATA,
  };

  if (USE_DEV_PYTHON_BACKEND) {
    log(`launchBackend: DEV mode — python "${BACKEND_DEV_SCRIPT}" --port ${backendPort}`);
    backendProcess = spawn('python', [BACKEND_DEV_SCRIPT, '--port', String(backendPort)], {
      cwd: BACKEND_DEV_DIR,
      env: backendEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    });
  } else {
    const resolvedPath = path.resolve(BACKEND_EXE);
    log(`launchBackend: APP_DIR (exe dir) = ${APP_DIR}`);
    log(`launchBackend: BACKEND_EXE       = ${BACKEND_EXE}`);
    log(`launchBackend: resolved absolute  = ${resolvedPath}`);
    const BACKEND_DIR = path.dirname(BACKEND_EXE);
    log(`launchBackend: BACKEND_DIR = ${BACKEND_DIR}`);

    const exeExists = fs.existsSync(BACKEND_EXE);
    const dirExists = fs.existsSync(BACKEND_DIR);
    log(`launchBackend: exe exists = ${exeExists}`);
    log(`launchBackend: dir exists = ${dirExists}`);
    if (dirExists) {
      try {
        const contents = fs.readdirSync(BACKEND_DIR);
        log(`launchBackend: dir contents = ${contents.join(', ')}`);
      } catch (e) {
        log(`launchBackend: readdirSync error = ${e.message}`);
      }
    }

    if (!exeExists) {
      const msg = [
        `BACKEND_EXE not found: ${BACKEND_EXE}`,
        `isPackaged: ${app.isPackaged}`,
        `APP_DIR: ${APP_DIR}`,
        `See launch.log at: ${_logPath}`,
      ].join('\n');
      log(`launchBackend: ABORT — exe not found`);
      dialog.showErrorBox('كُشُوف || Koshoof — خطأ في التشغيل', msg);
      app.quit();
      return;
    }

    log(`launchBackend: spawn("${BACKEND_EXE}", ["--port", "${backendPort}"], cwd="${BACKEND_DIR}")`);
    backendProcess = spawn(BACKEND_EXE, ['--port', String(backendPort)], {
      cwd: BACKEND_DIR,
      env: backendEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    });
  }
  log(`launchBackend: spawned pid = ${backendProcess.pid}`);

  backendProcess.stdout.on('data', (d) => {
    for (const line of d.toString().split('\n').filter(Boolean))
      log(`BACKEND STDOUT: ${line}`);
  });
  backendProcess.stderr.on('data', (d) => {
    for (const line of d.toString().split('\n').filter(Boolean))
      log(`BACKEND STDERR: ${line}`);
  });
  backendProcess.on('error', (e) => log(`BACKEND SPAWN ERROR: ${e.message}`));
  backendProcess.on('exit', (code, sig) => log(`BACKEND EXIT: code=${code} signal=${sig}`));

  log('launchBackend: calling waitForBackend...');
  await waitForBackend(backendPort);
  log('launchBackend: backend READY');
}

// ── HTTPS Server for Mobile CheckIn (pure Node.js built-ins only) ────────
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
};

async function startFrontendHttpsServer() {
  log('startFrontendHttpsServer: START');
  const distPath = path.resolve(app.getAppPath(), '..', 'frontend', 'dist');

  const certPath = path.join(__dirname, 'certs', 'cert.pem');
  const keyPath = path.join(__dirname, 'certs', 'key.pem');

  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    log('startFrontendHttpsServer: certs not found — skipping.');
    return;
  }

  const options = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  };

  frontendHttpsPort = await findFreePort(5000); // find port FIRST

  frontendHttpsServer = https.createServer(options, (req, res) => {
    // ── Proxy API requests to backend ─────────────────────────
    if (req.url.startsWith('/api')) {
      log(`frontendHttpsServer: Proxying ${req.method} ${req.url} to backend on port ${backendPort}`);
      
      // Rewrite path: strip /api prefix
      const backendPath = req.url.slice(4) || '/';
      
      const proxyReq = http.request({
        hostname: '127.0.0.1',
        port: backendPort,
        path: backendPath,
        method: req.method,
        headers: {
          ...req.headers,
          host: `127.0.0.1:${backendPort}`
        }
      }, (proxyRes) => {
        res.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(res);
      });
      
      proxyReq.on('error', (err) => {
        log(`frontendHttpsServer: Proxy error — ${err.message}`);
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'Backend gateway timeout or error' }));
      });
      
      req.pipe(proxyReq);
      return;
    }

    // Strip query string
    const urlPath = req.url.split('?')[0];
    const ext = path.extname(urlPath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    let filePath = path.join(distPath, urlPath);

    const tryFile = (fp, fallbackToIndex) => {
      fs.stat(fp, (err, stat) => {
        if (!err && stat.isFile()) {
          res.writeHead(200, { 'Content-Type': mime });
          fs.createReadStream(fp).pipe(res);
        } else if (!err && stat.isDirectory()) {
          tryFile(path.join(fp, 'index.html'), true);
        } else if (fallbackToIndex) {
          // SPA fallback
          const indexFp = path.join(distPath, 'index.html');
          fs.readFile(indexFp, (e2, data) => {
            if (e2) { res.writeHead(500); res.end('Server Error'); return; }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(data);
          });
        } else {
          res.writeHead(404); res.end('Not Found');
        }
      });
    };

    tryFile(filePath, true);
  });

  return new Promise((resolve, reject) => {
    frontendHttpsServer.listen(frontendHttpsPort, '0.0.0.0', () => {
      log(`startFrontendHttpsServer: Listening on https://0.0.0.0:${frontendHttpsPort}`);
      resolve();
    });
    frontendHttpsServer.on('error', (err) => {
      log(`startFrontendHttpsServer: ERROR — ${err.message}`);
      reject(err);
    });
  });
}

// ── Create Window ─────────────────────────────────────────────
function createWindow() {
  log('createWindow: START');
  const indexPath = path.resolve(app.getAppPath(), '..', 'frontend', 'dist', 'index.html');

  mainWindow = new BrowserWindow({
    width: 1280, height: 800, minWidth: 800, minHeight: 600,
    title: 'كُشُوف || Koshoof',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      allowRunningInsecureContent: false,
      webSecurity: false,
    },
    show: false,
    backgroundColor: '#0a0a0a',
  });

  mainWindow.loadFile(indexPath);
  log('createWindow: loadFile called');

  mainWindow.webContents.on('console-message', (_e, level, message, line) => {
    log(`FRONTEND[${level}]: ${message} (L${line})`);
  });
  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    log(`createWindow: did-fail-load code=${code} desc="${desc}" url=${url}`);
  });
  mainWindow.webContents.on('did-finish-load', () => {
    log('createWindow: did-finish-load');
  });
  mainWindow.once('ready-to-show', () => {
    log('createWindow: ready-to-show — showing window');
    _mainWindowEverShown = true;
    mainWindow.show();
    if (IS_DEV) mainWindow.webContents.openDevTools();
  });
  mainWindow.on('closed', () => { mainWindow = null; log('createWindow: window closed'); });
}

// ── IPC Handlers ──────────────────────────────────────────────
ipcMain.handle('get-backend-port', () => backendPort);
ipcMain.handle('get-version', () => app.getVersion());
ipcMain.handle('get-device-id', () => getDeviceId());
ipcMain.handle('open-whatsapp', () => {
  shell.openExternal('https://api.whatsapp.com/send?phone=201147720515');
});
ipcMain.handle('get-checkin-base-url', () => {
  return `https://${getLocalIP()}:${frontendHttpsPort}`;
});

// Sync version — called from preload before renderer is ready
ipcMain.on('get-checkin-base-url-sync', (event) => {
  // frontendHttpsPort is set by the time createWindow() is called,
  // so this is always safe — but add a fallback just in case
  const port = frontendHttpsPort || 5000;
  event.returnValue = `https://${getLocalIP()}:${port}`;
});

ipcMain.handle('activate-license', async (_event, rawCode) => {
  log(`activate-license IPC: code="${rawCode}"`);
  const deviceId = getDeviceId();
  const deviceName = require('os').hostname();
  const platform = IS_WIN ? 'windows' : process.platform;
  try {
    const cleanCode = rawCode.trim().replace(/-/g, '');
    const data = JSON.stringify({ activation_code: cleanCode, device_id: deviceId, device_name: deviceName, platform, version: app.getVersion() });
    log('activate-license: posting to server...');
    const response = await httpPost(`${LICENSE_SERVER_URL}/api/v1/license/activate`, data);
    log(`activate-license: success, plan=${response.plan}`);
    store.set('licenseToken', response.access_token);
    store.set('refreshToken', response.refresh_token);
    store.set('trustedServerTime', new Date(response.server_time).getTime());
    store.set('lastHeartbeat', Date.now());
    store.set('timeTampered', false);
    store.set('plan', response.plan);
    store.set('expiresAt', response.expires_at);
    activationSucceeded = true;

    // ── Check if JWT features are all zero — force heartbeat ──────
    let jwtFeaturesEmpty = false;
    try {
      const payload = JSON.parse(Buffer.from(response.access_token.split('.')[1], 'base64').toString('utf-8'));
      const f = payload.features;
      jwtFeaturesEmpty = !f || Object.values(f).every(v => v === false || v === 0);
    } catch (_) { /* ignore decode errors */ }

    if (jwtFeaturesEmpty) {
      log('activate-license: JWT features are empty — forcing heartbeat for real features');
      try {
        await runHeartbeat();
      } catch (hbErr) {
        log(`activate-license: Heartbeat failed after activation — ${hbErr.message}`);
        dialog.showErrorBox(
          'كُشُوف || Koshoof — تعذر تحميل المميزات',
          'تعذر تحميل المميزات — تأكد من الاتصال بالإنترنت وأعد تشغيل البرنامج'
        );
        app.quit();
        return { success: false, error: 'Heartbeat failed after activation' };
      }
    } else {
      try {
        await runHeartbeat();
      } catch (hbErr) {
        log(`activate-license: Warning heartbeat failed — ${hbErr.message}`);
      }
    }

    if (activationWindow && !activationWindow.isDestroyed()) activationWindow.close();
    await launchBackend();
    createWindow();
    startHeartbeat();
    return { success: true, plan: response.plan };
  } catch (err) {
    log(`activate-license: ERROR — ${err.message}`);
    return { success: false, error: err.message };
  }
});


// ── JWT & Auth Helpers ────────────────────────────────────────
function getJwtExp(token) {
  try {
    const payload = token.split('.')[1];
    const decoded = Buffer.from(payload, 'base64').toString('utf-8');
    return JSON.parse(decoded).exp * 1000;
  } catch(e) {
    return 0;
  }
}

function getFeaturesPath() {
  return path.join(app.getPath('userData'), 'koshoof_features.json');
}

function normalizeLicenseFeatures(features) {
  if (!features || typeof features !== 'object') return features;
  const out = { ...features };
  if (out.max_courses != null && out.max_classes == null) {
    out.max_classes = out.max_courses;
  }
  if (out.max_sessions != null && out.max_sessions_per_day == null) {
    out.max_sessions_per_day = out.max_sessions;
  }
  if (out.max_sessions_per_day == null) {
    out.max_sessions_per_day = 50;
  }
  // QR / phone check-in is always on (all plans)
  if (out.qr_checkin === true || out.mobile_checkin == null) {
    out.mobile_checkin = true;
    out.qr_checkin = true;
  }
  return out;
}

function writeFeaturesFile(features) {
  try {
    const filePath = getFeaturesPath();
    const normalized = normalizeLicenseFeatures(features);
    const crypto = require('crypto');
    const secretKey = getOrCreateSecretKey();
    const featuresStr = JSON.stringify(normalized, Object.keys(normalized).sort());
    const hmac = crypto
      .createHmac('sha256', secretKey)
      .update(featuresStr)
      .digest('hex');
    const payload = { ...normalized, _hmac: hmac };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
    log(`writeFeaturesFile: Wrote active features to ${filePath}`);
  } catch (err) {
    log(`writeFeaturesFile: ERROR — ${err.message}`);
  }
}

function deleteFeaturesFile() {
  try {
    const filePath = getFeaturesPath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      log(`deleteFeaturesFile: Deleted features file at ${filePath}`);
    }
  } catch (err) {
    log(`deleteFeaturesFile: ERROR — ${err.message}`);
  }
}

function wipeLicenseData() {
  store.delete('licenseToken');
  store.delete('refreshToken');
  store.delete('plan');
  store.delete('expiresAt');
  store.delete('lastHeartbeat');
  store.delete('trustedServerTime');
  store.delete('timeTampered');
  store.delete('tokenVersion');
  store.delete('tenantSuspended');
  deleteFeaturesFile();
  activationSucceeded = false;
  log('wipeLicenseData: Secure storage cleared.');
}

async function attemptRefresh() {
  const refreshToken = store.get('refreshToken');
  const deviceId = getDeviceId();
  if (!refreshToken) return false;
  
  log('attemptRefresh: Requesting new access token...');
  try {
    const data = JSON.stringify({ device_id: deviceId, refresh_token: refreshToken, device_name: require('os').hostname(), version: app.getVersion() });
    const result = await httpPost(`${LICENSE_SERVER_URL}/api/v1/license/refresh`, data);
    
    store.set('licenseToken', result.access_token);
    store.set('refreshToken', result.refresh_token);
    store.set('trustedServerTime', new Date(result.server_time).getTime());
    store.set('expiresAt', result.expires_at);
    store.set('lastHeartbeat', Date.now());
    store.set('timeTampered', false);
    store.set('tenantSuspended', false);
    
    log('attemptRefresh: Success. Tokens rotated.');
    return true;
  } catch (e) {
    log(`attemptRefresh: failed - ${e.message}`);
    if (e.message.includes('TENANT_SUSPENDED') || e.message.includes('suspended')) {
      store.set('tenantSuspended', true);
      wipeLicenseData();
    } else if (
      e.message.includes('401') || 
      e.message.includes('403') || 
      e.message.includes('REVOKED') ||
      e.message.includes('Tenant not found') || 
      e.message.includes('DEVICE_REVOKED') ||
      e.message.includes('DEVICE_NOT_FOUND') ||
      e.message.includes('LICENSE_INACTIVE') ||
      e.message.includes('LICENSE_EXPIRED')
    ) {
       wipeLicenseData();
    }
    return false;
  }
}

// ── Licensing Helpers ─────────────────────────────────────────
function getDeviceId() {
  let id = store.get('deviceId');
  if (!id) { id = randomUUID(); store.set('deviceId', id); }
  return id;
}

async function checkLicense() {
  log('checkLicense: START');
  const token = store.get('licenseToken');
  const refreshToken = store.get('refreshToken');
  
  if (!token || !refreshToken) { 
    log('checkLicense: RESULT = activate (missing tokens)');
    return 'activate'; 
  }

  const now = Date.now();
  const trustedTime = store.get('trustedServerTime', 0);
  
  // 1. Time Tampering Check
  if (trustedTime > 0 && now < trustedTime - TIME_TAMPER_TOLERANCE_MS) {
    log(`checkLicense: Time tampering detected! now=${now} trusted=${trustedTime}`);
    store.set('timeTampered', true);
  }
  const isTampered = store.get('timeTampered', false);

  // 2. Validate JWT Expiration locally
  const exp = getJwtExp(token);
  const isExpired = exp > 0 && exp < now;
  
  // If tampered or expired, we MUST connect to server. No offline grace.
  if (isTampered || isExpired) {
    log(`checkLicense: Token expired (${isExpired}) or tampered (${isTampered}). Forcing refresh.`);
    const refreshResult = await attemptRefresh();
    if (!refreshResult) {
      log('checkLicense: Refresh failed. Must re-activate or connect online.');
      // If refresh failed because of suspension
      if (store.get('tenantSuspended') && !lastHeartbeatWasSuccess) {
        return 'suspended';
      }
      // Stale flag from previous session — clear it
      store.delete('tenantSuspended');
      // attemptRefresh wipes if 401/403. Otherwise it's a network error.
      // Since it's expired/tampered, we CANNOT allow grace period.
      return store.get('licenseToken') ? 'offline_blocked' : 'activate';
    }
  }

  // 3. Heartbeat (with one retry to handle HF Space cold-start / sleep)
  const lastHB = store.get('lastHeartbeat', 0);
  const heartbeatData = JSON.stringify({ 
    device_id: getDeviceId(),
    client_time: new Date().toISOString(),
    version: app.getVersion()
  });
  const currentToken = store.get('licenseToken');

  async function doHeartbeat() {
    log('checkLicense: sending heartbeat to server (attempt 1)...');
    try {
      return await httpPost(`${LICENSE_SERVER_URL}/api/v1/license/heartbeat`, heartbeatData, currentToken);
    } catch (e1) {
      // Only retry on timeout/network errors, not on auth errors
      if (
        e1.message.includes('timeout') ||
        e1.message.includes('اتصال') ||
        e1.message.includes('ECONNREFUSED') ||
        e1.message.includes('ENOTFOUND')
      ) {
        log(`checkLicense: heartbeat attempt 1 failed (${e1.message}). Retrying in 5s...`);
        await new Promise(r => setTimeout(r, 5000));
        log('checkLicense: sending heartbeat to server (attempt 2)...');
        return await httpPost(`${LICENSE_SERVER_URL}/api/v1/license/heartbeat`, heartbeatData, currentToken);
      }
      throw e1;
    }
  }

  try {
    const result = await doHeartbeat();
    
    // Heartbeat success
    store.set('lastHeartbeat', now);
    store.set('trustedServerTime', new Date(result.server_time).getTime());
    store.set('timeTampered', false);
    store.set('tenantSuspended', false);
    lastHeartbeatWasSuccess = true;
    if (result.features) {
      writeFeaturesFile(result.features);
    }
    log('checkLicense: RESULT = ok');
    return 'ok';

  } catch (e) {
    log(`checkLicense: heartbeat threw — ${e.message}`);
    lastHeartbeatWasSuccess = false;
    
    // Check for suspended tenant
    if (e.message.includes('TENANT_SUSPENDED') || e.message.includes('suspended')) {
      log('checkLicense: Subscription suspended. Locking app.');
      store.set('tenantSuspended', true);
      wipeLicenseData();
      return 'suspended';
    }

    // Auth failures = forced logout
    if (
      e.message.includes('401') || 
      e.message.includes('403') || 
      e.message.includes('REVOKED') ||
      e.message.includes('Tenant not found') || 
      e.message.includes('DEVICE_REVOKED') ||
      e.message.includes('DEVICE_NOT_FOUND') ||
      e.message.includes('LICENSE_INACTIVE') ||
      e.message.includes('LICENSE_EXPIRED')
    ) {
      log('checkLicense: Auth rejected by server. Wiping storage.');
      wipeLicenseData();
      return 'activate';
    }

    // Network error: check grace period
    if (isTampered || isExpired) {
       log('checkLicense: Network error, but token is expired/tampered. Blocking offline access.');
       return 'offline_blocked';
    }

    // Check if offline mode is allowed in features file
    let offlineAllowed = false;
    try {
      const featuresPath = getFeaturesPath();
      if (fs.existsSync(featuresPath)) {
        const features = JSON.parse(fs.readFileSync(featuresPath, 'utf-8'));
        offlineAllowed = !!features.offline_mode;
      }
    } catch (_) {}

    if (!offlineAllowed) {
      log('checkLicense: Offline mode feature is not enabled for this tenant. Blocking offline access.');
      return 'offline_blocked';
    }

    const ageHrs = ((now - lastHB) / 3600000).toFixed(1);
    const withinGrace = (now - lastHB) < GRACE_PERIOD_MS;
    log(`checkLicense: withinGrace = ${withinGrace} (${ageHrs}h of 48h used)`);
    return withinGrace ? 'grace' : 'activate';
  }
}

function showActivationWindow() {
  log('showActivationWindow: opening');
  return new Promise((resolve) => {
    activationWindow = new BrowserWindow({
      width: 520, height: 640, resizable: false,
      title: 'كُشُوف || Koshoof — تفعيل البرنامج',
      icon: path.join(__dirname, 'assets', 'icon.png'),
      webPreferences: {
        preload: path.join(__dirname, 'activation-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: false,
      },
      backgroundColor: '#0a0a0f',
      autoHideMenuBar: true,
    });
    activationWindow.loadFile(path.join(__dirname, 'activation.html'));
    activationWindow.on('closed', () => {
      log('showActivationWindow: window closed');
      activationWindow = null;
      if (!mainWindow && !activationSucceeded) app.quit();
      resolve();
    });
  });
}

async function runHeartbeat() {
  const token = store.get('licenseToken');
  if (!token) return;
  log('runHeartbeat: START');

  const exp = getJwtExp(token);
  const now = Date.now();
  
  if (exp > 0 && exp < now) {
    log('runHeartbeat: Token expired. Attempting refresh.');
    const refreshOk = await attemptRefresh();
    if (!refreshOk) {
      log('runHeartbeat: Refresh failed. Token is dead.');
      if (store.get('tenantSuspended') && !lastHeartbeatWasSuccess) {
         dialog.showErrorBox(
           'كُشُوف || Koshoof — تم تعليق الاشتراك',
           'تم تعليق الاشتراك الخاص بالمؤسسة. يرجى التواصل مع الإدارة أو الدعم الفني لتفعيل الخدمة.'
         );
         app.quit();
      } else if (!store.get('licenseToken')) {
         dialog.showErrorBox('كُشُوف || Koshoof — انتهت صلاحية الجلسة', 'انتهت صلاحية الجلسة أو تم سحب الثقة عن هذا الجهاز. يرجى تسجيل الدخول مجدداً.');
         app.quit();
      }
      return;
    }
    return;
  }

  try {
    const data = JSON.stringify({ 
      device_id: getDeviceId(),
      client_time: new Date().toISOString(),
      version: app.getVersion()
    });
    const result = await httpPost(`${LICENSE_SERVER_URL}/api/v1/license/heartbeat`, data, store.get('licenseToken'));
    
    if (result.valid) {
      store.set('lastHeartbeat', Date.now());
      store.set('trustedServerTime', new Date(result.server_time).getTime());
      store.set('tenantSuspended', false);
      lastHeartbeatWasSuccess = true;
      if (result.time_tamper_detected) {
        log('runHeartbeat: WARNING server flagged time tamper!');
      }
      if (result.features) {
        writeFeaturesFile(result.features);
      }
      log('runHeartbeat: OK');
    }
  } catch (e) {
    log(`runHeartbeat: failed — ${e.message}`);
    lastHeartbeatWasSuccess = false;
    
    if (e.message.includes('TENANT_SUSPENDED') || e.message.includes('suspended')) {
      log('runHeartbeat: Tenant suspended in background. Wiping and locking.');
      wipeLicenseData();
      dialog.showErrorBox(
        'كُشُوف || Koshoof — تم تعليق الاشتراك',
        'تم تعليق الاشتراك الخاص بالمؤسسة. يرجى التواصل مع الإدارة أو الدعم الفني لتفعيل الخدمة.'
      );
      app.quit();
      return;
    }

    if (
      e.message.includes('401') || 
      e.message.includes('403') || 
      e.message.includes('REVOKED') ||
      e.message.includes('Tenant not found') || 
      e.message.includes('DEVICE_REVOKED') ||
      e.message.includes('DEVICE_NOT_FOUND') ||
      e.message.includes('LICENSE_INACTIVE') ||
      e.message.includes('LICENSE_EXPIRED')
    ) {
      log('runHeartbeat: Authentication rejected. Wiping license.');
      wipeLicenseData();
      dialog.showErrorBox('كُشُوف || Koshoof — الوصول مرفوض', 'تم سحب الثقة عن هذا الجهاز أو انتهت صلاحية الجلسة. سيتم إغلاق البرنامج.');
      app.quit();
    }
  }
}

function startHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(runHeartbeat, HEARTBEAT_INTERVAL_MS);
  log('startHeartbeat: timer started (6h interval)');
}

function httpPost(url, bodyStr, bearerToken = null, redirectCount = 0) {
  // ── Log exactly what is being sent ───────────────────────────
  log(`httpPost → POST ${url} (redirects: ${redirectCount})`);
  log(`httpPost → body: ${bodyStr.length > 200 ? bodyStr.slice(0, 200) + '...' : bodyStr}`);
  log(`httpPost → auth: ${bearerToken ? 'Bearer [token present]' : 'none'}`);

  return new Promise((resolve, reject) => {
    if (redirectCount > 5) return reject(new Error('Too many redirects'));

    const parsed = new URL(url);
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(bodyStr),
    };
    if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;
    const req = lib.request({
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: 'POST', headers,
    }, (res) => {
      log(`httpPost ← HTTP ${res.statusCode} from ${url}`);

      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
        log(`httpPost ← Redirecting to ${res.headers.location}`);
        const newUrl = new URL(res.headers.location, url).toString();
        res.resume(); // Discard the remaining response
        return httpPost(newUrl, bodyStr, bearerToken, redirectCount + 1)
          .then(resolve)
          .catch(reject);
      }

      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        log(`httpPost ← raw body: ${raw.length > 300 ? raw.slice(0, 300) + '...' : raw}`);
        try {
          const json = JSON.parse(raw);
          let errMsg = json.message;
          if (!errMsg && json.detail) {
             errMsg = typeof json.detail === 'string' ? json.detail : json.detail.message || JSON.stringify(json.detail);
          }
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(json);
          else reject(new Error(`HTTP ${res.statusCode}: ${errMsg || 'Unknown Error'}`));
        } catch { reject(new Error(`Invalid server response (HTTP ${res.statusCode}): ${raw.slice(0, 100)}`)); }
      });
    });
    req.setTimeout(30000, () => {
      log(`httpPost ← TIMEOUT after 30s on ${url}`);
      req.destroy();
      reject(new Error('انتهت مهلة الاتصال (30s timeout)'));
    });
    req.on('error', (e) => {
      log(`httpPost ← NETWORK ERROR on ${url}: ${e.message}`);
      reject(new Error('لا يوجد اتصال بالإنترنت أو الخادم غير متاح'));
    });
    req.write(bodyStr);
    req.end();
  });
}

// ── Kill Backend ──────────────────────────────────────────────
function killBackend() {
  if (backendProcess && !backendProcess.killed) {
    log('killBackend: sending taskkill/SIGTERM');
    try {
      if (IS_WIN) spawn('taskkill', ['/pid', String(backendProcess.pid), '/f', '/t'], { detached: true, stdio: 'ignore' });
      else backendProcess.kill('SIGTERM');
    } catch (e) { log(`killBackend error: ${e.message}`); }
    backendProcess = null;
  }
}

// ── App Lifecycle ─────────────────────────────────────────────
app.whenReady().then(async () => {
  // Init logger first — flushes buffered early entries
  initLogger();
  log('app.whenReady fired');

  // ── MANDATORY UPDATE CHECK (runs FIRST, before anything else) ──
  log('--- checkForMandatoryUpdate BEGIN ---');
  try {
    const updateRequired = await checkForMandatoryUpdate(null);
    if (updateRequired) {
      log('--- checkForMandatoryUpdate: update required, app quitting ---');
      return; // app.quit() already called in updater
    }
    log('--- checkForMandatoryUpdate END: no update needed ---');
  } catch (updateErr) {
    log(`checkForMandatoryUpdate error (non-fatal): ${updateErr.message}`);
  }

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' 'unsafe-inline' file: data: blob: http://127.0.0.1:* https://*.hf.space"
        ],
      },
    });
  });
  log('CSP header interceptor registered');

  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    log(`Permission check: ${permission}`);
    if (permission === 'geolocation') {
      return true;
    }
    return false;
  });

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    log(`Permission requested: ${permission}`);
    if (permission === 'geolocation') {
      callback(true); // Automatically grant
    } else {
      callback(false); // Deny others
    }
  });
  log('Permission request handlers registered');

  // ── License Gate ──────────────────────────────────────────
  log('--- checkLicense BEGIN ---');
  let licenseStatus;
  try {
    licenseStatus = await checkLicense();
  } catch (e) {
    log(`checkLicense THREW: ${e.message}`);
    licenseStatus = 'activate';
  }
  log(`--- checkLicense END: ${licenseStatus} ---`);

  if (licenseStatus === 'suspended') {
    log('ABORT: license suspended');
    dialog.showErrorBox(
      'كُشُوف || Koshoof — تم تعليق الاشتراك', 
      'تم تعليق الاشتراك الخاص بالمؤسسة. يرجى التواصل مع الإدارة أو الدعم الفني لتفعيل الخدمة.'
    );
    app.quit();
    return;
  }

  if (licenseStatus === 'offline_blocked') {
    log('ABORT: offline access blocked due to tampering or expiration');
    dialog.showErrorBox('كُشُوف || Koshoof — اتصال مطلوب', 'انتهت صلاحية الجلسة محلياً أو تم اكتشاف تلاعب بالوقت. يرجى الاتصال بالإنترنت لإعادة التوثيق.');
    app.quit();
    return;
  }

  if (licenseStatus === 'activate') {
    log('showing activation window');
    await showActivationWindow();
    log('activation window closed — exiting whenReady handler');
    return;
  }

  if (licenseStatus === 'grace') {
    log('grace period active — showing offline warning');
    dialog.showMessageBox(null, {
      type: 'warning',
      title: 'كُشُوف || Koshoof — وضع عدم الاتصال',
      message: 'لم نتمكن من التحقق من الترخيص (لا يوجد اتصال بالإنترنت).\nالبرنامج سيعمل في وضع الأوف لاين لمدة أقصاها 48 ساعة.',
      buttons: ['حسناً'],
    });
    log('grace dialog dismissed');
  }

  log('--- launchBackend BEGIN ---');
  try {
    await launchBackend();
    log('--- launchBackend END ---');
    await startFrontendHttpsServer();
    log('--- createWindow BEGIN ---');
    createWindow();
    log('--- createWindow END ---');
    startHeartbeat();
  } catch (err) {
    log(`FATAL launchBackend/createWindow: ${err.message}\n${err.stack}`);
    dialog.showErrorBox(
      'كُشُوف || Koshoof — فشل التشغيل',
      `فشل تشغيل الـ Backend:\n${err.message}\n\nراجع ملف التشخيص:\n${_logPath}`
    );
    app.quit();
  }
});

app.on('window-all-closed', () => {
  log('window-all-closed');
  // If we are still in the activation phase (license window closing, no mainWindow yet),
  // don't quit — mainWindow is about to be created by the activate-license IPC handler.
  // Once mainWindow has ever been shown, this guard must NOT block app.quit().
  const isActivationPhase = activationSucceeded && !mainWindow && !_mainWindowEverShown;
  if (isActivationPhase) {
    log('window-all-closed: activation phase — waiting for mainWindow. Ignoring.');
    return;
  }
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  killBackend();
  if (frontendHttpsServer) {
    frontendHttpsServer.close();
    frontendHttpsServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  log('before-quit');
  // Destroy the renderer first to stop all JS polling before we kill the backend
  if (mainWindow) {
    mainWindow.destroy();
    mainWindow = null;
  }
  killBackend();
  if (frontendHttpsServer) {
    frontendHttpsServer.close();
    frontendHttpsServer = null;
  }
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

process.on('uncaughtException', (e) => { log(`uncaughtException: ${e.message}\n${e.stack}`); });
process.on('unhandledRejection', (r) => { log(`unhandledRejection: ${r}`); });
process.on('exit', (code) => { log(`process.exit code=${code}`); killBackend(); });
