# FlyNotes — Deploy Guide

FlyNotes is a real-time messaging app: **Global chat**, **friends**, **direct messages**, and **groups**.
Built with Next.js 16, Prisma, NextAuth (email/password + Google OAuth), and a Socket.io mini-service for real-time delivery.

---

## Architecture (two pieces)

| Piece | Tech | Hosts on |
|---|---|---|
| **Web app** (UI + REST API + auth) | Next.js 16 | Netlify (serverless) |
| **Chat service** (real-time socket.io) | Bun + Socket.io | Render / Railway / Fly.io (always-on) |

The web app is serverless-friendly. The chat service needs a persistent process (it holds WebSocket connections), so it runs separately. Both share the same database.

---

## Step 1 — Push to GitHub

```bash
cd flynotes
npm install
git init && git add -A && git commit -m "FlyNotes"
git branch -M main
git remote add origin https://github.com/<you>/flynotes.git
git push -u origin main
```

---

## Step 2 — Set up the database (Supabase)

1. Create a project at **supabase.com**.
2. Go to **Project Settings → Database → Connection string** and copy the **Direct connection** (URI) string (the one without `?pgbouncer=true`).
3. Open `prisma/schema.prisma` and change the datasource provider from `"sqlite"` to `"postgresql"`:
   ```prisma
   datasource db {
     provider = "postgresql"        // ← was "sqlite"
     url      = env("DATABASE_URL")
   }
   ```
   (The models are identical for both databases — only this one line changes.)
4. Create the tables:
   ```bash
   npm install
   npx prisma db push
   ```
5. (Optional) Seed demo data:
   ```bash
   npm run db:seed    # or: npx tsx scripts/seed.ts
   ```
   Demo login: `skyler@flynotes.app` / `password123`

---

## Step 3 — Get Google OAuth credentials (optional)

Skip this if you only want email/password login.

1. **Google Cloud Console** → APIs & Services → Credentials → **Create Credentials → OAuth client ID** → Web application.
2. Under **Authorized redirect URIs**, add:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-netlify-app>.netlify.app/api/auth/callback/google`
3. Copy the **Client ID** and **Client Secret**.

---

## Step 4 — Deploy the web app to Netlify

1. **netlify.com** → Add new site → Import from GitHub → pick `flynotes`.
2. Build settings are auto-detected (Next.js). Set these **environment variables**:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | `postgresql://...` (your Supabase connection string) |
   | `NEXTAUTH_SECRET` | run `openssl rand -base64 32` locally, paste the output |
   | `NEXTAUTH_URL` | `https://<your-app>.netlify.app` |
   | `GOOGLE_CLIENT_ID` | (from Step 3, or leave empty) |
   | `GOOGLE_CLIENT_SECRET` | (from Step 3, or leave empty) |
   | `NEXT_PUBLIC_SOCKET_URL` | `https://<your-chat-service>.onrender.com` (set in Step 5, then redeploy) |

3. Deploy. ✅

> **Note:** the Prisma client must be generated during the build. Netlify's Next.js runtime handles this automatically if `@prisma/client` is in `package.json` (it is). If you hit a "Prisma Client not found" error, add a build command: `npx prisma generate && next build`.

---

## Step 5 — Deploy the chat service to Render

The chat service is in `mini-services/chat-service/`. It's a tiny Bun + Socket.io server.

### Option A — Render (recommended, free tier)

1. **render.com** → New → **Web Service** → connect your GitHub repo.
2. Settings:
   - **Root Directory:** `mini-services/chat-service`
   - **Runtime:** Bun (or Node if Bun unavailable — see note below)
   - **Build Command:** `npm install` (and `npx prisma generate` if using a standalone schema — see note)
   - **Start Command:** `bun index.ts` (or `node index.js` after a build step)
   - **Plan:** Free
