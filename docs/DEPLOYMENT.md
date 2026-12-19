# RSETQ Deployment Guide (Vercel + Render + Supabase)

The React frontend is hosted on Vercel, the FastAPI API runs on Render, and PostgreSQL can be hosted by Supabase. For a no-cost Render API, use a Free web service with the `backend` root directory. Free instances spin down when idle, and their local filesystem is ephemeral: the SQLite database, generated development keys, and uploaded PDFs may be lost on redeploy or instance replacement. Use a managed database and persistent/object storage for data that must survive.

## 1. Optional: Create the Supabase database

1. For persistent PostgreSQL data, create a Supabase project and wait for it to finish provisioning. This step can be skipped for an ephemeral free-tier demo using SQLite.
2. In **Project Settings → Database**, copy the direct connection string. Use the SQLAlchemy/psycopg URL form:
   `postgresql+psycopg://<user>:<password>@<host>:5432/<dbname>?sslmode=require`
3. Keep the URL private. Do not commit it to GitHub.

FastAPI creates the tables and seeds demonstration data on first startup; applying `database/schema.sql` is not required.

## 2. Deploy the API on Render

1. In Render, create a **New → Web Service** and connect the `Darintony/RSETQ` GitHub repository. Select the `master` branch.
2. Set **Root Directory** to `backend`. Build from the repository's Dockerfile (`./Dockerfile`) and choose the **Free** instance type if accepting ephemeral local storage.
3. If using a production database, set `DATABASE_URL` to the Supabase connection string from Step 1. Otherwise, SQLite is used by default on the free instance and data may be lost when its filesystem resets.
4. If running with `APP_ENV=production`, set `SECRET_KEY` and `DOCUMENT_ENCRYPTION_KEY_B64`. The encryption key must be base64-encoded from exactly 32 cryptographically random bytes. For example, with Python:
   ```bash
   python -c "import os,base64; print(base64.b64encode(os.urandom(32)).decode())"
   ```
   Save this key securely. Losing or changing it makes previously stored documents unreadable. For a short-lived demo on the free instance, leave `APP_ENV` unset so the app uses development defaults.
5. Set `FRONTEND_URL=https://rsetq.vercel.app` and `CORS_ORIGINS=https://rsetq.vercel.app`.
6. After deployment, verify `https://<your-render-service>.onrender.com/health` returns `{"status":"ok"}`.

For paid production hosting, use the Render Blueprint in `render.yaml`; it generates `SECRET_KEY` and mounts a persistent disk at the backend's storage directory. Do not remove the disk or change the encryption key after users have uploaded documents.

## 3. Deploy the frontend on Vercel

1. In Vercel, import `Darintony/RSETQ` from GitHub.
2. Set **Root Directory** to `frontend`. Use the default Vite build command (`npm run build`) and output directory (`dist`).
3. Add these environment variables for Production (replace the hostname with your Render service):
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
   - `VITE_WS_BASE_URL=wss://<your-render-service>.onrender.com/api/v1/ws`
4. Deploy. `frontend/vercel.json` supplies the SPA rewrite for client-side routes.
5. Copy the deployed Vercel origin, for example `https://rsetq.vercel.app`.

## 4. Connect the API to the frontend

In the Render service's environment settings, set:

- `FRONTEND_URL=https://<your-vercel-app>.vercel.app`
- `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`

Use the exact origin with no trailing slash. If you add a custom frontend domain, include that origin in `CORS_ORIGINS` as well. Redeploy the Render service after changing environment variables.

## 5. Verify the deployment

- [ ] `GET /health` on Render returns `200 OK`.
- [ ] The Vercel site loads directly on both `/` and a nested route.
- [ ] Demo sign-in works (`arjun.cs26@rset.ac.in`, `staff@campusprint.demo`, `admin@rsetq.demo`; shared demo password: `DemoPass@2026`).
- [ ] PDF upload and preview work without CORS errors.
- [ ] WebSocket queue updates connect over `wss://`.
- [ ] QR pickup verification marks orders collected and blocks replay.

For production use, replace or disable the seeded demonstration accounts and credentials, configure the intended college email policy, and review the service's backup and retention requirements.
