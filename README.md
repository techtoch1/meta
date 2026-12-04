# Meta Access & Account Health checklist

Aligned's client checklist as a web page, with an optional read-only Meta scan that pre-fills it.

## Run

```bash
cp .env.example .env   # fill in, then export the variables
npm run build          # rebuilds index.html from src/template.html
npm start
```

Without `META_APP_ID` and `META_APP_SECRET` the page works as a plain checklist (the Connect panel stays hidden).

## What the scan fills

| Checklist | Source (Graph API) |
|---|---|
| A inventory, B3, B1 hint | `owned_*` vs `client_*` edges on the Business Portfolio |
| B2, B4 | `business_users` (roles) |
| B5, C5 | `agencies`, `system_users` |
| C2 | `two_factor_type` |
| D1, D2 | `verification_status`, `owned_domains` |
| E3, E5 | ad account status, disable reason, funding source |
| E6, E7 | WhatsApp phone numbers: name status, status, quality rating, tier |
| E9, E10 | pixel `last_fired_time`, catalogs |

Not available through the API, so still manual: C1, C3, C4, C6, C7, B7, B8, D3, D4, D5, E1, E2, E4, E8, and all of Section F.
The scan only pre-marks checks that are still blank and writes a "Meta scan:" note. A person confirms every result.

## Meta app setup (one time, by Aligned)

1. Create a Business-type app at developers.facebook.com and add **Facebook Login for Business**.
2. Add `BASE_URL/auth/callback` as a valid OAuth redirect URI.
3. Permissions requested (all read-only): `business_management`, `ads_read`, `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `whatsapp_business_management`, `catalog_management`.
4. While the app is in development mode only people with a role on the app can log in. To scan arbitrary clients, complete **App Review / Advanced Access** for those permissions and verify Aligned's own business. Meta controls the timeline.
5. Host behind HTTPS and set `BASE_URL` to the public address.

## Security notes

- Tokens live in server memory for one hour per session, behind an HttpOnly cookie, and are never sent to the browser or written to disk.
- All Graph calls are GET and use `appsecret_proof`.
- The scan only runs for portfolios the logged-in person can see.
- The client logs in themselves. Aligned never handles passwords.
- Field and edge names follow the Graph API as of v21.0. Verify against a real portfolio before relying on them; edges that fail are listed in the scan result and leave their checks unmarked.

## Deploy from GitHub to an SSH server

Pushes to `main` run the tests, rsync `index.html`, `package.json` and `server/` to the server, and restart the service. `index.html` is committed, so run `npm run build` and commit before pushing template changes.

1. **Server (once):** install Node 22, rsync and curl. Generate a key pair for GitHub: `ssh-keygen -t ed25519 -f deploy_key -N ""`. Copy `deploy/` to the server and run `sudo bash setup.sh "$(cat deploy_key.pub)"`.
2. **Server env:** edit `/etc/aligned-checklist.env`:
   ```
   META_APP_ID=...
   META_APP_SECRET=...
   BASE_URL=https://checklist.example.com
   PORT=3217   (pick a port no other app uses)
   ```
3. **HTTPS:** put a reverse proxy in front, e.g. Caddy with `deploy/Caddyfile` (certificates are automatic). Meta requires HTTPS for the OAuth redirect.
4. **GitHub secrets** (repo Settings, Secrets and variables, Actions):

   | Secret | Value |
   |---|---|
   | `SSH_HOST` | `188.114.97.12` |
   | `SSH_USER` | `deploy` |
   | `SSH_KEY` | contents of the private `deploy_key` |
   | `SSH_KNOWN_HOSTS` | output of `ssh-keyscan -p 269 188.114.97.12` |
   | `SSH_PORT` | `269` |
   | `APP_PORT` | a free port on the server, e.g. `3217` (must match `PORT` in the env file) |
   | `DEPLOY_PATH` | `/opt/aligned-checklist` |

5. Push to `main`, or run the workflow by hand from the Actions tab. Delete `deploy_key` from your machine afterwards.

Logs on the server: `journalctl -u aligned-checklist -f`.

## Login configuration

For a Business-type app using Facebook Login for Business, create a Configuration in the Meta dashboard that lists the permissions above, and set `META_CONFIG_ID` to its ID. Without `META_CONFIG_ID` the app asks for the permissions directly (classic Facebook Login).
