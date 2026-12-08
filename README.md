# Aligned Access Portal

A team portal for tracking each client's Meta access and verification, plus a public step-by-step guide clients can follow themselves.

- **`/`** is the team portal. Sign-in required. Team members create clients, track access recovery (steps, ticket log), verification, a health check, and notes. Admins manage the team.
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

Back up the whole `/var/lib/aligned-checklist/` folder: `data.db` (plus its `-wal` and `-shm` files while running) and the `uploads/` folder with client documents. Example: `sqlite3 data.db ".backup backup.db"` or copy all three files while the service is stopped.

## Client list

The first line of each client is the **contact person** and the line under it is the **business**. Clients without a contact person yet show "No contact person yet", a reminder to fill in the Profile. The WhatsApp number has its own column, and the search finds the contact, the business and the number.

## Business profile

Every client's **Overview** tab holds the profile (there is no separate Profile tab), and you land on it right after creating a client. It holds the business name, legal name, website, address, country and next review date, the **WhatsApp number**, the main contact (name, role, phone, email), any number of **other contacts**, and notes. Everything saves as you type. The Overview shows a read-only summary, lists what is still missing, and links to the Profile. Profile details stay inside the team portal: they are never shown on the client's link, and the PDF includes them.

## WhatsApp number

Every client has a **WhatsApp number**: on the New client form, in the client's details, in the client list (under the name, and searchable), in the import (fifth column) and in the PDF. The WhatsApp API and WhatsApp name tabs, and the client's own page, start from it, and a number typed there takes priority.

## Importing clients

**Import clients** on the client list creates many clients at once. Paste one per line, or copy rows from a spreadsheet, in this order: `Business name | Contact | Procedure | Notes | WhatsApp number` (everything after the name is optional; procedures are access, verification, whatsapp, name and health, separated by commas). A live preview shows what will be created, and lines whose business name already exists are skipped. The dialog can also apply one contact (person, role, phone, email, country) to every imported client, for example when several businesses share the same representative. All imported clients get the chosen owner and a review date six months ahead.

## Assigning clients to team members

Every client has an owner. A new client is assigned to the person who creates it, and the **New client** form has an **Assigned to** dropdown. On a client's Overview, the **Assigned to** bar changes the owner (or **Assign to me**), and each change is recorded in the Activity history. The client list has an **Assigned to** column, a filter (**Everyone**, **Assigned to me**, **Unassigned**, or a person), and an **Assigned to me** count. The Team page shows how many clients each person owns. To move many clients at once, tick the boxes on the client list (or the box in the header to tick every client currently shown), choose a person under **Assign to…** in the bar that appears, and confirm. Combine it with the filters, for example filter by one person and tick all to hand over their clients when they leave. Only ticked clients change, and each is logged in its history. Any signed-in team member can assign a client to any active member. If someone is deactivated their clients stay assigned to them and are flagged **Inactive** so they can be reassigned. Assignment organises the work; it does not hide clients, and every member can still open every client. There are no email or push notifications.

## Choosing the procedures

Every client is created with one or more procedures, each a card you can tick independently: **Access recovery**, **Verification**, **WhatsApp API**, **WhatsApp name verification**, **Hader onboarding prerequisites** and **Health check**. Most clients need just one. The team page then shows only what applies: its tabs, steps, documents, status chips, next action and client link. The client list is a set of cards (business, contact and WhatsApp number, each procedure with its own status, assignee and review date), with quick filters across the top and holdings as grouped sections. The choice can be changed from the client's Overview (**Change**); switching a procedure off only hides it, and anything already entered is kept.

## Hader onboarding prerequisites procedure

For the WhatsApp **coexistence** route only two things must be true: the user has full access to the client's business portfolio, and the exact same business name is used on WhatsApp. This procedure checks those two things, then **creates the Hader tenant** and **connects the client's WhatsApp to Hader by scanning a QR code** on their phone. It has a status (not started, checking prerequisites, ready to connect, connected to Hader, blocked), a place to record the tenant, and a strict name comparison: the business portfolio name and the WhatsApp business name must match exactly, and any difference in spelling, spacing, capitals or punctuation is shown as a mismatch. The **Hader WhatsApp** tab shows the client's WhatsApp number, the business name on WhatsApp (with the exact-match check) and a **connection status** (not connected, waiting for QR scan, connected, problem) that follows the QR step automatically. It is also on the client link, where the client types both names and sees the result at once.

## WhatsApp name verification procedure

