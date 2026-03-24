# CyberAnnotate

Cloud-based social annotation platform for higher education. Built for the University of Washington (RFP #1084381).

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Redux Toolkit
- **Backend:** NestJS, TypeScript, Prisma, PostgreSQL 16
- **Cache:** Redis 7
- **Search:** OpenSearch
- **Infrastructure:** AWS (ECS Fargate, S3, CloudFront, RDS)

## Prerequisites

- [Node.js 20+](https://nodejs.org/)
- [Docker](https://www.docker.com/) and Docker Compose
- npm 10+

## Getting Started

### 1. Clone and install dependencies

```bash
git clone <repository-url>
cd CyberAnnotate
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env
```

Edit `.env` with your local configuration. The defaults work with the Docker Compose setup.

### 3. Start infrastructure services

```bash
docker compose up -d
```

This starts:
- **PostgreSQL 16** on port 5432
- **Redis 7** on port 6379
- **OpenSearch** on port 9200

### 4. Set up the database

```bash
npm run db:generate    # Generate Prisma client
npm run db:push        # Push schema to database
```

### 5. Start development servers

```bash
# Terminal 1 — Backend (port 3000)
npm run dev:backend

# Terminal 2 — Frontend (port 5173)
npm run dev:frontend
```

The frontend proxies API requests to the backend automatically.

## Project Structure

```
CyberAnnotate/
├── packages/
│   ├── frontend/          # React 18 + Vite + Tailwind
│   │   ├── src/
│   │   │   ├── components/ui/   # shadcn/ui components
│   │   │   ├── hooks/
│   │   │   ├── pages/
│   │   │   ├── store/           # Redux Toolkit store
│   │   │   ├── lib/
│   │   │   ├── App.tsx
│   │   │   └── main.tsx
│   │   ├── index.html
│   │   ├── tailwind.config.ts
│   │   └── vite.config.ts
│   └── backend/           # NestJS + Prisma
│       ├── src/
│       │   ├── prisma/          # Prisma module & service
│       │   ├── app.module.ts
│       │   ├── health.controller.ts
│       │   └── main.ts
│       ├── prisma/
│       │   └── schema.prisma    # Database schema (PRD Section 12)
│       └── nest-cli.json
├── docker-compose.yml     # PostgreSQL 16, Redis 7, OpenSearch
├── .env.example           # Environment template (PRD Section 19.1)
├── tsconfig.base.json     # Shared TypeScript config
├── eslint.config.mjs      # Shared ESLint config
├── .prettierrc            # Shared Prettier config
└── package.json           # Monorepo root (npm workspaces)
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev:frontend` | Start frontend dev server (port 5173) |
| `npm run dev:backend` | Start backend dev server (port 3000) |
| `npm run build:frontend` | Build frontend for production |
| `npm run build:backend` | Build backend for production |
| `npm run lint` | Run ESLint across all packages |
| `npm run format` | Format code with Prettier |
| `npm run test:frontend` | Run frontend tests (Vitest) |
| `npm run test:backend` | Run backend tests (Jest) |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Run Prisma migrations |
| `npm run db:push` | Push Prisma schema to database |
| `npm run docker:up` | Start Docker services |
| `npm run docker:down` | Stop Docker services |

## Database Schema

The Prisma schema (`packages/backend/prisma/schema.prisma`) implements the full data model from PRD Section 12, including:

- **institutions** — University/institution configuration
- **users** — Synced from Canvas via LTI/NRPS
- **courses** — Synced from Canvas
- **enrollments** — Course enrollments with roles (instructor, TA, student, observer)
- **documents** — Content to annotate (PDF, HTML, URL, text, audio, video)
- **assignments** — LTI-linked annotation assignments
- **annotations** — Core annotation entity with threading, layers, and anchoring
- **annotation_mentions** — @mention tags
- **grades** — Synced to Canvas via AGS
- **notifications** — In-app and email notifications
- **audit_logs** — Comprehensive audit trail

## API Documentation

When the backend is running, Swagger docs are available at:
```
http://localhost:3000/api/docs
```
