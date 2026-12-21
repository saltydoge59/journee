-- When each day's entry was last edited, by the editing device's clock (ISO 8601 UTC,
-- "2026-12-21T09:14:03.120Z"). Saves can wait on a device while it's offline, so a save
-- older than the stored edited_at is ignored rather than overwriting newer text.
-- NULL for entries not edited since this column was added.
ALTER TABLE logs ADD COLUMN edited_at TEXT;
