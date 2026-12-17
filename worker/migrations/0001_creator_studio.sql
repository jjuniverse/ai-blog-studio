CREATE TABLE IF NOT EXISTS creator_sources (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL CHECK(project IN ('todaypick','naru')),
  topic_key TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sources_json TEXT NOT NULL,
  brief TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL,
  created_at TEXT NOT NULL,
  available_at TEXT NOT NULL,
  UNIQUE(project, topic_key)
);
CREATE TABLE IF NOT EXISTS creator_jobs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES creator_sources(id),
  kind TEXT NOT NULL,
  agent TEXT NOT NULL CHECK(agent IN ('dot','bird','pickle')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','review','approved','failed')),
  available_at TEXT NOT NULL,
  lease_until TEXT,
  lease_token TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  result_json TEXT,
  error TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(source_id,kind)
);
CREATE INDEX IF NOT EXISTS creator_jobs_queue ON creator_jobs(agent,status,available_at);
CREATE TABLE IF NOT EXISTS creator_publications (
  job_id TEXT NOT NULL REFERENCES creator_jobs(id),
  channel TEXT NOT NULL,
  url TEXT NOT NULL,
  published_at TEXT NOT NULL,
  PRIMARY KEY(job_id,channel),
  UNIQUE(channel,url)
);
