# CampusHub

https://campus-hub-self-three.vercel.app

A full-stack platform where university students discover campus events, join clubs and register for events, and where club admins create and manage them.

**Stack:** React (Vite) · Node.js + Express · MongoDB Atlas (Mongoose) · JWT auth · deployed on Vercel

## Features

- Sign up / log in (JWT, passwords hashed with bcrypt). Students give their student ID (letters, numbers and `/`) when they sign up
- **Forgot password**: a 6-digit code is emailed (valid 10 minutes, 5 tries), then the person chooses a new password and is logged in; other devices are logged out
- Account settings for every role: profile picture, name, email, student ID and password (changing the password logs out other devices)
- Notifications: a bell in the top bar with an unread count, pop-up alerts for new ones, and settings to turn each kind off. Sent for new club events, event time / venue changes, postponed and cancelled events (with the reason), more time to register, registration confirmations, reminders a day before, full events (club admins), being made or removed as a club admin, join requests (club admins), a join request being approved or declined, being removed from a club, a club being closed, role changes and account changes. Each one goes only to the people it is about
- Three roles: **Student**, **Club admin**, **Super admin** (role-based access control)
- Browse and search events, filter by club, see how many seats are left
- Register for / cancel an event: seat limits are enforced with an atomic update, so two people can never take the last seat, and nobody can register twice (unique index). When the last seat is taken, registration closes by itself (and opens again if someone cancels before the closing time)
- Joining a club: a student asks to join, and one of the club's admins approves or declines (the student is told either way). Students can take back a waiting request, or leave a club
- Everyone signs up as a student. Each role has its own menu:
  - **Student**: browse, join clubs, register for events, My space
  - **Club admin** (a student a super admin chose; a club can have several): runs only their own clubs under *My clubs*: events (create, edit, postpone with a new date, cancel with a reason), registration questions and deadlines, attendee lists, the Spotlight, club details and logo, gallery, the club's members (approve or decline join requests, remove a member)
  - **Super admin**: does not join clubs or register for events. Creates and closes clubs, chooses each club's admins, edits club details, sees every club's members, events and registrations (and can remove an event), and manages every user
