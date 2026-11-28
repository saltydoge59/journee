-- Ask chat history. messages is a JSON array of {role, content, sources?}.
-- ponytail: one JSON blob per chat; split into a messages table if chats need search or partial loads.
CREATE TABLE chats (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  title      TEXT NOT NULL,
  messages   TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_chats_user_updated ON chats (user_id, updated_at);
