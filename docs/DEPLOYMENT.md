# RSETQ Deployment & GitHub Guide

## 1. Push to GitHub

1. Create an empty repository named `RSETQ` on GitHub (do **not** initialize with README/license since they already exist locally).
2. From `d:\sih\RSETQ`, run:
   ```bash
   git remote add origin https://github.com/<your-username>/RSETQ.git
   git branch -M main
   git push -u origin main
   ```

## 2. Database Setup (Managed PostgreSQL — Supabase or Neon)

1. Create a PostgreSQL project on Supabase or Neon.
2. Copy the PostgreSQL connection string and format it for SQLAlchemy psycopg v3:
   `postgresql+psycopg://<user>:<password>@<host>:5432/<dbname>?sslmode=require`
3. Optionally apply `database/schema.sql` directly or let FastAPI lifespan (`Base.metadata.create_all`) + `alembic` initialize tables automatically on first boot.

## 3. Deploy Backend (Render)

1. Push `RSETQ` to GitHub.
2. On Render, select **New → Blueprint** (uses `render.yaml`) or **New → Web Service** with root directory `backend`.
3. Configure environment variables:
   - `APP_ENV=production`
   - `SECRET_KEY=<32+ char random secret>`
   - `DOCUMENT_ENCRYPTION_KEY_B64=<base64 of 32 random bytes>` (generate via `python -c "import os,base64; print(base64.b64encode(os.urandom(32)).decode())"`)
   - `DATABASE_URL=<PostgreSQL URL from Step 2>`
   - `FRONTEND_URL=https://<your-vercel-app>.vercel.app`
   - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
4. Verify `https://<your-render-service>.onrender.com/health` returns `{"status":"ok"}`.

## 4. Deploy Frontend (Vercel)

1. On Vercel, import the `RSETQ` GitHub repository and set **Root Directory** to `frontend`.
2. Add Environment Variables:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
   - `VITE_WS_BASE_URL=wss://<your-render-service>.onrender.com/api/v1/ws`
3. Deploy (`frontend/vercel.json` handles React Router SPA rewrites).

## 5. Post-Deployment Verification Checklist

- [ ] `GET /health` responds `200 OK`.
- [ ] Demo accounts (`arjun.cs26@rset.ac.in`, `staff@campusprint.demo`, `admin@rsetq.demo`) sign in successfully.
- [ ] PDF upload encrypts and previews via PDF.js without CORS errors.
- [ ] WebSockets connect over `wss://` for real-time queue updates.
- [ ] QR pickup verification marks order collected and blocks replay.
