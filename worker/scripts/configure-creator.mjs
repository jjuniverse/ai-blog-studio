import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME = 'creator-studio';

export async function resolveDatabaseId(env, fetcher = fetch) {
  if (env.CREATOR_D1_DATABASE_ID) {
    if (!UUID.test(env.CREATOR_D1_DATABASE_ID)) throw Error('Invalid CREATOR_D1_DATABASE_ID.');
    return env.CREATOR_D1_DATABASE_ID;
  }
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw Error('Cloudflare deploy credentials are missing. Configure the D1 UUID or credentials.');
  const base = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account) + '/d1/database';
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  async function call(url, init) {
    const response = await fetcher(url, { ...init, headers, signal: AbortSignal.timeout(30000) });
    let value;
    try { value = await response.json(); } catch { throw Error('Cloudflare D1 returned invalid JSON (HTTP ' + response.status + ').'); }
    if (!response.ok || !value.success) {
      const codes = Array.isArray(value.errors) ? value.errors.map(e => Number(e.code)).filter(Number.isFinite).join(', ') : '';
      throw Error('Cloudflare D1 request failed (HTTP ' + response.status + (codes ? ', error ' + codes : '') + '). Check D1 Write permission on the existing deploy token.');
    }
    return value;
  }
  let page = 1;
  const matches = [];
  do {
    const list = await call(base + '?name=' + encodeURIComponent(NAME) + '&per_page=100&page=' + page, { method: 'GET' });
    if (!Array.isArray(list.result)) throw Error('Cloudflare D1 response missing database list.');
    matches.push(...list.result.filter(d => d.name === NAME));
    const totalPages = Number(list.result_info?.total_pages ?? 1);
    if (!Number.isFinite(totalPages) || totalPages > 100) throw Error('Unexpected D1 pagination.');
    if (page >= totalPages) break;
    page++;
  } while (page <= 100);
  if (matches.length > 1) throw Error('Multiple creator-studio databases found. Set CREATOR_D1_DATABASE_ID explicitly.');
  if (matches.length === 1) {
    if (!UUID.test(matches[0].uuid)) throw Error('Existing D1 database UUID is invalid.');
    console.log('Reusing existing creator-studio D1 database.');
    return matches[0].uuid;
  }
  const created = await call(base, { method: 'POST', body: JSON.stringify({ name: NAME }) });
  if (created.result?.name !== NAME || !UUID.test(created.result?.uuid ?? '')) throw Error('D1 creation result did not contain the expected database; inspect the Cloudflare dashboard before retrying.');
  console.log('Created creator-studio D1 database.');
  return created.result.uuid;
}

export function writeCreatorConfig(id) {
  if (!UUID.test(id)) throw Error('Invalid database UUID.');
  const base = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  writeFileSync(new URL('../wrangler.creator.toml', import.meta.url), base + '\n[[d1_databases]]\nbinding = "CREATOR_DB"\ndatabase_name = "' + NAME + '"\ndatabase_id = "' + id + '"\nmigrations_dir = "migrations"\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { writeCreatorConfig(await resolveDatabaseId(process.env)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
