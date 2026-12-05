# CampusHub

A full-stack platform where university students discover campus events, join clubs and register for events, and where club admins create and manage them.

**Stack:** React (Vite) · Node.js + Express · MongoDB Atlas (Mongoose) · JWT auth · deployed on Vercel

## Features

- Sign up / log in (JWT, passwords hashed with bcrypt)
- Three roles: **Student**, **Club admin**, **Super admin** (role-based access control)
- Browse and search events, filter by club, see how many seats are left
- Register for / cancel an event: seat limits are enforced with an atomic update, so two people can never take the last seat, and nobody can register twice (unique index)
- Join / leave clubs
- Club admins: create clubs, create / edit / delete events, view attendee lists
- Super admin: promote students to club admin
- Integration tests (16) that run the real API against a real MongoDB, run in CI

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
cp .env.example .env      # then edit .env (MONGODB_URI and JWT_SECRET)
npm run seed              # creates the super admin + demo data (only if the database is empty)
npm run dev               # API on http://localhost:8080, web app on http://localhost:5173
```

Open http://localhost:5173.

Demo accounts created by `npm run seed` (skip demo data with `npm run seed -- --no-demo`):

| Role        | Email                  | Password      |
|-------------|------------------------|---------------|
| Super admin | value of `ADMIN_EMAIL` | value of `ADMIN_PASSWORD` (defaults to admin@campushub.lk / ChangeMe@123) |
| Club admin  | clubadmin@campushub.lk | Club@123      |
| Student     | student@campushub.lk   | Student@123   |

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
Put the Atlas string in your local `.env` as `MONGODB_URI`, choose `ADMIN_EMAIL` / `ADMIN_PASSWORD`, then run:
```bash
npm run seed
```
(Use `npm run seed -- --no-demo` if you do not want demo clubs and events.)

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

Every `git push` to `main` redeploys automatically.

### Troubleshooting
- **"Cannot connect to the database"**: Atlas Network Access does not allow 0.0.0.0/0, the username/password in `MONGODB_URI` is wrong, or the database user has no permissions.
- **Login or other API calls fail with 500**: `JWT_SECRET` is missing in the Vercel environment variables (add it, then redeploy).
- **Changed an environment variable but nothing changed**: environment variables apply to new deployments, so redeploy.
- Check **Vercel → your project → Logs** for the real error message.

---

## API overview

| Method | Path | Access | Description |
|--------|------|--------|-------------|
| POST | `/api/auth/register` | public | Create a student account |
| POST | `/api/auth/login` | public | Log in, returns a JWT |
| GET | `/api/me` | logged in | Current user |
| GET | `/api/me/events` | logged in | Events I registered for |
| GET | `/api/me/clubs` | logged in | Clubs I joined |
| GET | `/api/me/managed/clubs` | club admin | Clubs I manage |
| GET | `/api/me/managed/events/:id/registrations` | club admin | Attendees of an event |
| GET | `/api/clubs`, `/api/clubs/:id` | public | List / view clubs |
| POST | `/api/clubs` | club admin | Create a club |
| POST / DELETE | `/api/clubs/:id/join` | logged in | Join / leave a club |
| GET | `/api/events?clubId=&q=` | public | List / search events |
| GET | `/api/events/:id` | public | View an event |
| POST | `/api/events` | club admin | Create an event |
| PUT / DELETE | `/api/events/:id` | club admin (own club) | Edit / delete an event |
| POST / DELETE | `/api/events/:id/register` | logged in | Register / cancel |
| GET | `/api/admin/users` | super admin | List users |
| PUT | `/api/admin/users/:id/role` | super admin | Change a user's role |

Send the token as `Authorization: Bearer <token>`.

## Data model (MongoDB collections)

- `users`: name, email (unique), password hash, role
- `clubs`: name, nameLower (unique), description, admin → user, members → [user]
- `events`: title, description, eventDate, venue, capacity, seatsLeft, club → club
- `registrations`: event → event, user → user, createdAt (unique on event + user)

## Ideas for next steps

Email confirmations, QR-code check-in, announcements per club, Docker image, rate limiting on login.
