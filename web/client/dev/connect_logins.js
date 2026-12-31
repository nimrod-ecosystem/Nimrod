// connect_logins.js: for the page tests. A grant is for somebody you are connected with (row 2.914), so a test that gives one
// connects its two made-up logins first, as a person does: a link made on one, used on the other. Nothing is allowed by the
// connection itself unless `messages` or `calls` says so, so what a test then sees comes from the grant.
export async function connectLogins(owner, who, { messages = false, calls = false } = {}) {
  const ask = async (user, method, url, body) => {
    const r = await fetch(url, { method, headers: { 'X-Dev-User': user, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`connectLogins: ${url} -> ${r.status} ${await r.text()}`);
    return r.json();
  };
  const me = (await ask(owner, 'GET', '/api/people')).people[0];
  const made = await ask(owner, 'POST', '/api/connect/invites', { shares: [{ person_id: me.id, messages, calls }] });
  await ask(who, 'POST', '/api/invites/accept', { token: made.token });
}
