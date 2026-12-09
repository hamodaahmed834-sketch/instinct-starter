# Instinct starter

A single small project wired end to end:

- `public/index.html` - the static page served by Netlify.
- `netlify/functions/api.mjs` - serverless function that reads and writes the Neon Postgres table `entries` and makes one Gemini call per request.
- Neon Postgres table `entries (id serial, body text, created_at timestamptz)`.

Environment variables required in Netlify: `NEON_CONNECTION_STRING`, `GEMINI_API_KEY`.
