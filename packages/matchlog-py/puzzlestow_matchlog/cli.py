"""Command-line interface: validate | replay | slice | export | diff."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .core import (
    diff,
    dumps,
    export_to,
    loads,
    replay,
    slice_record,
    verify_record,
)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="puzzlestow-matchlog")
    sub = parser.add_subparsers(dest="command", required=True)

    validate = sub.add_parser("validate", help="check structure, checksums and replay")
    validate.add_argument("record", type=Path)

    replay_cmd = sub.add_parser("replay", help="replay a full record through the rules")
    replay_cmd.add_argument("record", type=Path)

    slice_cmd = sub.add_parser("slice", help="create a self/opponent/segment view")
    slice_cmd.add_argument("record", type=Path)
    slice_cmd.add_argument("scope", choices=("full", "self", "opponent", "segment"))
    slice_cmd.add_argument("--from", dest="from_seq", type=int)
    slice_cmd.add_argument("--to", dest="to_seq", type=int)

    export = sub.add_parser("export", help="export json|csv|markdown|html|notation")
    export.add_argument("record", type=Path)
    export.add_argument("format", choices=("json", "csv", "markdown", "html", "notation"))

    diff_cmd = sub.add_parser("diff", help="compare two records by seq and checksum")
    diff_cmd.add_argument("left", type=Path)
    diff_cmd.add_argument("right", type=Path)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.command == "diff":
            result = diff(loads(args.left.read_text(encoding="utf-8")), loads(args.right.read_text(encoding="utf-8")))
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 0 if result["same"] else 1
        record = loads(args.record.read_text(encoding="utf-8"))
        if args.command == "validate":
            result = verify_record(record)
            print(json.dumps({"ok": result.ok, "errors": result.errors}, ensure_ascii=False, indent=2))
            return 0 if result.ok else 1
        if args.command == "replay":
            state = replay(record)
            print(json.dumps({
                "lastSeq": state.last_seq,
                "usedFigures": sorted(state.used_figures),
                "cells": sorted(state.cells, key=lambda key: tuple(int(x) for x in key.split(","))),
            }, ensure_ascii=False, indent=2))
            return 0
        if args.command == "slice":
            print(dumps(slice_record(record, args.scope, args.from_seq, args.to_seq)), end="")
            return 0
        print(export_to(record, args.format), end="")
        return 0
    except (OSError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
