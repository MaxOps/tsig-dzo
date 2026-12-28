DROP TABLE IF EXISTS entries_fts;
DROP TABLE IF EXISTS entries;

CREATE TABLE entries (
  id INTEGER PRIMARY KEY,
  wylie TEXT NOT NULL UNIQUE,
  wylie_lower TEXT NOT NULL,
  tibetan TEXT NOT NULL,
  letter TEXT NOT NULL,
  syllable_count INTEGER NOT NULL,
  in_ry INTEGER NOT NULL,
  in_iw INTEGER NOT NULL,
  in_84000 INTEGER NOT NULL,
  in_tcm INTEGER NOT NULL,
  in_verb INTEGER NOT NULL,
  in_all INTEGER NOT NULL,
  source_count INTEGER NOT NULL,
  preview_ry TEXT NOT NULL,
  preview_iw TEXT NOT NULL,
  preview_84000 TEXT NOT NULL,
  preview_tcm TEXT NOT NULL,
  preview_verb TEXT NOT NULL,
  ry_count INTEGER NOT NULL,
  iw_count INTEGER NOT NULL,
  e84_count INTEGER NOT NULL,
  tcm_count INTEGER NOT NULL,
  verb_count INTEGER NOT NULL,
  ry_json TEXT NOT NULL,
  iw_json TEXT NOT NULL,
  e84_entries_json TEXT NOT NULL,
  e84_skt_json TEXT NOT NULL,
  e84_syn_json TEXT NOT NULL,
  tcm_json TEXT NOT NULL,
  verb_json TEXT NOT NULL,
  verb_info_json TEXT NOT NULL,
  verb_stem_json TEXT NOT NULL,
  ry_text TEXT NOT NULL,
  iw_text TEXT NOT NULL,
  e84_text TEXT NOT NULL,
  verb_text TEXT NOT NULL
);

CREATE INDEX idx_entries_wylie_lower ON entries(wylie_lower);
CREATE INDEX idx_entries_letter_wylie ON entries(letter, wylie_lower);
CREATE INDEX idx_entries_in_all_letter ON entries(in_all, letter, wylie_lower);
CREATE INDEX idx_entries_in_ry_letter ON entries(in_ry, letter, wylie_lower);
CREATE INDEX idx_entries_in_iw_letter ON entries(in_iw, letter, wylie_lower);
CREATE INDEX idx_entries_in_84000_letter ON entries(in_84000, letter, wylie_lower);
CREATE INDEX idx_entries_in_tcm_letter ON entries(in_tcm, letter, wylie_lower);
CREATE INDEX idx_entries_in_verb_letter ON entries(in_verb, letter, wylie_lower);

CREATE VIRTUAL TABLE entries_fts USING fts5(
  wylie,
  ry_text,
  iw_text,
  e84_text,
  verb_text,
  content='entries',
  content_rowid='id',
  tokenize='unicode61'
);

-- Separate table for Dharmamitra definitions of terms absent from all 4 built-in lexicons
CREATE TABLE IF NOT EXISTS custom_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wylie TEXT NOT NULL UNIQUE,
  wylie_lower TEXT NOT NULL UNIQUE,
  tibetan TEXT NOT NULL,
  letter TEXT NOT NULL,
  syllable_count INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'dharmamitra',
  definition TEXT NOT NULL,
  preview TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_custom_entries_wylie_lower ON custom_entries(wylie_lower);
CREATE INDEX IF NOT EXISTS idx_custom_entries_letter_wylie ON custom_entries(letter, wylie_lower);

-- Server-side admin auth configuration (stores salted PBKDF2 hash and signing key; never plaintext passwords)
CREATE TABLE IF NOT EXISTS admin_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
