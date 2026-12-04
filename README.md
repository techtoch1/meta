# Aligned Access Portal

A team portal for tracking each client's Meta access and verification, plus a public step-by-step guide clients can follow themselves.

- **`/`** is the team portal. Sign-in required. Team members create clients, record assets and IDs, track access recovery (steps, documents, ticket log), verification, a health check, and notes. Admins manage the team.
- **`/guide`** is the public, plain-language guide for clients. No login.

No packages to install. It needs Node 22 or newer (uses the built-in SQLite). Data lives in one file, `data.db`.

## Run it locally

```bash
PASSWORD='choose-a-long-password' node server/cli.js add-user you@company.com "Your Name" admin
PORT=3000 npm start      # then open http://localhost:3000
npm test
```

Create more team members from the portal's Team page. Forgot a password: `PASSWORD=... node server/cli.js set-password you@company.com`.

## Edit the client guide

`src/guide.html` is the source. `npm run build` embeds the logos and writes `guide.html`. Commit both.

## Deploy (GitHub Actions to an SSH server)

Pushing to `main` runs the tests, copies `guide.html`, `package.json`, `server/` and `public/` to the server and restarts the `aligned-checklist` service. Repository secrets: `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY`, `DEPLOY_PATH`, `APP_PORT`. The deploy trusts the server only if its ED25519 key matches the fingerprint pinned in `.github/workflows/deploy.yml`.

Server (one time): `deploy/setup.sh`, then `PORT=<free port>` in `/etc/aligned-checklist.env`, and a web server (nginx with HTTPS) proxying to that port with `X-Forwarded-Proto` set. HTTPS is required because the session cookie is marked Secure when that header says https.

Back up `/var/lib/aligned-checklist/data.db` (it also has `-wal` and `-shm` files next to it while running). Example: `sqlite3 data.db ".backup backup.db"` or copy all three files while the service is stopped.

## Security notes

- Passwords are hashed with scrypt. Minimum 10 characters. Five wrong attempts lock that email and address for 15 minutes.
- Sessions last 12 hours, are stored hashed, and end on sign-out, deactivation or password change.
- The session cookie is HttpOnly and SameSite=Strict. Changes need a custom header and a same-origin request.
- The portal sends a strict Content-Security-Policy. All content is escaped before display.
- Team members can see and edit every client. Only admins manage the team.
