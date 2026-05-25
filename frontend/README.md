# كُشُوف || Koshoof — Frontend

**Version**: 1.0.0 | **Framework**: React 18 + TypeScript | **Build tool**: Vite 5 | **Routing**: React Router 6

A bilingual (Arabic/English) Single Page Application for attendance management, built with a clean green-accent design system.

---

## Quick Start

```bash
cd frontend
npm install
cp .env.example .env          # Edit VITE_API_URL if needed
npm run dev                    # Starts on 127.0.0.1:5173
npm run build                  # Production build → dist/
```

---

## Project Structure

```
frontend/
├── src/
│   ├── api/                   # Axios client + endpoint modules
│   │   ├── client.ts          # Axios instance, JWT interceptor, refresh queue
│   │   ├── auth.ts            # Login, register, profile, password reset
│   │   ├── attendance.ts      # Check-in, verify, history
│   │   ├── students.ts        # Student CRUD, import/export
│   │   ├── courses.ts         # Course CRUD, enrollment
│   │   ├── sessions.ts        # Session CRUD, QR tokens
│   │   ├── groups.ts          # Student groups
│   │   ├── quizzes.ts         # Quiz management
│   │   ├── appeals.ts         # Appeal submission
│   │   └── ...
│   ├── components/            # Shared components
│   │   ├── ui/Select.tsx      # Reusable select component
│   │   ├── Layout.tsx         # Sidebar + mobile nav shell
│   │   ├── DefaultAvatar.tsx  # Initial-based avatar with hashed colors
│   │   └── FeatureDisabled.tsx # "Feature not in your plan" placeholder
│   ├── context/               # React context providers
│   │   ├── AuthContext.tsx    # Auth state, token management, role helpers
│   │   └── LangContext.tsx    # Language (Arabic fixed) and translation helper
│   ├── i18n/                  # Translation dictionary (Arabic only, 400+ keys)
│   ├── pages/                 # Page components
│   │   ├── Auth/              # LoginPage, ActivatePage, Forgot/ResetPassword
│   │   ├── Dashboard/         # DashboardPage, StudentDashboardPage
│   │   ├── Students/          # StudentsPage, StudentProfilePage, etc.
│   │   ├── Courses/           # CoursesPage
│   │   ├── Sessions/          # SessionsPage, SessionDetailsPage
│   │   ├── CheckIn/           # CheckInPage (mobile-optimized)
│   │   ├── ManualCheckin/     # ManualCheckinPage
│   │   ├── Appeals/           # AppealsPage
│   │   ├── Analytics/         # AnalyticsPage
│   │   ├── Groups/            # GroupsPage
│   │   ├── Landing/           # LandingPage
│   │   └── Auth/...           # UsersPage, ProfilePage, etc.
│   ├── types/                 # TypeScript type definitions
│   ├── utils/                 # Utility functions
│   │   ├── features.ts        # Feature flag helpers
│   │   ├── errors.ts          # Backend error → i18n key mapper
│   │   ├── format.ts          # Date formatting, Arabic numerals
│   │   ├── imageUrl.ts        # Profile photo URL resolver
│   │   ├── geolocation.ts     # Browser geolocation helpers
│   │   ├── sounds.ts          # Notification sound effects
│   │   └── glass-effects.ts   # CSS glassmorphism utilities
│   ├── App.tsx                # Route definitions + lazy-loaded pages
│   ├── main.tsx               # Entry point, font loading, bootstrap
│   └── index.css              # Complete design system (1672 lines)
├── public/
│   ├── favicon.svg
│   └── potsdamer_platz_1k.hdr # HDR environment map for glass effects
├── package.json
├── vite.config.ts
├── tsconfig.json
└── DESIGN_SYSTEM.md
```

---

## Key Features

- **Bilingual UI**: Arabic (primary, RTL) with 400+ i18n keys
- **Dynamic routing**: `HashRouter` for Electron (`file://`), `BrowserRouter` for web
- **JWT auto-refresh**: Axios interceptor queues failed requests and retries after token rotation
- **Feature gating**: UI elements hidden based on licensed feature flags from `/features` endpoint
- **Role-based navigation**: Different nav items for admin/teacher/TA vs student
- **Mobile responsive**: Collapsible sidebar → top navbar + drawer on mobile
- **Trust engine integration**: Check-in page shows trust score and flags
- **QR check-in**: Mobile-optimized flow with geo-location, private tab detection

---

## Technologies

| Package | Version | Purpose |
|---------|---------|---------|
| react | ^18.3.1 | UI framework |
| react-dom | ^18.3.1 | DOM rendering |
| react-router-dom | ^6.23.1 | Client-side routing |
| axios | ^1.15.0 | HTTP client |
| lucide-react | ^0.378.0 | Icon library |
| recharts | ^2.15.4 | Charts and analytics |
| qrcode.react | ^3.1.0 | QR code rendering |
| @fontsource/ibm-plex-sans-arabic | ^5.2.9 | Arabic font (300-700 weights) |
| @fontsource/ibm-plex-sans | ^5.2.8 | Latin font |
| vite | ^5.2.11 | Build tool |
| typescript | ^5.4.5 | Type checking |

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `VITE_API_URL` | Backend API URL (for standalone web dev, ignored in Electron) |

---

## Design System

See `DESIGN_SYSTEM.md` for the complete component library documentation. The `index.css` file contains all design tokens (colors, spacing, typography) as CSS custom properties, plus utility classes (`card`, `btn`, `badge`, `form-input`, `table`, etc.) and responsive breakpoints.

### Color Palette

| Token | Value | Usage |
|-------|-------|-------|
| `--color-bg` | #FFFFFF | Page background |
| `--color-surface` | #F8F9FA | Card/section backgrounds |
| `--color-border` | #E5E7EB | Borders and dividers |
| `--color-text` | #111827 | Primary text |
| `--accent-500` | #22C55E | Primary green (brand color) |
| `--color-error` | #EF4444 | Error states |
| `--color-warning` | #F59E0B | Warning states |
| `--color-info` | #3B82F6 | Info states |

### Typography

- **Primary font**: `IBM Plex Sans Arabic` (supports both Arabic and Latin)
- **Fluid sizing**: All font sizes use `clamp()` for responsive scaling
