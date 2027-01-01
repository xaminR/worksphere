# WorkSphere — CRM & Project Management Platform (XAMPP MySQL)

A simple, clean three-tier web platform built with **React + Tailwind CSS** (`client/`), **Node.js + Express + Socket.io** (`server/`), and **MySQL (XAMPP)**.

## Simple Project Structure
```text
├── client/                  # React + Vite + Tailwind CSS frontend
│   └── src/
│       ├── api/             # Axios API client
│       ├── components/      # Shared Layout & navigation
│       ├── pages/           # Dashboard, CRM, Projects, Tasks, Timeline, Finance, Chat, Settings
│       └── store/           # Zustand auth & toast stores
├── server/                  # Node.js + Express + Socket.io backend
│   ├── .env                 # Pre-configured for XAMPP MySQL (root / no password)
│   └── src/
│       ├── config/          # Environment config
│       ├── db/              # MySQL pool, schema.mysql.sql, and seed.js
│       ├── middleware/      # JWT auth, RBAC, Multer file uploads
│       ├── routes/          # REST API endpoints
│       └── utils/           # Progress, budget alerts & activity helpers
└── package.json             # Root scripts
```

## Quick Start with XAMPP MySQL

### 1. Start MySQL in XAMPP
Open **XAMPP Control Panel** and click **Start** next to **MySQL** (default: `127.0.0.1:3306`, user `root`, empty password).
- The backend **automatically creates** the `worksphere` database, tables (`schema.mysql.sql`), and demo data (`seed.js`) on first startup!
- *(Optional)* You can also import `server/src/db/schema.mysql.sql` manually via **phpMyAdmin** (`http://localhost/phpmyadmin`).

### 2. Install Dependencies (first time only)
```bash
npm --prefix server install
npm --prefix client install
```

### 3. Run the App
```bash
# Terminal 1 - Backend API & Socket.io (http://localhost:5000)
npm run dev:server

# Terminal 2 - React Frontend (http://localhost:5173)
npm run dev:client
```

## Demo Accounts (Password: `Password123!`)
- **Super Admin**: `superadmin@worksphere.io`
- **Admin / Manager**: `manager@worksphere.io`
- **Team Member**: `alex@worksphere.io`
- **Client**: `client@acmecorp.com`
