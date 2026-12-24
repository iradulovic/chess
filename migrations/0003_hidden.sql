-- Players can choose not to appear on the page that shows who is online.
ALTER TABLE users ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
