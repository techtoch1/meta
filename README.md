# Meta Access Guide

A step-by-step web guide that helps non-technical clients recover access to their Facebook and Instagram business Pages, verify their business, and check their accounts are safe. English only. No login, no database, no Meta connection. Progress is saved in the visitor's own browser.

## Edit and run

The page is `src/guide.html`. `npm run build` embeds the logos and writes `guide.html`, which is what the server sends. Commit both.

```bash
npm run build
PORT=3000 npm start
```

## Deploy (GitHub Actions to an SSH server)

Pushing to `main` copies `guide.html`, `package.json` and `server/` to the server with rsync and restarts the `aligned-checklist` service. Running it by hand is also possible from the Actions tab.

Repository secrets: `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY` (private key), `DEPLOY_PATH`, `APP_PORT` (must match `PORT` on the server). The workflow trusts the server only if its ED25519 key matches the fingerprint pinned in `.github/workflows/deploy.yml`; update that value if the server's host key changes.

One-time server setup: `deploy/setup.sh` creates the `deploy` user, the folder, the systemd service and a restart-only sudo rule. Put `PORT=<free port>` in `/etc/aligned-checklist.env`, then point your web server (nginx with certbot HTTPS) at that port.
