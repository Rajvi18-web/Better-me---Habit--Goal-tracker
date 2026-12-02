# BetterMe – Habit & Goal Tracker

A minimal habit and goal tracker built with HTML, CSS and vanilla JavaScript. No backend, no frameworks, no APIs. All data stays in your browser via `localStorage`.

## Features

- Dashboard with today's completion percentage, top streak, weekly completion and goals completed
- Add, edit and delete daily habits; tick them off each day (or fix a day earlier this week)
- Streak counter and Monday to Sunday weekly view per habit
- Goals with your own categories, deadlines and 0–100% progress
- Light and dark mode, responsive on desktop and mobile

## Run locally

Open `index.html` in a browser. No build step is needed.

## Deploy to GitHub Pages

1. Push `index.html`, `style.css`, `script.js` and `README.md` to your repository's `main` branch.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.
4. After a minute your site is live at `https://<your-username>.github.io/<repo-name>/`.

## Project structure

| File         | Purpose                                      |
| ------------ | -------------------------------------------- |
| `index.html` | Page structure                               |
| `style.css`  | Colours, layout, dark mode, responsive rules |
| `script.js`  | State, storage, rendering and events         |

## Data

Everything is saved in `localStorage` under the key `betterme:v1`. Clearing your browser data resets the app.
