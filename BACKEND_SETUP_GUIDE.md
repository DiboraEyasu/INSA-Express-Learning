# Grow — Backend + PostgreSQL Setup Guide (offline)

This guide walks through **every file** that connects your frontend to the
Express backend and the PostgreSQL database. Everything here works **without
internet** — no `npm install` was needed.

---

## 0. The big picture (read this first)

Your browser talks to your backend using **HTTP requests**. The backend answers
with **HTTP responses**. The database is just a storage room the backend
uses in between.

```
Browser (your HTML/JS pages)
   │  POST /api/progress  { text: "Practiced vocals" }   (sent by fetch)
   ▼
Express (server.js)  ──►  Route (routes/index.js)
                              │
                              ▼
                          Model (models/progress.js)
                              │
                              ▼
                          PostgreSQL database (grow_db)
                              │
                              ▼
Back to browser with: "saved! here is your row"
```

- **Server** = `server.js` — starts the app, connects to the DB.
- **Routes** = `routes/index.js` — decides "what happens when someone visits
  /discover or posts to /api/progress".
- **Models** = `models/` — the functions that actually run SQL.
- **Connector** = `db.js` — a tiny piece we wrote that lets Node talk to
  PostgreSQL using only built-in modules (offline-friendly).

---

## 1. PostgreSQL — the database server

You already have **PostgreSQL 18.1** installed, and it is currently **running**
on port 5432. (It was started manually, so the Windows service may show
"Stopped" even though the server works.)

**How to check it is running:**
```
netstat -ano | findstr :5432
```
If you see a `LISTENING` line, it's running.

**If it is NOT running**, open PowerShell **as Administrator** and run:
```
net start postgresql-x64-18
```

**How to stop it** (same admin shell):
```
net stop postgresql-x64-18
```

### Create the database (one-time)

Open a normal PowerShell and run (it will ask for your postgres password):
```
psql -U postgres -h 127.0.0.1 -c "CREATE DATABASE grow_db;"
```
You should see: `CREATE DATABASE`

> If it already exists you'll get an error — that's fine, continue.

---

## 2. The `.env` file — where the app finds the database

```
PORT=3000
hostName=0.0.0.0

DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your_postgres_password_here
DB_NAME=grow_db
```

**You must change `DB_PASSWORD`** to the password you chose when you installed
PostgreSQL. Save the file. This is the only value you need to type yourself.

---

## 3. `db.js` — the offline connector (we wrote this; no installs)

Why it exists: the normal way to connect Node to Postgres is the `pg` package,
but that requires internet (`npm install pg`). Since you have no wifi, we wrote
a small connector that speaks the PostgreSQL protocol with **only Node built-ins**
(`net` for the socket, `crypto` for password hashing). It supports the
`scram-sha-256` authentication your PostgreSQL uses.

You do **not** need to understand every line. Just know it gives you three things:

| What | What it is |
|------|-----------|
| `new TinyPG({host, port, user, password, database})` | creates a connection object |
| `db.connect()` | opens + authenticates the connection (returns a Promise) |
| `db.query(sql)` | runs SQL, returns `{ rows, rowCount, command }` |

The helpers at the bottom are used by the models:
`insertSql`, `selectSql`, `updateSql`, `deleteSql`, `sqlLiteral`, `sqlIdent`,
`hashPassword`.

> If you ever get wifi again, replace this file with the standard `pg` package:
> `npm install pg` and see "Upgrade path" at the end of this guide.

---

## 4. `models/db.js` — the one shared connection

```js
require('dotenv').config()
const { TinyPG } = require('../db')

const db = new TinyPG({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'grow_db'
})

module.exports = db
```

- `require('dotenv').config()` reads your `.env` file.
- This **one** instance is shared: `server.js` and every model `require()` it.
- The `|| default` means "if the .env value is missing, use this default".

---

## 5. `models/users.js` — the users table logic

```js
const db = require('./db')
const { insertSql, selectSql, hashPassword } = require('../db')
```

`init()` — creates the table on first run (startup):
```sql
CREATE TABLE IF NOT EXISTS users (
    id         SERIAL PRIMARY KEY,      -- auto-increment number
    name       TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,    -- no two users may share an email
    password   TEXT NOT NULL,           -- we store a hash, never plain text
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
)
```

