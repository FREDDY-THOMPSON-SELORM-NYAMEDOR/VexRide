# Backend Deployment Guide (Render)

This backend is an Express + Socket.io API that runs on Render as a Web Service.

## Render Service Settings

- Runtime: Node
- Root Directory: `backend`
- Build Command: `npm install && npm run build`
- Start Command: `npm start`

The `build` script is a no-op for this project and exists to satisfy platforms that expect a build phase.

## Required Environment Variables

Set these in Render for the backend service:

- `NODE_ENV=production`
- `PORT=10000` (Render sets this automatically, but you can leave it visible)
- `PAYSTACK_SECRET_KEY=<your_paystack_secret_key>`
- `PAYSTACK_CALLBACK_URL=https://<your-render-service>.onrender.com/paystack/callback`
- `DATABASE_URL=<render_postgres_external_database_url>`
- `AB_USER_SYNC_URL=https://ab.vexride.app/api/integrations/vexride/users`
- `AB_USER_SYNC_SECRET=<the-64-character-secret-also-set-on-the-website-backend>`

Optional:

- `DB_SSL=true` (enabled automatically in production, but explicit is fine)

New VexRide signups are saved to PostgreSQL first and queued for profile-only mirroring
to the website. The worker retries failed website requests with exponential backoff; the
signup response does not wait for the website. The mirrored profile contains the VexRide
user ID, name, email, and phone only—never a password or password hash. Configure the
same private `AB_USER_SYNC_SECRET` value as `VEXRIDE_USER_SYNC_SECRET` on the website
backend. Existing users are not bulk-synced.

## Connecting Signups to the Website

Set the integration variables in both hosting dashboards. Do not put the real
secret in source control or send it in chat.

1. Generate a secret locally from PowerShell in either project's backend folder:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Keep the resulting 64-character value somewhere private. You will enter the
   exact same value in both dashboards.

2. In the **website backend's Vercel project settings**, add:
   - `VEXRIDE_AUTH_API_URL` = the VexRide backend's Render service URL, for
     example `https://your-vexride-api.onrender.com`. Use the API service URL,
     not `https://vexride.app`, and do not add `/auth/login`.
   - `VEXRIDE_USER_SYNC_SECRET` = the secret generated in step 1.

3. In the **VexRide backend's Render environment settings**, add:
   - `AB_USER_SYNC_URL` = `https://ab.vexride.app/api/integrations/vexride/users`
   - `AB_USER_SYNC_SECRET` = the same secret from step 1.

4. Save the settings and redeploy/restart both backend services so they load
   the new variables.

5. Test with a new VexRide signup. Confirm the signup succeeds, then sign in to
   the website using that same email and password. The website should create or
   update the MongoDB profile and open the existing website dashboard.

VexRide keeps retrying a failed profile mirror. Existing VexRide users are not
bulk-copied; signing into the website with valid VexRide credentials creates
their website profile on demand.

## Database Notes

- The backend now supports `DATABASE_URL` directly (recommended for Render Postgres).
- In production mode, Postgres SSL is enabled automatically.
- If you prefer split DB vars locally, use: `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`.

## Local Development

1. Install dependencies:

```bash
npm install
```

2. Create `backend/.env` and set local values.

3. Run locally:

```bash
npm run dev
```

## Health Check

Use this endpoint in Render health checks:

- `GET /health`

Expected response:

```json
{ "success": true, "message": "VEX backend is running" }
```
