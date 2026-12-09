const MODEL = "gemini-3.5-flash-lite";

function neonHost(conn) {
  const m = String(conn).match(/@([^/]+)\//);
  return m ? m[1] : "";
}

async function sql(query, params = []) {
  const conn = process.env.NEON_CONNECTION_STRING;
  const res = await fetch(`https://${neonHost(conn)}/sql`, {
    method: "POST",
    headers: { "Neon-Connection-String": conn, "Content-Type": "application/json" },
    body: JSON.stringify({ query, params }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data).slice(0, 300));
  return data;
}

async function askGemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data).slice(0, 300));
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
}

export default async (req) => {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  try {
    if (req.method === "POST") {
      const { body } = await req.json();
      if (!body || !String(body).trim()) {
        return new Response(JSON.stringify({ error: "empty body" }), { status: 400, headers });
      }
      await sql("INSERT INTO entries (body) VALUES ($1)", [String(body).trim().slice(0, 500)]);
    }
    const rows = await sql("SELECT id, body, created_at FROM entries ORDER BY id DESC LIMIT 20");
    const gemini = await askGemini(
      "In one short sentence, greet Ahmed and say what this page does: it stores notes in Postgres and reads them back."
    );
    return new Response(JSON.stringify({ entries: rows.rows, gemini }), { headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err).slice(0, 500) }), { status: 500, headers });
  }
};