A standalone procedure for clients who only need the WhatsApp display name approved: the live display name check, a status for Meta's decision (not submitted, in review, approved, rejected), evidence upload, and six guided steps. It is also on the client link. The full **WhatsApp API** procedure includes the same name check as one of its steps.

## WhatsApp API procedure

A guided 10-step setup (verified business, display name, WhatsApp Business account, phone number, display name review, Meta app, access token, webhook, payment method, templates and test) with statuses for the setup, the display name review and the quality rating, plus fields for the configuration IDs. **No secrets are stored**: only a note of where the access token is kept. The **display name check** runs as you type (in the portal and on the client's page) and flags common problems: web addresses, phone numbers, emojis and special characters, Meta brand words, claims such as "official", capitalisation, generic names, and a mismatch with the legal name or website. It is a pre-check from common display name rules, not Meta's decision; compare it with Meta's current display name guidelines before relying on it.

## Exporting a client as a PDF

**Export PDF** on a client's page opens a print-ready report: client details, each procedure with its status, steps, documents and uploaded file names, the ticket log, the health check, the display name pre-check, and the history. Press **Print / Save as PDF** and choose "Save as PDF" in the print window. The **Layout** dropdown switches between the **Full report** and a **One-page summary** (also reachable from the **One-page summary** button on the client page): the status of every procedure with progress, the next step and who it is waiting on, the documents still needed, key details, health check items to look at, and the latest activity. The summary shrinks automatically to stay on one A4 page. The tickbox **Include internal notes and history** removes the internal notes, ticket log, configuration IDs and history, which gives a cleaner version to share. Uploaded file contents are never included, only their names. The report needs a signed-in team member.

## Client links

On a client's Overview tab, **Create client link** makes a private, unguessable link (`/c/<token>`) for that client only. Choose which sections it shows (access recovery, verification, health check) and how long it works (7, 30, 90 days or no expiry). The client, or the team together with the client in an online meeting, goes through the steps on that page: they can fill in details, tick steps, upload documents and press **Send my update to Aligned**. Everything lands on the client's profile straight away, shows a **Client update** badge on the client list until a team member clicks **Mark as reviewed**, and is written to the Activity history. Each step on the team page has **Copy client link to this step**, which opens the client page at that step.

Safeguards: the client page only exposes what is meant for the client (no internal notes, ticket log, team names or other clients), accepts only a fixed list of fields, only shows and deletes files the client uploaded themselves, throttles bad guesses, never sends the link in a Referer header, and is hidden from search engines. Making a new link, or turning the link off, stops the old one at once. Team pages refresh by themselves every few seconds while a client is working.

## Document uploads

Team members can attach files (PDF, JPG, PNG, WEBP, HEIC, DOCX, XLSX, up to 10 MB each) to every required document. Files are stored under `uploads/` next to the database with random names, are checked against their real file type, and are only served to signed-in team members as downloads. nginx must allow the size: add `client_max_body_size 12m;` inside the `location /` block of the site.

## Security notes

- Passwords are hashed with scrypt. Minimum 10 characters. Five wrong attempts lock that email and address for 15 minutes.
- Sessions last 12 hours, are stored hashed, and end on sign-out, deactivation or password change.
- The session cookie is HttpOnly and SameSite=Strict. Changes need a custom header and a same-origin request.
- The portal sends a strict Content-Security-Policy. All content is escaped before display.
- Team members can see and edit every client. Only admins manage the team.

## Holdings (one contact, several businesses)

Some contacts own several businesses. Create a **holding** (list → *New holding*), then put businesses under it. Every business stays its own client: its own procedures, statuses, WhatsApp number, files, assignee and Hader setup. The holding only carries the shared contact (person, role, phone, email) and a group in the list.

- A business with no contact of its own shows the holding's contact ("Same as the holding…"); anything you type on the business overrides it.
- In the list, select businesses and use **Group under…** to move many at once (or *New holding…* / *Remove from holding*).
- Open a holding (`#/holdings/ID`) to edit the shared contact, add or remove businesses. A holding can be deleted only when it has no businesses.
- *Import clients* has a **Holding** field: it creates (or reuses) the holding with the shared contact and puts every imported business under it.
- PDF reports show the holding and the effective contact.

To remove clients for good, an admin ticks them in the list and uses **Delete…** in the selection bar. It permanently deletes the clients with their steps, notes, history and uploaded files after a confirmation. Use **Archive** to just hide one.

The public **/guide** is read-only: anyone with the link can open it without signing in, and it has no tick boxes, forms or saved answers. It explains each procedure as numbered steps (access recovery situations, verification, WhatsApp number, WhatsApp name, Hader prerequisites) and lists the account safety checks, with direct links into Meta.
