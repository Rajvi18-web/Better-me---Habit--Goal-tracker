# 🌿 BetterMe – Habit & Goal Tracker

A habit and goal tracker with accounts. Your data is saved in an online database, so it shows up on every browser and phone you log in from.

## Features

- Sign up and log in; each person's data is private
- Dashboard with daily completion percentage
- Add / edit / delete habits, tick them off daily
- Streaks and weekly progress (with optional weekly target)
- Goals with categories, deadlines and 0–100% progress
- Changes from other devices appear within about 10 seconds
- Dark mode, responsive layout

## How it fits together

| Part | Where |
| --- | --- |
| Front end | `index.html`, `style.css`, `script.js`, hosted on GitHub Pages |
| Back end (login + data API) | [Supabase](https://supabase.com), connected through `config.js` |
| Database (Postgres) | Supabase; tables and security rules in `supabase/schema.sql` |

The key in `config.js` is meant to be public. Security comes from the Row Level Security rules in `supabase/schema.sql`, which let each logged-in person read and change only their own rows. Never put the secret or `service_role` key in this project.

## Set up your own copy

1. Create a free project at supabase.com.
2. In **SQL Editor**, paste all of `supabase/schema.sql` and click **Run**.
3. In **Authentication → Sign In / Providers → Email**, turn off **Confirm email** (or keep it on and set **Authentication → URL Configuration → Site URL** to your site's address).
4. Put your **Project URL** and **publishable key** in `config.js`.
5. Push to GitHub. In **Settings → Pages**, choose Source: `main` branch, `/ (root)`.

## Run locally

Serve the folder with any static server, for example the VS Code Live Server extension, or:

```
python3 -m http.server 8000
```

Then open <http://localhost:8000>.