The other functions are "one job each":
- `createUser(name, email, password)` — inserts a row, returns the new user.
- `findUserByEmail(email)` — used to check "does this email already exist?"
- `findUserById(id)` — looks up a user but **never** returns the password.
- `checkCredentials(email, password)` — the login check. It hashes the typed
  password and compares with the stored hash.

> Note: `hashPassword` is a plain SHA-256. That is fine for this learning app
> but NOT for a real website. When you have internet, install `bcrypt` and swap
> it in (see Upgrade path).

---

## 6. `models/progress.js` — the progress table logic

```js
CREATE TABLE IF NOT EXISTS progress (
    id         SERIAL PRIMARY KEY,
    user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE, -- who wrote it
    text       TEXT NOT NULL,                                  -- the sentence
    talent     TEXT,                                           -- their passion
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
)
```

`addProgress({ userId, text, talent })` — inserts one entry and returns the row
(`RETURNING` makes PostgreSQL hand back the newly created row).

`getProgress(limit)` — newest 50 entries joined with the author's name:
```sql
SELECT progress.id, progress.text, progress.talent, progress.created_at,
       COALESCE(users.name, 'Anonymous') AS author
FROM progress
LEFT JOIN users ON users.id = progress.user_id
ORDER BY progress.id DESC
LIMIT 50
```
`COALESCE(..., 'Anonymous')` = "if there is no author, call them Anonymous".
`LEFT JOIN` = "include progress even if the author no longer exists".

`getProgressByUser(userId)` — a person's own entries (ready for your "My journey"
page later).

---

## 7. `server.js` — the entry point

Step by step:

1. `require`s express, the layouts package, the connector and the router.
2. Reads `.env` (`require('dotenv').config()`).
3. Creates the database connection (from `models/db.js`).
4. `app.use(express.urlencoded(...))` — lets Express read **HTML form** posts.
5. `app.use(express.json())` — lets Express read **JSON** bodies sent by `fetch()`.
   **This line is essential for the check-in modal.**
6. Sets up EJS views + layout, serves `public/` as static files.
7. `app.use('/', indexRouter)` — all routes come from `routes/index.js`.
8. **Only after the DB connects** does it start listening:
   ```
   db.connect().then(async () => {
       await indexRouter.init(db)     // creates tables
       app.listen(PORT, ...)
   })
   ```
   This is important: if the DB is down, the server tells you instead of
   crashing confusingly later.

---

## 8. `routes/index.js` — every endpoint explained

### Page routes (GET)
| Route | What it does |
|-------|--------------|
| `GET /` | renders the homepage (where the check-in modal lives) |
| `GET /discover` | **reads progress from the database** and renders them |
| `GET /login` | renders the login page |
| `GET /signup` | renders the signup page |
| `GET /share` | renders the share form |
| `GET /logout` | clears the cookie and goes home |

### The cookie "session"
Because we have no `express-session` package, login is remembered with a simple
cookie: when you log in, the server sets `grow_user=<userid>`. `getLoggedInUserId(req)`
reads it back on later requests. That's how the app knows who is writing progress.
(Again: real apps use `express-session` — see Upgrade path.)

### Signup — `POST /signup`
1. Check all fields exist.
2. Check password is at least 8 characters.
3. Check no user already has that email.
4. `createUser(...)`, set the cookie, redirect to `/discover`.
If something is wrong, re-render the signup page with an `error` message.

### Login — `POST /login`
1. `checkCredentials(email, password)`.
2. If it returns a user → set cookie, redirect to `/discover`.
3. If not → re-render login with `error: 'Wrong email or password.'`

### The progress endpoints (BOTH write to the same table)

**A) `POST /api/progress`** — called by the check-in modal through `fetch()`.
Returns JSON (`{ success: true, progress: ... }`) so the page can update
without reloading.

**B) `POST /share`** — called by the share form (a normal form submit).
After saving, it **redirects to `/discover`** so the user sees their entry.

Both call the exact same `progress.addProgress(...)`. **That is how the modal
and the share form "do the same task".**

---

## 9. Frontend changes

