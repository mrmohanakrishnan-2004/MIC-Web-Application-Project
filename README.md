# MIC Laundry Management System (`admin_web`)

Web administration, operations, finance (P&L & Expenses), customer management, and delivery workflow application for **MIC Laundry**, powered by **React**, **TypeScript**, **Material UI**, and **Supabase**.

- **Live Reference:** https://3eb05078.mic-laundry-management-system.pages.dev/
- **Repository:** https://github.com/mrmohanakrishnan-2004/MIC-Web-Application-Project

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, React Router
- **UI & Styling:** Material UI (`@mui/material`, `@mui/icons-material`), Emotion, Lucide React
- **Backend & Auth:** Supabase (`@supabase/supabase-js`), PostgreSQL migrations & RPCs
- **Exports & Testing:** ExcelJS, Playwright (`@playwright/test`), PGlite

---

## Project Structure

```text
.
├── apps/
│   └── admin_web/          # React + Vite + TypeScript web application
│       ├── src/
│       │   ├── auth/       # AuthProvider, RouteGuards, mobile/email login helpers
│       │   ├── components/ # Shared UI components
│       │   ├── features/   # Expenses, Owner P&L, staging integration tests
│       │   ├── hooks/      # Customer registration, search, operations dashboard hooks
│       │   ├── layouts/    # MainLayout
│       │   └── pages/      # Dashboard, Orders, Customers, Auth, Delivery workflows
│       └── package.json
└── supabase/               # Database migrations, seed data, setup, and SQL tests
```

---

## Getting Started

### Prerequisites
- **Node.js** (LTS recommended)
- **npm**
- A configured **Supabase** project (create a `.env` file inside `apps/admin_web/` — `.env*` files are ignored by Git)

### Install & Run Locally

```powershell
cd apps/admin_web
npm install
npm run dev
```

### Build for Production

```powershell
cd apps/admin_web
npm run build
npm run preview
```

### Run Tests

```powershell
cd apps/admin_web
npm run test:e2e
npm run test:finance
```
