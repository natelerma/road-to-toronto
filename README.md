# Road to Toronto

A 20-week training plan and run log for the Toronto Marathon on May 2, 2027 (goal: sub-4:00).

- Shows every run with distance, target pace, heart rate and effort.
- Log each run (distance, time, heart rate, effort, shins). The next 7 days adjust to how training is going.
- **Change run** on any planned run lets you change its distance, day (within the same week), name or details, or skip it. Changes sync between devices; **Reset to original** undoes them.
- Runs are saved in your browser only (localStorage). Use **Copy backup** / **Restore** at the bottom of the page to keep them safe or move them between devices.

It is a single static file (`index.html`) with no build step, so it can be hosted anywhere, such as Vercel or GitHub Pages.

## Syncing between devices

`api/sync.js` is a Vercel serverless function that stores your log in Upstash Redis, so your laptop and phone show the same runs.

1. In Vercel, open the project → **Storage** → **Create Database** (or **Connect Database**) → **Upstash for Redis** (free plan) → connect it to this project.
2. Redeploy so the function picks up the `KV_REST_API_URL` and `KV_REST_API_TOKEN` environment variables.
3. On each device, open the site, scroll to **Sync across devices**, and enter the same passphrase.

The browser only ever sends a SHA-256 hash of the passphrase.