### `public/js/main.js` — the check-in modal now uses fetch()
The old demo code saved to `localStorage`. The new code sends the text to the
backend:
```js
saveProgress?.addEventListener("click", async () => {
    const text = progressText.value.trim();
    if (!text) { saveMessage.textContent = "Write one small thing first."; return; }

    const response = await fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, talent: null })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Something went wrong.");
    // success! close the modal, clear the box
});
```
Key ideas:
- `fetch(url, options)` sends the request **without reloading the page**.
- `method: "POST"` says "I am creating something".
- `headers: Content-Type: application/json` tells Express the body is JSON.
- `body: JSON.stringify({ text, talent: null })` is the actual data.
- `await` pauses the function until the server replies.

### `views/login.ejs` and `views/signup.ejs`
Added a small block that shows an error message if the route passes one:
```ejs
<% if (error) { %>
    <p class="auth-error"><%= error %></p>
<% } %>
```

### `views/discover.ejs`
Now renders the real rows from the database (`person.author`, `person.text`,
`person.talent`, `person.created_at`) instead of the old hard-coded array.

### `views/index.ejs`
Updated the two texts that said "the real backend arrives" — it's real now.

---

## 10. How to run the app

1. Make sure PostgreSQL is running (see section 1).
2. Make sure `.env` has your real `DB_PASSWORD`.
3. Start the server. In the project folder:
   ```
   node server.js
   ```
   (or `npm run devStart` if you have nodemon for auto-restart).
4. Open your browser at: **http://localhost:3000**

You should see:
```
Connected to PostgreSQL database "grow_db"
Server is actively running on host 0.0.0.0 port 3000
```

---

## 11. Test checklist (do these in order)

1. **Signup** — open http://localhost:3000/signup, create an account.
   → Redirects to /discover.
2. **Wrong login** — log out (http://localhost:3000/logout), try a wrong password.
   → Shows "Wrong email or password."
3. **Good login** — log in with the account you made.
4. **Check-in modal** — on the homepage, click "Write today's progress",
   type a sentence, click Save. → "Saved to the database!"
5. **Discover** — open http://localhost:3000/discover.
   → Your sentence appears with your name.
6. **Share form** — http://localhost:3000/share, submit the form.
   → Redirects to /discover where your second entry shows.
7. **Verify in the database** — run:
   ```
   psql -U postgres -h 127.0.0.1 grow_db -c "SELECT * FROM progress ORDER BY id DESC;"
   ```
   → Your rows are there.

---

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `Failed to connect to the database` | Wrong password in `.env` | Fix `DB_PASSWORD` |
| `ECONNREFUSED` | PostgreSQL not running | `netstat -ano \| findstr :5432`, then start it (section 1) |
| `database "grow_db" does not exist` | Database not created yet | Run the `CREATE DATABASE` command (section 1) |
| `Password authentication failed for user "postgres"` | Wrong password | Same as first row |
| Signup says "already exists" | You signed up twice | Use login instead |
| Modal says "Could not reach the server" | `node server.js` is not running | Start it (section 10) |
| Port 3000 busy | Another app on 3000 | Change `PORT` in `.env` |

---

## 13. What's next / the upgrade path

When you have internet again, the two things to upgrade are:

1. **The database driver** — swap the custom connector for the standard one:
   ```
   npm install pg
   ```
   Then in `models/db.js`, replace the TinyPG setup with:
   ```js
   const { Pool } = require('pg')
   const db = new Pool({
       host: process.env.DB_HOST,
       port: Number(process.env.DB_PORT),
       user: process.env.DB_USER,
       password: process.env.DB_PASSWORD,
       database: process.env.DB_NAME
   })
   ```
   Every `db.query()` call keeps working the same way.

2. **Password security** — install `bcrypt` and replace the SHA-256 hash:
   ```js
   const bcrypt = require('bcrypt')
   // storing:   bcrypt.hash(password, 10)
   // checking:  bcrypt.compare(password, user.password)
   ```

3. **Proper sessions** — install `express-session` instead of the cookie trick,
   and protect routes with a small middleware so only logged-in users can post.

4. **My journey page** — a page that shows only your own entries
   (`getProgressByUser` is already written and waiting).
