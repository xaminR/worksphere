# WorkSphere — Centralized CRM & Project Management Platform

WorkSphere is a full-stack three-tier CRM, Project Management, Financial Analytics, and Client Portal platform built with **React.js**, **Node.js + Express.js**, **Socket.io**, **Tailwind CSS**, and **MySQL** (with a zero-config `node:sqlite` local fallback for instant development and testing).

## Key Features
- **Authentication & RBAC**: JWT + Refresh Tokens, bcrypt password hashing, password reset, and 4 primary roles (`Super Admin`, `Admin / Manager`, `Team Member`, `Client`) with configurable permission matrices and audit logs.
- **CRM & Lead Management**: Lead CRUD, search & multi-filter, drag-and-drop Kanban sales pipeline (`@dnd-kit`), CSV/XLSX/XLS import with preview, column mapping, validation & duplicate detection, CSV/XLSX export, and one-click lead-to-client/project conversion retaining full lead history.
- **Teams & Employees**: Team creation, leader assignment, employee workload metrics (assigned projects, pending/completed/overdue tasks), and non-destructive account deactivation.
- **Projects, Tasks & Drag-and-Drop Timeline**: Client-linked projects, automatic progress calculation, task Kanban board, task dependencies with prerequisite warnings, interactive Gantt timeline (Daily/Weekly/Monthly/Quarterly) with drag-and-drop rescheduling, milestones, and file sharing.
- **Budgets, Expenses & Financial Analytics**: 6-category project budget planning, expense tracking with receipt uploads and 75%/90%/100% threshold alerts, invoices & payments, net profit & outstanding calculations, Recharts analytics, and CSV/XLSX/PDF report exports.
- **Client Portal & Real-time Chat**: Strict client data isolation, milestone approvals & revision requests, and real-time Socket.io project chat with separated **Internal Team** and **Client Visible** channels.

## Quick Start

### 1. Install Dependencies
```bash
npm --prefix server install
npm --prefix client install
```

### 2. Configure Database
- **Local Zero-Config (default)**: Uses Node's built-in `node:sqlite` at `server/data/worksphere.db`.
- **MySQL 8+**:
  1. Run `server/src/db/schema.mysql.sql` against your MySQL database.
  2. Copy `server/.env.example` to `server/.env` and set `DB_DIALECT=mysql` along with `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.

### 3. Run Development Servers
```bash
# Terminal 1 - Backend API & Socket.io (port 5000)
npm run dev:server

# Terminal 2 - React Frontend (port 5173)
npm run dev:client
```

### 4. Run Automated Tests
```bash
npm run test:server
```

## Demo Accounts (Password: `Password123!`)
- **Super Admin**: `superadmin@worksphere.io`
- **Admin / Manager**: `manager@worksphere.io`
- **Team Member**: `alex@worksphere.io`
- **Client**: `client@acmecorp.com`