3. Environment variables:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | same Supabase connection string as the web app |
   | `CLIENT_ORIGIN` | `https://<your-app>.netlify.app` (your Netlify URL) |
   | `PORT` | (Render sets this automatically — don't set it) |

4. Deploy. You'll get a URL like `https://flynotes-chat.onrender.com`.

### Option B — Railway / Fly.io

Same idea — it's a standard long-running process. Set the same env vars. Use `bun index.ts` or `node index.js` as the start command.

### Important: standalone Prisma client

In this repo the chat-service imports Prisma from the **parent project's** `node_modules` (`../../node_modules/@prisma/client`). That works in the sandbox but **not** when deploying the `mini-services/chat-service/` folder alone. For deployment, do one of:

- **Easiest:** add `@prisma/client` and `prisma` to `mini-services/chat-service/package.json`, copy `prisma/schema.prisma` into `mini-services/chat-service/prisma/`, change the import in `index.ts` to `from "@prisma/client"`, and run `npx prisma generate` in the build step.
- **Or:** deploy the whole repo and set the service's root directory to `mini-services/chat-service` with a build command that runs `npm install && npx prisma generate` at the repo root first.

---

## Step 6 — Connect them

1. Go back to **Netlify** → Site settings → Environment variables.
2. Set `NEXT_PUBLIC_SOCKET_URL` to your Render chat-service URL (from Step 5), e.g. `https://flynotes-chat.onrender.com`.
3. Trigger a redeploy on Netlify (the `NEXT_PUBLIC_*` var is baked at build time).

---

## Step 7 — Smoke test

1. Open your Netlify URL.
2. Register two accounts (use two browsers or an incognito window).
3. Send a message in the **Global chat** from one — it should appear instantly in the other.
4. Add each other as friends (Friends → Add → search username → Add → accept on the other account).
5. Send a **direct message** — confirm real-time delivery.
6. Create a **group**, add members, chat — confirm it works.

🎉 Done!

---

## Environment variables reference

### Web app (Netlify)
| Variable | Required | Example |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql://...` (Supabase) |
| `NEXTAUTH_SECRET` | yes | (random 32+ char string) |
| `NEXTAUTH_URL` | yes | `https://your-app.netlify.app` |
| `GOOGLE_CLIENT_ID` | no | (enables Google login) |
| `GOOGLE_CLIENT_SECRET` | no | (enables Google login) |
| `NEXT_PUBLIC_SOCKET_URL` | yes (prod) | `https://flynotes-chat.onrender.com` |

### Chat service (Render)
| Variable | Required | Example |
|---|---|---|
| `DATABASE_URL` | yes | (same Supabase string as web app) |
| `CLIENT_ORIGIN` | yes (prod) | `https://your-app.netlify.app` |
| `PORT` | auto | (set by Render automatically) |

---

## Local development

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL etc.
npx prisma db push            # create tables
npm run db:seed               # optional: demo data
npm run dev                   # Next.js on :3000
```

For real-time, also run the chat service in a second terminal:
```bash
cd mini-services/chat-service
npm install
npm run dev                   # socket.io on :3003
```

---

## Troubleshooting

**"Prisma Client not found" on Netlify**
Add `npx prisma generate` to the build command, before `next build`.

**Socket messages not arriving in production**
- Check `NEXT_PUBLIC_SOCKET_URL` is set and redeployed on Netlify.
- Check `CLIENT_ORIGIN` on Render matches your Netlify URL (no trailing slash).
- Open browser devtools → Network → WS tab to see if the socket connects.
- Check Render logs for connection/auth errors.

**Google login button shows "not configured" toast**
`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` aren't set, or the redirect URI in Google Cloud Console doesn't match `NEXTAUTH_URL + /api/auth/callback/google`.

**Existing email/password user can't log in with Google**
They can — accounts with the same email are automatically linked. Make sure you added your production redirect URI to the Google Console.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start Next.js dev server (:3000) |
| `npm run lint` | Run ESLint |
| `npm run db:push` | Create/update DB tables from schema |
| `npm run db:generate` | Regenerate Prisma Client |
| `npm run db:seed` | Seed demo users + global chat messages |
