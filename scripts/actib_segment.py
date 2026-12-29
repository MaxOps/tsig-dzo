#!/usr/bin/env python3
"""
ACTib-style Tibetan word segmentation for tsig-dzo.

Uses Botok (same tokenizer backend as mariekemeelen/actib) to cut Tibetan
Unicode or Wylie into dictionary-oriented words. Output is JSON on stdout:

  {"ok": true, "tokens": [{"text": "...", "wylie": "...", "pos": "..."}], "engine": "botok"}

Requires: pip install botok pyewts

Usage:
  python scripts/actib_segment.py --text "བཅོམ་ལྡན་འདས་ཀྱིས་བཀའ་སྩལ་པ།"
  python scripts/actib_segment.py --text "bcom ldan 'das kyis bka' stsal pa/" --wylie
  echo "..." | python scripts/actib_segment.py --stdin
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any, Dict, List


def _load_botok():
    try:
        from botok import WordTokenizer
        from botok.config import Config
        from pathlib import Path
    except ImportError as e:
        raise SystemExit(
            json.dumps(
                {
                    "ok": False,
                    "error": "botok is not installed. Run: pip install botok pyewts",
                    "detail": str(e),
                },
                ensure_ascii=False,
            )
        )
    config = Config(dialect_name="general", base_path=Path.home())
    return WordTokenizer(config=config)


def _to_wylie(text: str) -> str:
    try:
        import pyewts

        converter = pyewts.pyewts()
        return converter.toWylie(text).replace("_", " ").strip()
    except Exception:
        return text


def _looks_tibetan(text: str) -> bool:
    return any("\u0f00" <= ch <= "\u0fff" for ch in text)


def segment(text: str, split_affixes: bool = True) -> List[Dict[str, Any]]:
    wt = _load_botok()
    # Botok expects Tibetan Unicode for best results
    unicode_text = text
    if not _looks_tibetan(text):
        try:
            import pyewts

            converter = pyewts.pyewts()
            unicode_text = converter.toUnicode(text)
        except Exception:
            unicode_text = text

    tokens = wt.tokenize(unicode_text, split_affixes=split_affixes)
    out: List[Dict[str, Any]] = []
    for t in tokens:
        surface = (getattr(t, "text", None) or str(t) or "").strip()
        if not surface:
            continue
        pos = getattr(t, "pos", None) or getattr(t, "tag", None) or ""
        wylie = _to_wylie(surface) if _looks_tibetan(surface) else surface
        out.append(
            {
                "text": surface,
                "wylie": wylie.replace("_", " ").strip(),
                "pos": str(pos) if pos else "",
                "is_punct": str(pos).lower() in ("punct", "punc", "punctuation"),
            }
        )
    return out


def main(argv: List[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="ACTib/Botok segmenter for tsig-dzo")
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--text", "-t", help="Input text (Tibetan Unicode or Wylie)")
    src.add_argument("--stdin", action="store_true", help="Read text from stdin")
    p.add_argument(
        "--split-affixes",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Split fused particles (default: true, ACTib-style)",
    )
    args = p.parse_args(argv)

    text = sys.stdin.read() if args.stdin else (args.text or "")
    text = text.strip()
    if not text:
        print(json.dumps({"ok": False, "error": "empty input"}, ensure_ascii=False))
        return 1

    try:
        tokens = segment(text, split_affixes=bool(args.split_affixes))
        print(
            json.dumps(
                {"ok": True, "tokens": tokens, "engine": "botok", "actib_compatible": True},
                ensure_ascii=False,
            )
        )
        return 0
    except SystemExit:
        raise
    except Exception as e:
        print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
