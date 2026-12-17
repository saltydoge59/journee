-- When each photo was taken: the camera's EXIF DateTimeOriginal as local wall-clock time
-- ("2026-12-17T14:03:22", no time zone), read on the device before upload. NULL when the
-- file had none (screenshots, edited or downloaded images) and for photos added before this.
ALTER TABLE photos ADD COLUMN taken_at TEXT;
