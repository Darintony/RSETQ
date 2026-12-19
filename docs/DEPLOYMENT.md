# RSETQ Deployment Guide (Vercel + Render + Supabase)

The React frontend is hosted on Vercel, the FastAPI API runs as an always-on Render web service, and PostgreSQL is hosted by Supabase. Render's persistent disk stores encrypted document uploads across deploys and restarts; the Blueprint provisions a paid web service and a 1 GB disk, which may incur charges.

## 1. Create the Supabase database

1. Create a Supabase project and wait for it to finish provisioning.
2. In **Project Settings → Database**, copy the direct connection string. Use the SQLAlchemy/psycopg URL form:
   `postgresql+psycopg://<user>:<password>@<host>:5432/<dbname>?sslmode=require`
3. Keep the URL private. Do not commit it to GitHub.

FastAPI creates the tables and seeds demonstration data on first startup; applying `database/schema.sql` is not required.

## 2. Deploy the API on Render

1. In Render, choose **New → Blueprint** and connect the `Darintony/RSETQ` GitHub repository. Select the `master` branch and approve the `render.yaml` Blueprint.
2. Set the Blueprint's `DATABASE_URL` to the Supabase connection string.
3. Set `DOCUMENT_ENCRYPTION_KEY_B64` to a base64-encoded key made from exactly 32 cryptographically random bytes. For example, with Python:
   ```bash
   python -c "import os,base64; print(base64.b64encode(os.urandom(32)).decode())"
   ```
   Save this key securely. Losing or changing it makes previously stored documents unreadable.
4. Leave `CORS_ORIGINS` and `FRONTEND_URL` for now; set them after Vercel provides the frontend URL.
5. After deployment, verify `https://<your-render-service>.onrender.com/health` returns `{"status":"ok"}`.

The Blueprint generates `SECRET_KEY` and mounts a persistent disk at the backend's storage directory. Do not remove the disk or change the encryption key after users have uploaded documents.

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
