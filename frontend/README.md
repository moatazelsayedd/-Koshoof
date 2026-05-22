# Attend AI — Smart Student Attendance Management System (Frontend)

A modern, responsive Single Page Application (SPA) for managing student attendance, grades, fees, and appeals. Built using React, Vite, and TypeScript with a custom design system based entirely on Vanilla CSS. The interface is fully optimized for Arabic (RTL) language layout.

---

## 🛠️ Tech Stack

| Technology | Purpose |
| :--- | :--- |
| **React 18** | UI library and state management |
| **Vite** | Fast build tool and local development server |
| **TypeScript** | Static typing and compile-time safety |
| **Vanilla CSS** | Fluid custom design system via CSS variables (`src/index.css`) without utility frameworks |
| **react-router-dom** | Client-side routing with role-based access guards |
| **Axios** | HTTP client for backend API communication |
| **qrcode.react** | Dynamic QR code generation for attendance sessions |
| **Lucide React** | Consistent, modern icon package |
| **@fontsource** | Offline-friendly fonts (such as IBM Plex Sans Arabic) loaded locally |

---

## 📂 Project Structure

The frontend files are organized to separate business logic (API clients) from presentation layouts:

```text
Attend_Ai/frontend/
├── src/
│   ├── App.tsx                    # Router configurations and role-based guards (RequireAuth, RequireStaff, etc.)
│   ├── main.tsx                   # React entry point with local fonts initialization
│   ├── index.css                  # Custom unified design system (Variables, layouts, utility styles)
│   │
│   ├── api/                       # API integration modules
│   │   ├── client.ts              # Axios client setup and JWT authorization header management
│   │   ├── auth.ts                # Authentication, activation, and password reset APIs
│   │   ├── students.ts            # Student CRUD and profile picture uploads
│   │   ├── courses.ts             # Course catalog and student enrollment management
│   │   ├── sessions.ts            # Attendance sessions and QR code generation APIs
│   │   ├── attendance.ts          # Marking attendance and checking coordinates
│   │   ├── quizzes.ts             # Quiz score import and parsing APIs
│   │   └── appeals.ts             # Attendance grievance appeals management
│   │
│   ├── components/
│   │   └── Layout.tsx             # Shared application shell (responsive sidebar and main content wrapper)
│   │
│   ├── context/
│   │   ├── AuthContext.tsx         # User session state and privilege validation
│   │   └── LangContext.tsx         # Language context enforcing Arabic (RTL) document direction
│   │
│   ├── i18n/
│   │   └── index.ts               # Localized translation keys dictionary for Arabic UI
│   │
│   ├── pages/                     # Routed page components grouped by user roles
│   │   ├── Auth/                  # Login, account activation, and password reset pages
│   │   ├── Dashboard/             # Main dashboard for staff and portal for students
│   │   ├── Students/              # Students directory, profile page, and academic statistics
│   │   ├── Courses/               # Course catalog management
│   │   ├── Sessions/              # Live QR-code scan screen, active timers, and check-ins tracking
│   │   ├── Appeals/               # Teacher panel for managing and reviewing attendance grievances
│   │   ├── CheckIn/               # Student GPS-based check-in page
│   │   ├── AttendancePage.tsx     # Student's complete attendance logs overview
│   │   ├── ExamsPage.tsx          # Exam sheet and student exam scores overview
│   │   ├── GradesPage.tsx         # Manual grading and quiz grades XLSX import console
│   │   ├── FeesPage.tsx           # Payments tracking and student fee status console
│   │   ├── ProfilePage.tsx        # Personal staff profile overview
│   │   ├── TelegramPage.tsx       # Live Telegram bot notification configurations
│   │   └── UsersPage.tsx          # Staff management console (Teachers/TAs - Admin only)
│   │
│   ├── types/                     # TypeScript shared interfaces and type definitions
│   └── utils/
│       ├── format.ts              # Numeral formatter converting numbers to Eastern Arabic numerals (٠, ١, ٢)
│       ├── glass-effects.ts       # Micro-interactions and glassmorphism hover animations
│       └── sounds.ts              # Web Audio API sound feedback for successful/failed check-ins
```

---

## ⚡ Quick Start

To run the frontend locally:

1. Open a terminal inside the `frontend` directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```

The application will run on the local development server URL (usually `https://localhost:5173`).

---

## 🌍 Direction & RTL Layout

- The user interface is built entirely to support the Arabic language in a **Right-to-Left (RTL)** layout.
- The `LangContext.tsx` provider ensures the document root direction is automatically set to RTL:
  ```html
  <html dir="rtl" lang="ar">
  ```
- All numbers are dynamically formatted into Eastern Arabic numerals (٠, ١, ٢) using `formatNumber` defined in `utils/format.ts` to maintain design system consistency across dates, grades, and analytics.
