"""Python side of the extended matchlog corpus (task #44)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PACKAGE = ROOT / "packages" / "matchlog-py"
sys.path.insert(0, str(PACKAGE))

from puzzlestow_matchlog import (  # noqa: E402
    canonicalize,
    diff,
    loads,
    merge,
    metrics,
    parse_share_code,
    parse_share_link,
    redact,
    sha256_label,
    share_code,
    share_link,
    slice_record,
    verify_record,
)

GOLDEN = json.loads((ROOT / "tests" / "fixtures" / "matchlog" / "extended.json").read_text(encoding="utf-8"))
FULL = loads((ROOT / "docs" / "matchlog" / "examples" / "full.json").read_text(encoding="utf-8"))
SELF = loads((ROOT / "docs" / "matchlog" / "examples" / "self.json").read_text(encoding="utf-8"))


class ExtendedTest(unittest.TestCase):
    def test_redact_matches_golden(self):
        red = redact(FULL, drop_opponent=True, anonymize=True, updated_at=GOLDEN["fixedUpdatedAt"])
        expected = GOLDEN["redacted"]
        self.assertEqual(red["id"], expected["id"])
        self.assertEqual(red["checksum"], expected["checksum"])
        self.assertEqual(red["digest"], expected["digest"])
        self.assertEqual(red["scope"], expected["scope"])
        self.assertEqual([move["seq"] for move in red["moves"]], expected["seqs"])
        self.assertTrue(verify_record(red, FULL).ok)

    def test_share_code_and_link_round_trip(self):
        code = share_code(FULL)
        self.assertEqual(code, GOLDEN["shareCode"])
        self.assertEqual(parse_share_code(code)["checksum"], FULL["checksum"])
        link = share_link(FULL)
        self.assertTrue(link.startswith("psg1."))
        restored = parse_share_link(link)
        self.assertEqual(sha256_label(canonicalize(restored)), GOLDEN["shareLinkCanonicalHash"])
        self.assertEqual(restored["checksum"], FULL["checksum"])

    def test_metrics_and_diff_match_golden(self):
        self.assertEqual(metrics(FULL), GOLDEN["metrics"])
        self.assertEqual(diff(FULL, SELF), GOLDEN["diffFullSelf"])

    def test_merge_matches_golden(self):
        short = slice_record(FULL, "full", 1, 3, updated_at=GOLDEN["fixedUpdatedAt"])
        merged = merge(FULL, short, updated_at=GOLDEN["fixedUpdatedAt"])
        self.assertEqual(merged["checksum"], GOLDEN["merge"]["checksum"])
        self.assertEqual(merged["digest"], GOLDEN["merge"]["digest"])
        self.assertEqual([move["seq"] for move in merged["moves"]], GOLDEN["merge"]["seqs"])
        self.assertTrue(verify_record(merged).ok)

    def test_conflicting_merge_rejected(self):
        import copy
        conflicting = copy.deepcopy(FULL)
        conflicting["moves"][0]["timing"]["responseMs"] += 1
        with self.assertRaises(ValueError):
            merge(FULL, conflicting)

    def test_cli_exposes_extended_commands(self):
        example = ROOT / "docs" / "matchlog" / "examples" / "full.json"
        env = dict(os.environ, PYTHONPATH=str(PACKAGE))
        cases = [
            ["redact", str(example)],
            ["share", str(example)],
            ["share", "--gzip", str(example)],
            ["metrics", str(example)],
            ["merge", str(example), str(example)],
        ]
        for args in cases:
            with self.subTest(args=args):
                run = subprocess.run(
                    [sys.executable, "-m", "puzzlestow_matchlog.cli", *args],
                    cwd=ROOT, env=env, capture_output=True, text=True,
                )
                self.assertEqual(run.returncode, 0, run.stderr)
                self.assertTrue(run.stdout.strip())


if __name__ == "__main__":
    unittest.main()
