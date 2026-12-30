# Deploy Tortfolio on Railway

This app is one Node.js service: TanStack Start frontend and `/api` backend together. SQLite stays on a Railway volume. Uploaded files stay in the existing SQLite `files` table. Email uses the Gmail API over HTTPS.

Do not commit `.env`, `.data/`, SQLite files, or OAuth tokens.

## 1. Create the Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project, for example `Tortfolio Mail`.
3. Select that project.

## 2. Enable the Gmail API

1. Go to **APIs & Services → Library**.
2. Search for **Gmail API**.
3. Click **Enable**.

## 3. Configure the OAuth consent screen

1. Go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Branding / Audience**).
2. Choose **External**.
3. Fill in the app name (`Tortfolio`), support email, and developer contact.
4. Add only this scope: `https://www.googleapis.com/auth/gmail.send`.
5. Add the Gmail account that will send mail as a test user if the app is still in Testing.

### Avoid the seven-day refresh-token expiry

While the OAuth app is **Testing**, Google expires refresh tokens after seven days. Magic-link and publish email then stop until you generate a new token.

To keep the refresh token valid:

1. Finish the consent-screen details.
2. Click **Publish app** so the publishing status is **In production**.
3. `gmail.send` is a sensitive scope. Google may show an unverified-app warning until you complete verification. For a single sending account that you control, you can continue through that warning. Publishing to **In production** is what stops the seven-day Testing expiry.

If you later revoke the app at [Google Account permissions](https://myaccount.google.com/permissions), generate a new refresh token.

## 4. Create OAuth credentials

1. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type: **Web application**.
3. Name: `Tortfolio local OAuth`.
4. Authorised redirect URI:

   `http://127.0.0.1:53682/oauth2callback`

5. Create the client and copy the client ID and client secret. Store them only in local `.env` or Railway variables.

## 5. Generate the refresh token

On your machine, in the project directory:

1. Copy `.env.example` to `.env` if you have not already.
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.
3. Run:

   ```sh
   bun run gmail:oauth
   ```

   or `npm run gmail:oauth`.

4. Open the printed Google URL, sign in as the sending Gmail account, and approve send-only access.
5. The script writes the refresh token to `.data/gmail-refresh-token.local.txt` (git-ignored). Copy that value into Railway as `GOOGLE_REFRESH_TOKEN`. Do not commit the file.

The script requests offline access and `prompt=consent` so Google returns a refresh token. The official Google client later exchanges that refresh token for short-lived access tokens automatically.

## 6. Create the Railway project

1. Open [Railway](https://railway.com/) and create a project.
2. Stay on the Free plan for the first deploy if you want. Upgrade later from the Railway billing page; the volume and variables stay in place.

## 7. Connect the GitHub repository

1. In the Railway project, choose **Deploy from GitHub repo**.
2. Select this repository and the branch you want Railway to build (`main` unless you choose another).
3. Railway will detect a Node app from `package.json`. Confirm:

   - Build command: `bun run build` (or `npm run build`)
   - Start command: `bun run start` (or `npm run start`)
   - Node version: `22` from `.node-version` (`node:sqlite` needs Node 22.13+)

The production server listens on Railway's `PORT` and binds `0.0.0.0`.

## 8. Configure persistent storage

1. Open the service → **Volumes**.
2. Add a volume mounted at `/data`.
3. Do not mount the volume over the application source directory.

SQLite files (`tortfolio.sqlite`, plus WAL/SHM files) live on that volume. Redeploys replace the container, not `/data`.

## 9. Add Railway environment variables

Set these on the service. Use your real values. Do not put them in the repository.

| Variable | Value |
| --- | --- |
| `APP_BASE_URL` | Set after the public URL exists, for example `https://your-app.up.railway.app` |
| `TORTFOLIO_DB_PATH` | `/data/tortfolio.sqlite` |
| `TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD` | A strong first password for `dana@camg.example` on an empty database |
| `GOOGLE_CLIENT_ID` | OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret |
| `GOOGLE_REFRESH_TOKEN` | Token from `gmail:oauth` |
| `GMAIL_USER` | The Gmail address that authorized the token |
| `EMAIL_FROM` | Optional, for example `Tortfolio <you@gmail.com>` |

Railway injects `PORT`. The start script sets `HOST=0.0.0.0` when it is unset.

Optional health check in the service settings: path `/health`. Any `2xx` response is healthy. `/health` opens SQLite and returns `{"ok":true}` when the database is available.

## 10. Generate the public URL

1. Open the service → **Settings → Networking**.
2. Click **Generate domain**.
3. Copy the `https://….up.railway.app` URL.

## 11. Set `APP_BASE_URL`

1. Set `APP_BASE_URL` to that public URL, with no trailing slash.
2. Redeploy if Railway does not restart automatically after the variable change.

Magic links, password-reset links, publish links, and the Claude MCP connector URL use `APP_BASE_URL`. If it is missing, the server falls back to the request origin, which is less reliable behind a proxy.

Claude custom connectors use `https://your-app.up.railway.app/mcp`. After deploy, confirm `GET /.well-known/oauth-protected-resource` returns that same `/mcp` URL as `resource`. No extra Railway service or paid add-on is required.

## 12. Verify deployment and email

1. Open `https://your-app.up.railway.app/health` and confirm `{"ok":true}`.
2. Open the site, sign in as the Super Admin, complete MFA, and change the bootstrap password.
3. Confirm users, models, and permissions behave as they do locally.
4. Request a magic link for an active external contact and confirm the Gmail message arrives.
5. Publish a model, send the publish email, and open the link.
6. Restart or redeploy the service and confirm the same users, sessions data, files, MFA setup, and magic-link records are still there.
7. In Claude, add a custom connector for `https://your-app.up.railway.app/mcp`, sign in as a user with MCP Access, and confirm the connection.

The first start of an empty `/data/tortfolio.sqlite` seeds the database. Later starts keep existing rows.

## 13. Back up the SQLite database

The live file is `/data/tortfolio.sqlite` on the volume. Also keep the `-wal` and `-shm` files if they exist, or stop writes first.

Options:

1. Railway volume backups, if your plan includes them: create a backup before risky changes.
2. Copy the file off the volume with the Railway CLI while the service is idle, for example by downloading `/data/tortfolio.sqlite` to a local encrypted disk.
3. Keep at least one offline copy before upgrading plans or changing variables that affect storage.

Restore by putting the backup file back at `/data/tortfolio.sqlite` with the service stopped, then starting it again. Do not point `TORTFOLIO_DB_PATH` at a new empty file unless you intend to seed a fresh database.

## 14. Upgrade the Railway plan later without losing data

1. Back up `/data/tortfolio.sqlite` first.
2. Upgrade the workspace or service plan in Railway billing.
3. Leave the same volume mounted at `/data`.
4. Leave `TORTFOLIO_DB_PATH=/data/tortfolio.sqlite`.
5. Redeploy if Railway asks you to. The new plan uses the existing volume; it does not recreate the database.

Free-plan limits (sleep, smaller volume, blocked SMTP) do not require a database or email-architecture change when you upgrade. Gmail API over HTTPS continues to work on paid plans.

## Local production check

```sh
bun run build
set TORTFOLIO_DB_PATH=.data/tortfolio.sqlite
bun run start
```

Then open `http://localhost:3000/health`. Local `bun run dev` is unchanged and still uses the Vite dev server.
