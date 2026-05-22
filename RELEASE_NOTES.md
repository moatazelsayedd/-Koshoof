# AttendAI v1.0.0 — Smart Attendance, Simplified

Welcome to the first stable release of **AttendAI**, a fully offline desktop application for managing student attendance, grades, quizzes, fees, and appeals — built for educators who need a reliable, private, and easy-to-use system.

## Key Features

- **Smart Attendance Tracking** — QR code check-in with GPS validation and trust scoring. Supports manual, QR, and Telegram-based attendance marking in real time.
- **Local, Secure Database** — All data is stored in an encrypted SQLite database on your machine. No cloud, no third-party servers, no data leaving your control.
- **Telegram Bot Integration** — Students receive attendance confirmations, grade updates, fee reminders, and appeal responses instantly via Telegram. The bot runs locally alongside the application.
- **Comprehensive Academic Management** — Manage courses, sessions, grades, quizzes (multiple-choice, true/false, short answer), fee records, and student appeals — all from a single, unified dashboard.
- **Educator-Friendly Interface** — Clean, bilingual (Arabic/English) UI designed for quick navigation. Built with React and optimized for both desktop and tablet workflows.
- **Enterprise-Grade Stability** — Automatic updates via built-in updater, persistent JWT sessions, rate-limited API endpoints, and automatic database recovery on unexpected shutdowns.

## Installation

1. Download **`AttendAI_Setup_1.0.0.exe`** from the Releases section.
2. Run the installer and follow the on-screen prompts.
3. Launch the application — the system will automatically configure itself on first run.

No manual database setup, no environment configuration, no command-line steps required.

## System Requirements

- **Operating System:** Windows 10 or later (64-bit)
- **Storage:** ~500 MB free space
- **RAM:** 4 GB minimum (8 GB recommended)
- **Internet:** Required only for license activation and optional Telegram notifications

## First-Time Login

| Field  | Value             |
|--------|-------------------|
| Email  | admin@admin.com   |
| Password | admin123       |

Change the password immediately after first login via the Profile page.

## Issues & Feedback

If you encounter any issues or have a feature request, please open a ticket on the [GitHub Issues](https://github.com/YOUR_USER/AttendAI/issues) page. Include your `launch.log` file (found at `%APPDATA%\attendai-desktop\launch.log`) for faster diagnosis.

Thank you for using AttendAI.
