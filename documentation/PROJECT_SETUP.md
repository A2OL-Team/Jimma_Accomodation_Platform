# Jimma Accommodation Reservation Platform - Project Setup Guide

Welcome to the **Jimma Accommodation Reservation Platform**! This document provides instructions for environment setup, architecture overview, installation, and development startup.

---

## 1. Technology Stack

### Frontend
- **Framework:** [Next.js](https://nextjs.org/) (App Router)
- **Language:** TypeScript
- **Styling:** [Tailwind CSS](https://tailwindcss.com/)
- **Package Manager:** npm

### Backend
- **Runtime:** Node.js (v26+ LTS compatible)
- **Framework:** Express.js
- **Language:** TypeScript
- **ORM:** [Prisma ORM](https://www.prisma.io/)
- **Database:** MySQL 8.0
- **Package Manager:** npm

---

## 2. Project Structure

```
Jimma_Accommodation_Platform/
├── .git/
├── .gitignore
├── documentation/
│   └── PROJECT_SETUP.md
├── frontend/
│   ├── src/
│   │   └── app/
│   │       ├── layout.tsx
│   │       ├── page.tsx
│   │       └── globals.css
│   ├── public/
│   ├── package.json
│   ├── tsconfig.json
│   ├── tailwind.config.ts / postcss.config.mjs
│   └── next.config.ts
└── backend/
    ├── src/
    │   └── index.ts
    ├── prisma/
    │   └── schema.prisma
    ├── .env.example
    ├── .env
    ├── .gitignore
    ├── tsconfig.json
    └── package.json
```

---

## 3. Environment Configuration

### Backend Environment Variables
Create or verify `backend/.env` based on `backend/.env.example`:

```env
PORT=5000
NODE_ENV=development
DATABASE_URL="mysql://<DB_USER>:<DB_PASSWORD>@localhost:3306/<DB_NAME>"
```

> **Security Note:** Never commit `.env` containing sensitive credentials to Git.

---

## 4. Installation Commands

### Frontend Installation
From the project root:
```bash
cd frontend
npm install
```

### Backend Installation
From the project root:
```bash
cd backend
npm install
```

---

## 5. Prisma ORM Workflow

### Generate Prisma Client
```bash
cd backend
npx prisma generate
```

### Validate Schema
```bash
cd backend
npx prisma validate
```

> **Notice:** Destructive database migrations or production database creations are planned carefully and require explicit confirmation.

---

## 6. Development Startup Commands

### Start Backend API Server
```bash
cd backend
npm run dev
```
- API Health Check endpoint: `http://localhost:5000/api/health`

### Start Frontend Next.js Server
```bash
cd frontend
npm run dev
```
- Frontend application will be available at: `http://localhost:3000`
