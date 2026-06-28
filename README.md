# Lead Distribution Platform — Backend

Express + TypeScript + Prisma (MySQL). Internal API consumed by the Next.js
frontend. Binds to `127.0.0.1` so it is **not** publicly exposed.

## Requirements
- Node.js 20.x (>= 18.18)
- MySQL 8 (provided on the VPS; Docker locally)

## Setup (local)
```bash
# 1. Local MySQL (Docker) — these are LOCAL-ONLY throwaway values; pick your own
docker run -d --name quartz-mysql \
  -e MYSQL_ROOT_PASSWORD=<root-pw> \
  -e MYSQL_DATABASE=quartz_db -e MYSQL_USER=quartz_db -e MYSQL_PASSWORD=<db-pw> \
  -p 3306:3306 mysql:8.0

# 2. Configure env (put the same <db-pw> in DATABASE_URL; never commit the real .env)
cp .env.example .env        # adjust DATABASE_URL / secrets

# 3. Install + database
npm ci
npx prisma migrate dev      # creates tables (dev: needs CREATE DATABASE for shadow DB)
npm run seed                # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD

# 4. Run
npm run dev                 # http://127.0.0.1:8021
```

## Environment variables
| Var | Purpose |
|-----|---------|
| `DATABASE_URL` | MySQL connection. URL-encode `@` in the password as `%40`. |
| `HOST` / `PORT` | Bind address (keep `127.0.0.1` / `8021`). |
| `JWT_SECRET` | Signs the session JWT. |
| `INTERNAL_API_KEY` | Shared secret; the frontend sends it on the internal `/public` submit route. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seeded admin login. |

## API
| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/health` | no | liveness |
| POST | `/auth/check` | no | verify credentials → returns a JWT to the frontend |
| GET | `/me` | Bearer | session check |
| GET/POST | `/brokers` | Bearer | list / create broker |
| GET/PUT/DELETE | `/brokers/:id` | Bearer | read / update / delete |
| GET | `/brokers/:id/leads` | Bearer | broker leads view (§13) |
| GET/POST | `/form` | Bearer | get / create the single form (guarded) |
| GET | `/distribution` | Bearer | detail: distribution + brokers + all leads |
| POST | `/distribution` | Bearer | create the single distribution (auto-links form) |
| PATCH | `/distribution/brokers/:id` | Bearer | set a broker's percentage / active-in-dist |
| GET | `/leads` | Bearer | all leads |
| POST | `/leads/:id/assign` | Bearer | manual assign an unsent lead |
| GET | `/public/forms/:slug` | internal key | look up a public form |
| POST | `/public/forms/:slug/submit` | internal key | submit a lead (runs distribution) |

The admin routes are never called by the browser directly — the frontend holds
the session cookie and forwards the JWT as `Authorization: Bearer <jwt>`. The
`/public` routes are guarded by the shared `INTERNAL_API_KEY` so only the
frontend may submit a forwarded visitor IP.

## Distribution logic (the graded core)
- `src/lib/distribution.ts` — pure deficit/selection engine (unit-tested against
  the spec's worked example: A=+1.5 wins).
- `src/services/leadIntake.ts` — the §10 workflow: save → duplicate check →
  eligibility (active, in-distribution, **percentage > 0**, open in its timezone,
  under daily cap) → highest-deficit selection → assign / unsent / duplicate /
  failed. `totalSentToday` is summed over participating brokers, each in its own
  timezone.

## Tests
```bash
npm test     # vitest: distribution engine + timezone/open-hours helpers
```

## Deployment notes (VPS)
- The provided MySQL user cannot create the shadow DB, so on the VPS use
  `npx prisma migrate deploy` (applies committed migrations, no shadow DB).
- Run under PM2: `pm2 start dist/index.js --name lead-backend`.

## Build
```bash
npm run build    # prisma generate + tsc -> dist/
npm start        # node dist/index.js
```
