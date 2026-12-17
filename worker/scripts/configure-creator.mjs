import { readFileSync, writeFileSync } from 'node:fs';
const id=process.env.CREATOR_D1_DATABASE_ID;
if(!id||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))throw Error('Set CREATOR_D1_DATABASE_ID to the actual Cloudflare D1 database UUID before deploy.');
const base=readFileSync(new URL('../wrangler.toml',import.meta.url),'utf8');
writeFileSync(new URL('../wrangler.creator.toml',import.meta.url),base+'\n[[d1_databases]]\nbinding = "CREATOR_DB"\ndatabase_name = "creator-studio"\ndatabase_id = "'+id+'"\nmigrations_dir = "migrations"\n');
