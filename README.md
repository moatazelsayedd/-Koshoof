# كُشُوف || Koshoof — Smart Attendance System

Electron + FastAPI + React desktop application for managing student attendance, grades, quizzes, fees, and appeals.

## Architecture

```
كُشُوف || Koshoof
├── backend/     Python FastAPI (Uvicorn)
├── frontend/    React + Vite + TypeScript
└── electron/    Electron desktop shell
```

## Quick Start (Development)

### Prerequisites

- Python 3.12+
- Node.js 20+
- npm 10+

### 1. Backend Setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env    # then edit .env with your values
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

### 3. Electron Setup (Desktop build)

```bash
cd electron
npm install
npm run dev
```

## Build All (Production)

Build every layer in sequence:

```bash
# 1. Build backend (PyInstaller)
cd backend
.venv\Scripts\activate
pyinstaller koshoof_backend.spec --clean --noconfirm

# 2. Build frontend (Vite)
cd ../frontend
npm run build

# 3. Build Electron installer
cd ../electron
npx electron-builder --win --publish never
```

Output: `electron/dist/Koshoof Setup 1.0.0.exe`

### One-line build: `npm run build:all`

To add a build-all script, add this to `electron/package.json`:

```json
"scripts": {
  "build:all": "cd ../backend && .venv\\Scripts\\activate && pyinstaller koshoof_backend.spec --clean --noconfirm && cd ../frontend && npm run build && cd ../electron && npx electron-builder --win --publish never"
}
```

## First Run

On first launch, the backend auto-creates an admin account:

| Email              | Password (configurable) |
|--------------------|------------------------|
| admin@admin.com    | admin123               |

Set `DEFAULT_ADMIN_PASSWORD` environment variable to override the default password.

## Environment Variables

| Variable                | Required | Default  | Description                          |
|-------------------------|----------|----------|--------------------------------------|
| `SECRET_KEY`            | Yes      | —        | JWT signing key (64-byte hex)        |
| `TELEGRAM_BOT_TOKEN`    | No       | —        | Telegram bot token for notifications |
| `DATABASE_URL`          | No       | SQLite   | Database connection string           |
| `CORS_ORIGINS`          | No       | localhost | Allowed CORS origins                 |
| `DEFAULT_ADMIN_PASSWORD`| No       | admin123 | Password for auto-seeded admin user  |

## Security

- All secrets live in `.env` files — never committed
- `SECRET_KEY` is unique per installation
- TLS certs are auto-generated per machine
- Electron-store encryption key is generated at runtime
