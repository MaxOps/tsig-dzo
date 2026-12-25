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
  in_all INTEGER NOT NULL,
  source_count INTEGER NOT NULL,
  preview_ry TEXT NOT NULL,
  preview_iw TEXT NOT NULL,
  preview_84000 TEXT NOT NULL,
  preview_tcm TEXT NOT NULL,
  ry_count INTEGER NOT NULL,
  iw_count INTEGER NOT NULL,
  e84_count INTEGER NOT NULL,
  tcm_count INTEGER NOT NULL,
  ry_json TEXT NOT NULL,
  iw_json TEXT NOT NULL,
  e84_entries_json TEXT NOT NULL,
  e84_skt_json TEXT NOT NULL,
  e84_syn_json TEXT NOT NULL,
  tcm_json TEXT NOT NULL,
  ry_text TEXT NOT NULL,
  iw_text TEXT NOT NULL,
  e84_text TEXT NOT NULL
);

CREATE INDEX idx_entries_wylie_lower ON entries(wylie_lower);
CREATE INDEX idx_entries_letter_wylie ON entries(letter, wylie_lower);
CREATE INDEX idx_entries_in_all_letter ON entries(in_all, letter, wylie_lower);
CREATE INDEX idx_entries_in_ry_letter ON entries(in_ry, letter, wylie_lower);
CREATE INDEX idx_entries_in_iw_letter ON entries(in_iw, letter, wylie_lower);
CREATE INDEX idx_entries_in_84000_letter ON entries(in_84000, letter, wylie_lower);
CREATE INDEX idx_entries_in_tcm_letter ON entries(in_tcm, letter, wylie_lower);

CREATE VIRTUAL TABLE entries_fts USING fts5(
  wylie,
  ry_text,
  iw_text,
  e84_text,
  content='entries',
  content_rowid='id',
  tokenize='unicode61'
);
