"""Python side of the shared TS/Python matchlog parity corpus (task #41)."""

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
    export_to,
    figure_set_hash,
    loads,
    replay,
    slice_record,
    validate_record,
    verify_record,
)

GOLDEN = json.loads((ROOT / "tests" / "fixtures" / "matchlog" / "parity.json").read_text(encoding="utf-8"))


def example(name: str) -> dict:
    return loads((ROOT / "docs" / "matchlog" / "examples" / f"{name}.json").read_text(encoding="utf-8"))


class ParityTest(unittest.TestCase):
    def test_canonicalization_and_figure_hash(self):
        self.assertEqual(canonicalize({"b": 1, "a": [2, "x"], "c": {"z": False, "y": None}}), GOLDEN["canonicalSample"])
        self.assertEqual(figure_set_hash(), GOLDEN["figureSetHash"])

    def test_examples_match_golden(self):
        for name, expected in GOLDEN["examples"].items():
            with self.subTest(name=name):
                record = example(name)
                self.assertEqual(record["checksum"], expected["checksum"])
                self.assertEqual(record["digest"], expected["digest"])
                self.assertEqual([move["seq"] for move in record["moves"]], expected["seqs"])
                self.assertEqual(record["moves"][-1]["snapshotAfter"], expected["lastSnapshot"])
                self.assertTrue(verify_record(record).ok)

    def test_seven_cell_figure_is_schema_valid(self):
        record = example("full")
        move = record["moves"][0]
        move["fig"] = 25
        move["notation"] = "25C0A2"
        move["dots"] = [[8, 0], [10, 2]]
        move["cells"] = [[8, 0], [8, 2], [9, 0], [9, 1], [9, 2], [10, 0], [10, 2]]
        errors: list[str] = []
        self.assertTrue(validate_record(record, errors))
        self.assertEqual(errors, [])

    def test_replay_matches_golden(self):
        state = replay(example("full"))
        self.assertEqual(state.last_seq, GOLDEN["replay"]["lastSeq"])
        self.assertEqual(sorted(state.used_figures), GOLDEN["replay"]["usedFigures"])
        self.assertEqual(sorted(state.cells, key=lambda key: tuple(int(x) for x in key.split(","))), GOLDEN["replay"]["cells"])

    def test_slices_match_golden(self):
        full = example("full")
        stamp = GOLDEN["fixedUpdatedAt"]
        views = {
            "self": slice_record(full, "self", updated_at=stamp),
            "opponent": slice_record(full, "opponent", updated_at=stamp),
            "segment": slice_record(full, "segment", 2, 3, updated_at=stamp),
        }
        for scope, view in views.items():
            with self.subTest(scope=scope):
                expected = GOLDEN["slices"][scope]
                self.assertEqual(view["checksum"], expected["checksum"])
                self.assertEqual(view["digest"], expected["digest"])
                self.assertEqual(view["updatedAt"], expected["updatedAt"])
                self.assertEqual(view["scopeFilter"], expected["scopeFilter"])
                self.assertEqual(view["source"], expected["source"])
                self.assertEqual([move["seq"] for move in view["moves"]], expected["seqs"])

    def test_exports_match_golden(self):
        full = example("full")
        self.assertEqual(export_to(full, "csv"), GOLDEN["exports"]["csv"])
        self.assertEqual(export_to(full, "notation"), GOLDEN["exports"]["notation"])

    def test_tampering_and_duplicate_keys_rejected(self):
        record = example("full")
        record["moves"][0]["notation"] = "01A3"
        result = verify_record(record)
        self.assertFalse(result.ok)
        self.assertTrue(any(error.startswith("checksum:") for error in result.errors))
        with self.assertRaises(ValueError):
            loads('{"format":"puzzlestow-match","format":"x"}')


class CliTest(unittest.TestCase):
    def run_cli(self, *args: str) -> subprocess.CompletedProcess:
        env = dict(os.environ, PYTHONPATH=str(PACKAGE))
        return subprocess.run(
            [sys.executable, "-m", "puzzlestow_matchlog.cli", *args],
            cwd=ROOT, env=env, capture_output=True, text=True,
        )

    def test_validate_replay_slice_export_diff(self):
        full = ROOT / "docs" / "matchlog" / "examples" / "full.json"
        self.assertEqual(self.run_cli("validate", str(full)).returncode, 0)
        replay_result = self.run_cli("replay", str(full))
        self.assertEqual(replay_result.returncode, 0)
        self.assertEqual(json.loads(replay_result.stdout)["lastSeq"], 4)
        sliced = self.run_cli("slice", str(full), "self")
        self.assertEqual(sliced.returncode, 0)
        self.assertEqual(json.loads(sliced.stdout)["scope"], "self")
        exported = self.run_cli("export", str(full), "csv")
        self.assertEqual(exported.returncode, 0)
        self.assertIn("01A2", exported.stdout)
        diff_result = self.run_cli("diff", str(full), str(full))
        self.assertEqual(diff_result.returncode, 0)
        self.assertTrue(json.loads(diff_result.stdout)["same"])


if __name__ == "__main__":
    unittest.main()
