# كُشُوف || Koshoof — Electron Desktop Shell

**Version**: 1.0.0 | **Runtime**: Electron 31 | **Packaging**: electron-builder 24

The Electron shell orchestrates the entire كُشُوف || Koshoof desktop experience: spawning the backend, managing the activation lifecycle, hosting the React frontend via HTTPS, and enforcing license validation.

---

## Quick Start

```bash
cd electron
npm install
npm run dev                   # Development mode (no code signing)
# For production build:
npx electron-builder build --win
# Output: electron/dist/Koshoof Setup 1.0.0.exe
```

---

## Project Structure

```
electron/
├── main.js                   # Main process: backend spawn, windows, IPC, HTTPS gateway
├── preload.js                # Context bridge for React renderer
├── updater.js                # Mandatory update checker
├── activation.html           # Standalone activation/license window (RTL Arabic)
├── activation-preload.js     # Context bridge for activation window
├── package.json
├── assets/                   # App icons
└── certs/                    # Self-signed TLS certificates for LAN HTTPS
    ├── key.pem
    └── cert.pem
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                   main.js (Main Process)                     │
│                                                              │
│  ┌─────────────────┐   ┌──────────────┐   ┌──────────────┐ │
│  │ Backend Spawner │   │  Activation  │   │    Updater   │ │
│  │ (subprocess)    │   │    Window    │   │  (mandatory)  │ │
│  └────────┬────────┘   └──────┬───────┘   └──────────────┘ │
│           │                   │                              │
│  ┌────────┴────────┐         │                              │
│  │  HTTPS Gateway  │◄────────┘                              │
│  │ (LAN/mobile)    │                                        │
│  └────────┬────────┘                                        │
│           │                                                  │
│  ┌────────┴────────┐                                        │
│  │  Main Window    │                                        │
│  │ (React SPA)     │                                        │
│  └─────────────────┘                                        │
└─────────────────────────────────────────────────────────────┘
```

---

## Main Process (`main.js`)

### Backend Spawning

- On startup, finds a free TCP port starting at 8000 using `get-port`
- Spawns `koshoof_backend.exe` (PyInstaller bundle) as a subprocess with the port as argument
- Passes environment variables (DATABASE_URL, JWT_SECRET_KEY, etc.) from Electron's process env
- Monitors stdout for `"Uvicorn running on"` to confirm backend readiness
- Kills backend on app quit via `process.kill()` with tree kill on Windows

### Window Management

1. **Activation window** (`activation.html`): Shown when no valid license is found
   - RTL Arabic UI, IBM Plex Sans Arabic font
   - Displays device fingerprint, accepts activation code
   - On success → transitions to main window
2. **Main window**: Loads the React SPA via local HTTPS server
   - Serves frontend from `frontend/dist/index.html`
   - Uses self-signed cert for HTTPS (enables mobile geolocation)
   - Loads preload.js for secure IPC

### HTTPS Gateway

- Creates a local HTTPS server using `cert.pem` / `key.pem`
- Serves the React SPA at `https://<local-ip>:<gateway-port>`
- Proxies `/api/*` requests to the backend
- Enables mobile devices on the same LAN to check in without internet

### IPC Handlers

| Channel | Direction | Description |
|---------|-----------|-------------|
| `get-backend-port` | Renderer → Main | Returns the backend's dynamic port |
| `get-version` | Renderer → Main | Returns `app.getVersion()` |
| `get-checkin-base-url` | Renderer → Main | Returns the HTTPS gateway base URL |
| `get-checkin-base-url-sync` | Renderer → Main | Synchronous version (for preload) |
| `activate-license` | Activation → Main | Submits activation code to licensing server |
| `get-device-id` | Activation → Main | Returns SHA-256 device fingerprint |
| `license:check` | Main → (internal) | Heartbeat check (see CLIENT_SECURITY.md) |
| `license:getStatus` | Main → (internal) | License status query |

---

## Activation Flow

1. App launches → main process checks for stored license tokens
2. If no tokens → show `activation.html` window
3. User enters 16-character activation code (auto-formatted as XXXX-XXXX-XXXX-XXXX)
4. Code sent to licensing server `/api/v1/license/activate`
5. On success → save tokens, close activation window, show main window
6. On failure → show error with retry option + support WhatsApp link

---

## Preload Scripts

### `preload.js` (Main Window)

Exposes `window.electronAPI`:
- `getBackendPort()` — async, returns backend port
- `getVersion()` — async, returns app version
- `getCheckinBaseUrl()` — async, returns gateway URL
- `checkinBaseUrl` — synchronous string property

### `activation-preload.js` (Activation Window)

Exposes `window.activationAPI`:
- `activate(code)` — submits activation code
- `getDeviceId()` — returns device fingerprint
- `getVersion()` — returns app version

---

## Mandatory Updates (`updater.js`)

- Fetches `version.json` from GitHub raw URL at startup
- If remote version > local version AND `mandatory: true`:
  - Hides main window
  - Shows blocking dialog with release notes
  - Opens download URL in system browser
  - Quits the app
- If update check fails (no internet), app continues — licensing server handles invalid licenses

---

## Build Configuration

From `package.json` `"build"` section:

| Field | Value |
|-------|-------|
| appId | `com.كُشُوف || Koshoof.desktop` |
| productName | كُشُوف || Koshoof |
| win.target | nsis |
| nsis.oneClick | false |
| nsis.allowToChangeInstallationDirectory | true |
| extraResources | `backend/dist/koshoof_backend.exe` → `backend/` |
| extraResources | `frontend/dist/` → `frontend/dist/` |

---

## Licensing Integration

The Electron app implements the full client security architecture described in `CLIENT_SECURITY.md` (in the licensing server repo):

- Tokens stored encrypted via `safeStorage` (OS-bound)
- Device fingerprint using `node-machine-id` + hostname
- Heartbeat every 30 minutes
- 48-hour offline grace period
- High-water mark for time tamper detection
- IPC isolation — renderer never touches raw tokens
