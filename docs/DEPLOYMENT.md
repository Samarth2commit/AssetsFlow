# Put AssetFlow Online

Three free services work together. People only ever see the Vercel address.

| Part | Service | Folder |
|---|---|---|
| Database | [Neon](https://neon.com) | none |
| API | [Render](https://render.com) | `server` |
| Web app | [Vercel](https://vercel.com) | `client` |

Do them in this order, because each one needs an address from the one before. Never put real passwords or secrets in the repository.

## 1. Neon (Database)

1. Create a project named `assetflow`, in the **Singapore** region if it is offered.
2. Open **Connect** and turn **Connection pooling off**.
3. Copy the connection string. If it ends with `&channel_binding=require`, remove that part. Add `&connect_timeout=30` to the end.

It should look like `postgresql://name:password@ep-something.neon.tech/neondb?sslmode=require&connect_timeout=30`, without `-pooler` in it.

## 2. Render (API)

Choose **New**, then **Web Service**, and connect the `AssetsFlow` repository.

| Field | Value |
|---|---|
| Name | `assetsflow-api` |
| Language | Node |
| Branch | `main` |
| Region | Singapore, or the one closest to the database |
| Root Directory | `server` |
| Build Command | `npm run build:live` |
| Start Command | `npm start` |
| Instance Type | Free |
| Health Check Path | `/health` |

Environment variables:

| Name | Value |
|---|---|
| `NODE_VERSION` | `22` |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The Neon connection string from step 1 |
| `JWT_ACCESS_SECRET` | A long random value (use **Generate**) |
| `JWT_REFRESH_SECRET` | A different long random value (use **Generate**) |
| `JWT_ACCESS_EXPIRY` | `15m` |
| `JWT_REFRESH_EXPIRY` | `7d` |
| `TRUST_PROXY` | `1` |
| `CORS_ORIGIN` | `https://assetsflow.vercel.app`, corrected in step 4 |
| `ADMIN_EMAIL` | Your email, for your own Admin account |
| `ADMIN_PASSWORD` | A new password of at least 12 characters |
| `DEMO_PASSWORD` | Optional. At least 12 characters. Fills an empty site with a year of sample data |
| `SIGNUP_OPEN` | Optional. `false` stops new accounts |
| `SIGNUPS_PER_DAY` | Optional. The most new accounts in 24 hours, 50 if left out |

Do not set `PORT`. Render sets it.

The build command installs the packages, updates the database and creates your Admin account. When it finishes, open `https://assetsflow-api.onrender.com/health`. It should say the server is healthy.

**If Render gave you a different address**, change it in both places in `client/vercel.json`, then commit and push.

## 3. Vercel (Web App)

Choose **Add New**, then **Project**, and import the `AssetsFlow` repository.

| Field | Value |
|---|---|
| Framework Preset | Vite |
| Root Directory | `client` |
| Build Command | `npm run build` (the default) |
| Output Directory | `dist` (the default) |
| Install Command | the default |

One environment variable:

| Name | Value |
|---|---|
| `VITE_SOCKET_URL` | `https://assetsflow-api.onrender.com` (your Render address) |

Leave `VITE_API_URL` out. Vercel passes `/api` on to Render, which keeps the login cookie on one address.

## 4. Connect Them

Copy the address Vercel gave you. In Render, set `CORS_ORIGIN` to exactly that, starting with `https://` and with **no slash at the end**. Save, and Render restarts.

## 5. Check It

1. Open the Vercel address and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
2. Reload the page. You should still be signed in.
3. Add a photo to an asset and reload. It should still be there.
4. Open the site on a phone and scan a label.
5. In Render, delete `ADMIN_PASSWORD`. It is not needed once the account exists.

With `DEMO_PASSWORD` set, sample people sign in with that password, for example `assetmanager@assetflow.com` or `ananya.iyer@example.com`. Every sample person shares it, so give it only to people who may see and change everything in the sample company. The sample Admin account cannot be used.

## Good to Know

- The API sleeps after 15 minutes without visitors and takes about a minute to wake. Open the site two minutes before a demo.
- While it sleeps, booking reminders are not sent. Overdue checks and planned service catch up when it wakes.
- Anyone with the address can sign up, up to 50 people a day. New accounts are Employees and see only what an Employee may see. Set `SIGNUP_OPEN` to `false` to stop new accounts.
- Signing out ends that person's sessions on every device, so people sharing a sample account sign each other out.
- Photos count towards the database's 1 GB.
- No email is sent yet, so nobody can reset a forgotten password on the live site.
- Every push to `main` updates both Render and Vercel.
- Vercel's free plan is for personal, non-commercial use.

## If Something Fails

| What you see | What to check |
|---|---|
| Render build: `DATABASE_URL` or `P1001` error | The connection string was copied whole, and has no `-pooler` |
| Render build: `Live setup failed` | The message says which password is too short or public |
| The page opens but sign-in fails | The address in `client/vercel.json` matches Render, and `/health` answers |
| No live alerts | `CORS_ORIGIN` has no slash at the end, and `VITE_SOCKET_URL` is the Render address. Redeploy on Vercel after changing it |
