export const origin = 'https://gtsnxggzaliesafliprm.supabase.co';
const sessionKey = 'videira-ios-session';
const catalog = '/rest/v1/videira_catalogo';
const fields = 'revisao,produtos,dados';
let session;
let refreshInFlight;
let keyPromise;

export async function loginIdentifier(raw) {
  const name = raw.trim().toLowerCase();
  if (!name || [...name].length > 80 || /[\x00-\x1f\x7f-\x9f]/u.test(name)) throw new Error('Informe o usuário do Videira.');
  if (name === 'fernando') return 'videiravinhoteca@gmail.com';
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(name)) return name;
  const domain = '@gtsnxggzaliesafliprm.supabase.co';
  if (/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name)) return name + domain;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name));
  return 'v.' + [...new Uint8Array(hash).slice(0, 20)].map(value => value.toString(16).padStart(2, '0')).join('') + domain;
}

async function request(path, {method = 'GET', body, token, prefer} = {}) {
  keyPromise ??= fetch('./public-key.txt').then(async response => {
    if (!response.ok) throw new Error('A configuração do aplicativo está indisponível.');
    const key = (await response.text()).trim();
    if (!key.startsWith('sb_publishable_')) throw new Error('Chave pública do Supabase inválida.');
    return key;
  }).catch(error => { keyPromise = undefined; throw error; });
  const headers = {apikey: await keyPromise, Accept: 'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 14000);
  try {
    return await fetch(origin + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store', redirect: 'error', signal: abort.signal,
    });
  } catch {
    throw new Error('Conexão com o Supabase indisponível. Confira a internet e tente novamente.');
  } finally {
    clearTimeout(timeout);
  }
}

function remember(result) {
  if (!result?.access_token || !result.refresh_token || !/^[0-9a-f-]{36}$/.test(result.user?.id ?? '')) {
    throw new Error('O Supabase retornou uma sessão inválida.');
  }
  if (session && session.user.id !== result.user.id) throw new Error('A conta da sessão mudou. Entre novamente.');
  session = {...result, expiresAt: Date.now() + result.expires_in * 1000};
  sessionStorage.setItem(sessionKey, JSON.stringify(session));
  return session.user;
}

export async function signIn(username, password) {
  const response = await request('/auth/v1/token?grant_type=password',
    {method: 'POST', body: {email: await loginIdentifier(username), password}});
  if (!response.ok) throw new Error(response.status === 429
    ? 'Muitas tentativas. Aguarde um momento.' : 'Confira o usuário e a senha do Videira.');
  return remember(await response.json());
}

export function restore() {
  try { session = JSON.parse(sessionStorage.getItem(sessionKey)); }
  catch { session = undefined; }
  return session?.user ?? null;
}

export function logout() {
  const previous = session;
  session = undefined;
  sessionStorage.removeItem(sessionKey);
  if (previous?.access_token) void request('/auth/v1/logout?scope=local',
    {method: 'POST', token: previous.access_token}).catch(() => {});
}

async function token(force = false) {
  if (!session) throw new Error('Entre novamente para acessar os dados do Videira.');
  if (!force && session.expiresAt - Date.now() > 60000) return session.access_token;
  const active = session;
  refreshInFlight ??= (async () => {
    const response = await request('/auth/v1/token?grant_type=refresh_token',
      {method: 'POST', body: {refresh_token: active.refresh_token}});
    if (!response.ok || session !== active) throw new Error('Sua sessão expirou. Entre novamente.');
    remember(await response.json());
    return session.access_token;
  })().finally(() => { refreshInFlight = undefined; });
  return refreshInFlight;
}

async function authenticated(path, options) {
  const response = await request(path, {...options, token: await token()});
  return response.status === 401 ? request(path, {...options, token: await token(true)}) : response;
}

export async function readCatalog() {
  if (!session) throw new Error('Entre novamente para sincronizar.');
  const response = await authenticated(catalog + '?select=' + fields + '&owner_id=eq.' + encodeURIComponent(session.user.id) + '&limit=2');
  if (!response.ok) throw new Error('Não foi possível abrir o catálogo desta conta.');
  const rows = await response.json();
  if (rows.length !== 1 || !Number.isSafeInteger(rows[0].revisao) || !rows[0].produtos || !rows[0].dados)
    throw new Error('A conta ainda não tem um catálogo sincronizado. Abra o Videira no PC com o mesmo usuário.');
  return rows[0];
}

export async function saveCatalog(change) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const snapshot = await readCatalog();
    const patch = change(snapshot);
    if (Object.keys(patch).length === 0) return snapshot;
    const path = catalog + '?owner_id=eq.' + encodeURIComponent(session.user.id) +
      '&revisao=eq.' + snapshot.revisao + '&select=' + fields;
    const response = await authenticated(path, {
      method: 'PATCH', body: {...patch, revisao: snapshot.revisao + 1}, prefer: 'return=representation',
    });
    if (response.status === 409) continue;
    if (!response.ok) throw new Error('O Supabase recusou a gravação. Os dados do formulário continuam disponíveis.');
    const updated = await response.json();
    if (updated.length === 1 && updated[0].revisao === snapshot.revisao + 1) return updated[0];
    if (updated.length !== 0) throw new Error('Não foi possível confirmar esta gravação.');
  }
  throw new Error('O catálogo mudou enquanto você salvava. Atualize e confira os dados.');
}
