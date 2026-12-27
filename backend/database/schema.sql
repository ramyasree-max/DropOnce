CREATE TABLE IF NOT EXISTS shares(id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, owner_hash TEXT,
 content_type TEXT NOT NULL CHECK(content_type IN('message','file')), message_content TEXT, stored_filename TEXT,
 original_filename TEXT, mime_type TEXT, file_size INTEGER, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 max_views INTEGER, view_count INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE IF NOT EXISTS share_access_logs(id INTEGER PRIMARY KEY, share_id INTEGER NOT NULL REFERENCES shares(id) ON DELETE CASCADE,
 accessed_at INTEGER NOT NULL, access_status TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS i_shares ON shares(status,expires_at);
CREATE INDEX IF NOT EXISTS i_owner ON shares(owner_hash);
CREATE INDEX IF NOT EXISTS i_logs ON share_access_logs(share_id);
PRAGMA user_version=1;
