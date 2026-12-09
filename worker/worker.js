const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Instinct starter</title>
<style>
  body { font-family: ui-sans-serif, system-ui, sans-serif; max-width: 680px; margin: 40px auto; padding: 0 18px; color: #1a1a1a; background:#fff; }
  h1 { font-size: 22px; }
  .card { border: 1px solid #e3e3e3; border-radius: 10px; padding: 16px; margin: 16px 0; }
  li { margin: 6px 0; }
  form { display: flex; gap: 8px; }
  input { flex: 1; padding: 8px; border: 1px solid #ccc; border-radius: 6px; font-size:16px; }
  button { padding: 8px 14px; border: 0; border-radius: 6px; background: #1a1a1a; color: #fff; cursor: pointer; }
  .muted { color: #666; font-size: 13px; }
</style>
</head>
<body>
  <h1>Instinct starter</h1>
  <p class="muted">Page on Cloudflare Workers, data in Neon Postgres, one Gemini call per load.</p>
  <div class="card"><strong>Gemini says</strong><p id="gemini">loading...</p></div>
  <div class="card"><strong>Entries in Postgres</strong><ul id="entries"></ul>
    <form id="add"><input id="text" placeholder="Write an entry" maxlength="500" /><button type="submit">Save</button></form>
  </div>
<script>
async function load() {
  try {
    const res = await fetch('/api', { cache: 'no-store' });
    const data = await res.json();
    const g = document.getElementById('gemini');
    const list = document.getElementById('entries');
    if (data.error) { g.textContent = 'Error: ' + data.error; return; }
    g.textContent = data.gemini || '(no answer)';
    list.innerHTML = '';
    for (const row of data.entries || []) {
      const li = document.createElement('li');
      li.textContent = row.body + '  (' + new Date(row.created_at).toLocaleString() + ')';
      list.appendChild(li);
    }
  } catch (e) { document.getElementById('gemini').textContent = 'Error: ' + e; }
}
document.getElementById('add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('text');
  if (!input.value.trim()) return;
  await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: input.value }) });
  input.value = '';
  load();
});
load();
</script>
</body>
</html>`;

async function sql(env, query, params) {
  const res = await fetch(env.NEON_HTTP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': env.NEON_CONNECTION_STRING },
    body: JSON.stringify({ query, params: params || [] })
  });
  const text = await res.text();
  if (!res.ok) throw new Error('neon ' + res.status + ': ' + text.slice(0, 200));
  return JSON.parse(text);
}

async function gemini(env) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + env.GEMINI_API_KEY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: 'Say hello to Ahmed in one short sentence and mention this page stores notes in Postgres.' }] }] })
  });
  const data = await res.json();
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const out = parts.map(p => p.text || '').join(' ').trim();
  if (!out) throw new Error('gemini empty: ' + JSON.stringify(data).slice(0, 200));
  return out;
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (url.pathname === '/api') {
      try {
        if (request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          const text = (body && body.body ? String(body.body) : '').trim().slice(0, 500);
          if (!text) return new Response(JSON.stringify({ error: 'empty body' }), { status: 400, headers: { 'Content-Type': 'application/json', ...cors } });
          await sql(env, 'insert into entries (body) values ($1)', [text]);
        }
        const rows = await sql(env, 'select id, body, created_at from entries order by id desc limit 50');
        let answer = '';
        try { answer = await gemini(env); } catch (e) { answer = ''; }
        return new Response(JSON.stringify({ entries: rows.rows, gemini: answer, error: answer ? undefined : 'gemini unavailable' }), { headers: { 'Content-Type': 'application/json', ...cors } });
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e).slice(0, 300) }), { status: 500, headers: { 'Content-Type': 'application/json', ...cors } });
      }
    }
    return new Response('Not found', { status: 404 });
  }
};