- Clubs have a cover image and an optional square logo, and a kind: **Workshops & Events** clubs run events, **Photo & media** clubs post photo albums instead
- **Photo albums**: Photo & media clubs post albums (optionally linked to any club's event) with captions; albums show as photo collages and have their own share pages
- **Ticketed events** (PayHere): a club can sell tickets instead of free registration, with several ticket types (for example Single, Couple package, VIP). Each type says how many people one ticket lets in, so a couple package takes 2 places at the venue, and can have its own limit. The event's maximum is the venue capacity in people. Buyers get QR tickets (also in *My tickets*); tickets are held for 30 minutes while someone pays
- **QR check-in**: club admins and the members they choose as scanners scan tickets at the door with the phone camera (or type the code); a ticket gets in once. A *Ticket sales* page shows sales by type, money taken, places left and who has come in
- **Happening now**: club admins can mark a started event as live; it shows at the top of the home page and the Events page
- Home page: a **Last chance** strip for events whose sign-up closes within 3 days or that have few places left, a strip of student clubs, and a **campus wall** mixing upcoming events and new photo albums (filter: Everything / Events / Photo albums & media)
- Promotion and competition between clubs: a **Spotlight** on the home page (each club features one event), **Share** / WhatsApp buttons on club and event pages, and **Club rankings** with monthly and all-time points (10 per event, 2 per registration, 1 per gallery photo, 1 per member) and awards such as "Most events"
- Integration tests (40) that run the real API against a real MongoDB, run in CI

## Project structure

```
src/        React app (pages, components, API client)
server/     Express app: routes, Mongoose models, auth, validation (zod)
api/        Vercel serverless entry point (wraps the Express app)
test/       API integration tests
vercel.json Rewrites: /api/* -> serverless function, everything else -> the React app
```

---

## Run locally

Requirements: Node.js 20+ and a MongoDB connection string (a free Atlas cluster, see below, or a local MongoDB).

```bash
npm install
cp .env.example .env      # then edit .env (database, JWT secret and first admin)
npm run seed              # creates the first super admin (only if there are no users yet)
npm run dev               # API on http://localhost:8080, web app on http://localhost:5173
```

Open http://localhost:5173.

`npm run seed` needs `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`; there are no default credentials. Everyone else signs up in the app as a student. The super admin creates clubs on the **Manage** page and makes students club admins on the **Users** page (choose *Club admin*, then tick their clubs) or from the club's **Admins** tab.

Other commands: `npm run lint`, `npm run build`, `npm test`.

> **Tests wipe their database.** Set `MONGODB_TEST_URI` to a throw-away database whose name contains `test`
> (for example `mongodb://localhost:27017/campushub_test`). Never point it at your real data.

---

## Deploy: MongoDB Atlas + Vercel (free)

### 1. Create the database (MongoDB Atlas)
1. Sign up at https://www.mongodb.com/cloud/atlas and create a free **M0** cluster (pick a region close to your users; the Vercel function region is `iad1` by default, so an AWS `us-east-1` cluster is fastest).
2. **Database Access → Add New Database User**: choose a username and an **alphanumeric** password (special characters must be URL-encoded), role *Read and write to any database*.
3. **Network Access → Add IP Address → Allow access from anywhere (0.0.0.0/0)**. Vercel uses changing IP addresses, so this is required.
4. **Database → Connect → Drivers**: copy the connection string and put your database name before the `?`:
   ```
   mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/campushub?retryWrites=true&w=majority
   ```

### 2. Create the first admin account (one time, from your computer)
Put the Atlas string in your local `.env` as `MONGODB_URI`, set your own `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then run:
```bash
npm run seed
```

### 3. Push the code to GitHub
Create an empty repository on GitHub, then:
```bash
git init
git add .
git commit -m "CampusHub"
git branch -M main
git remote add origin https://github.com/<you>/campushub.git
git push -u origin main
```
`.env` is git-ignored, so your secrets are not uploaded.

### 4. Deploy on Vercel
1. https://vercel.com → **Add New… → Project** → import the GitHub repository.
2. Framework preset: **Vite** (auto-detected). Leave build settings as they are.
3. Open **Environment Variables** and add:
   - `MONGODB_URI` = your Atlas connection string
   - `JWT_SECRET` = a long random string (for example the output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
4. Click **Deploy**. When it finishes, open the `.vercel.app` URL and log in with your admin account.

### 5. Ticket payments (PayHere sandbox)
Events can sell tickets. To take (test) payments:
1. Sign up at https://sandbox.payhere.lk (free; no real money moves).
2. **Settings → Domains & Credentials → Add Domain/App**: enter your Vercel domain (for example `campus-hub-self-three.vercel.app`). Copy the **Merchant ID** and the **Merchant Secret** shown for it.
3. In Vercel **Environment Variables** add `PAYHERE_MERCHANT_ID` and `PAYHERE_MERCHANT_SECRET`, then redeploy.
4. Buy a ticket and pay with one of the test card numbers listed in PayHere's sandbox documentation.

PayHere tells the site about each payment at `/api/tickets/payhere/notify`, so payments only complete on the deployed site, not on `localhost`. Locally, without these settings, the order page shows a **test payment** button instead.

### 6. Password reset emails (Gmail)
"Forgot password?" on the login page emails a 6-digit code. To send those emails from a Gmail account:
1. Turn on **2-Step Verification** for the Gmail account (Google Account → Security).
2. Open https://myaccount.google.com/apppasswords, create an app password (for example "CampusHub"), and copy the 16 characters.
3. In Vercel **Environment Variables** add `SMTP_USER` (the Gmail address) and `SMTP_PASS` (the app password), then redeploy.

Without these, the live site says password reset is not set up yet. Locally, the code is printed in the server's terminal instead of being emailed. Gmail sends up to about 500 emails a day. Another provider works too: also set `SMTP_HOST` and `SMTP_PORT`.

Every `git push` to `main` redeploys automatically.

### Troubleshooting
- **"Cannot connect to the database"**: Atlas Network Access does not allow 0.0.0.0/0, the username/password in `MONGODB_URI` is wrong, or the database user has no permissions.
- **Login or other API calls fail with 500**: `JWT_SECRET` is missing in the Vercel environment variables (add it, then redeploy).
- **Changed an environment variable but nothing changed**: environment variables apply to new deployments, so redeploy.
- **"Password reset by email is not set up yet"**: the server cannot see both `SMTP_USER` and `SMTP_PASS`. Check the names are spelt exactly like that, that **Production** is ticked for both, and that you redeployed after adding them.
- **"We could not send the email just now"**: the variables are there but Gmail refused them. Enter the app password as its 16 letters without spaces, use the full Gmail address as `SMTP_USER`, and make sure 2-Step Verification is still on. The Vercel logs show the exact reason after `Reset email failed`.
- Check **Vercel → your project → Logs** for the real error message.

---

## API overview

| Method | Path | Access | Description |
|--------|------|--------|-------------|
| POST | `/api/auth/register` | public | Create a student account |
| POST | `/api/auth/login` | public | Log in, returns a JWT |
| POST | `/api/auth/forgot` | public | Email a 6-digit password reset code |
| POST | `/api/auth/forgot/verify` | public | Check the code (5 tries), returns a reset token |
| POST | `/api/auth/forgot/reset` | public | Set a new password with the reset token, returns a JWT |
| GET | `/api/me` | logged in | Current user, with notification settings |
| PUT | `/api/me/profile` | logged in | Change name, email (needs the current password) and student ID |
| PUT / DELETE | `/api/me/avatar` | logged in | Set (raw image bytes) / remove your profile picture |
| PUT | `/api/me/password` | logged in | Change password; returns a new token |
| PUT | `/api/me/notification-settings` | logged in | Turn kinds of notification on or off |
| GET | `/api/me/notifications` | logged in | Latest notifications and the unread count |
| POST | `/api/me/notifications/read` | logged in | Mark some (`{ ids }`) or all as read |
| DELETE | `/api/me/notifications` | logged in | Clear the list |
| GET | `/api/me/events` | logged in | Events I registered for |
| GET | `/api/me/clubs` | logged in | Clubs I joined |
| GET | `/api/me/managed/clubs` | club admin | Clubs I manage |
| GET | `/api/me/managed/events/:id/registrations` | club admin (own club), super admin | Attendees of an event, with their answers |
| GET | `/api/clubs`, `/api/clubs/:id` | public | List clubs / view one club with its gallery |
| GET | `/api/clubs/rankings?period=month\|all` | public | Clubs ranked by points |
| POST | `/api/clubs` | super admin | Create a club (name, description, contact email, cover image, optional logo) |
| DELETE | `/api/clubs/:id` | super admin | Close a club: deletes it with its events, registrations and pictures |
| GET | `/api/clubs/:id/members` | club admin (own club), super admin | The club's members |
| DELETE | `/api/clubs/:id/members/:userId` | club admin (own club), super admin | Remove a member (not an admin) |
| POST / DELETE | `/api/clubs/:id/admins[/:userId]` | super admin | Add / remove a club admin |
| PUT | `/api/clubs/:id` | club admin (own club), super admin | Edit club details; `logoImageId: null` removes the logo |
| POST / DELETE | `/api/clubs/:id/gallery[/:photoId]` | club admin (own club) | Add / remove a gallery photo |
| POST / DELETE | `/api/clubs/:id/join` | student or club admin | Ask to join (202, waits for approval) / take back the request or leave (a club's admins cannot leave it) |
| GET | `/api/clubs/:id/requests` | club admin (own club), super admin | Students waiting to join |
| POST | `/api/clubs/:id/requests/:userId/approve` or `/decline` | club admin (own club) | Approve or decline a join request |
| GET | `/api/albums?clubId=&eventId=&limit=` | public | List photo albums |
| GET | `/api/albums/:id` | public | View an album with its photos |
| POST | `/api/albums` | club admin (own Photo & media club) | Create an album (title, description, optional event, photos with captions); members are told |
| PUT / DELETE | `/api/albums/:id` | club admin (own club), super admin | Edit / delete an album |
| POST / DELETE | `/api/albums/:id/photos[/:photoId]` | club admin (own club), super admin | Add photos (200 max) / remove one |
| GET | `/api/events?clubId=&q=` | public | List / search events |
| GET | `/api/events/:id` | public | View an event |
| POST | `/api/events` | club admin | Create an event (image, date and time, venue, maximum registrations, closing time, questions) |
| PUT | `/api/events/:id` | club admin (own club) | Edit an event |
| PUT | `/api/events/:id/postpone` | club admin (own club) | Move to a later date (`eventDate`, optional `registrationDeadline` and `reason`); registrations are kept and registered students are told |
| PUT | `/api/events/:id/cancel` | club admin (own club) | Cancel (optional `reason`); the event stays visible, marked cancelled, and registered students are told |
| DELETE | `/api/events/:id` | club admin (own club), super admin | Delete an event (registered students are told) |
| PUT | `/api/events/:id/registration` | club admin (own club) | Close registration now, or extend it |
| PUT | `/api/events/:id/feature` | club admin (own club) | Put the event in the home page Spotlight (one per club) |
| PUT | `/api/events/:id/live` | club admin (own club), super admin | Show a started event as happening now, or stop |
| POST / DELETE | `/api/events/:id/register` | student or club admin | Register (with answers) / cancel |
| POST | `/api/tickets/checkout` | logged in (not super admin) | Hold tickets (`eventId`, `items: [{ typeId, quantity }]`, `phone`) and get the PayHere checkout form |
| POST | `/api/tickets/payhere/notify` | PayHere | Payment result, checked against the merchant secret signature |
| GET | `/api/tickets/orders/:id` | the buyer | An order and, once paid, its tickets |
| POST | `/api/tickets/orders/:id/cancel` | the buyer | Give back an unpaid order's tickets |
| POST | `/api/tickets/orders/:id/demo-pay` | the buyer | Test payment, only when no payment gateway is set up (not in production) |
| GET | `/api/tickets/mine` | logged in | My tickets with their codes |
| POST | `/api/tickets/check` | scanner, club admin (own club), super admin | Check a ticket at the door; a valid one is marked used |
| GET | `/api/tickets/scanning` | logged in | Events I can scan tickets for |
| GET | `/api/tickets/events/:id/summary` | club admin (own club), super admin | Ticket sales: by type, money taken, places left, check-ins, ticket list |
| PUT | `/api/tickets/events/:id/scanners` | club admin (own club), super admin | Choose the club members who scan tickets |
| POST | `/api/images` | club admin | Upload a JPG, PNG or WebP image (raw bytes, 3 MB max) |
| GET | `/api/images/:id` | public | Get an image |
| GET | `/api/admin/users` | super admin | List users, with the clubs each one runs |
| PUT | `/api/admin/users/:id/role` | super admin | Change a role; `CLUB_ADMIN` needs `clubIds`, the clubs they will run |

Send the token as `Authorization: Bearer <token>`.

## Data model (MongoDB collections)

- `users`: name, email (unique), studentId, password hash, role, avatar → image, tokenVersion, notificationSettings
- `clubs`: name, nameLower (unique), description, admins → [user], members → [user]
- `clubs` also hold: kind (`events` or `photos`), contactEmail, coverImage → image, logo → image, joinRequests → [{ user, createdAt }], gallery → [{ image, caption, event }]
- `events`: title, description, eventDate, endDate, venue, capacity, seatsLeft, registrationDeadline, featured, cancelled, cancelReason, postponedFrom, postponeReason, liveApprovedAt, image → image, photos → [image], fields (the extra registration questions), club → club
- `events` that sell tickets also hold: ticketed, ticketTypes → [{ title, price, admits, limit, taken, left }], scanners → [user]. capacity is then the venue's maximum people, and a ticket takes as many places as it admits
- `albums`: club → club, title, description, event → event, photos → [{ image, caption }], cover → image, createdBy → user
- `orders`: user, event, items → [{ type, title, price, quantity, admits }], quantity, people, amount, status (pending, paid, failed, cancelled, expired), expiresAt, phone, method, paymentId
- `tickets`: code (unique), order, event, user, typeTitle, price, admits, status (valid, used), usedAt, usedBy
- `passwordresets`: user, codeHash, attempts, sentAt, tokenHash, expiresAt (removed automatically when it expires)
- `registrations`: event → event, user → user, studentId, answers, createdAt (unique on event + user)
- `notifications`: user → user, type, title, body, link, read (removed after 90 days)
- `images`: the picture bytes and type. Pictures are stored in MongoDB, so no extra storage service is needed (the browser shrinks them before upload)

## Ideas for next steps

Email notifications for more than password resets, refunds through PayHere, announcements per club, Docker image, rate limiting on login.
