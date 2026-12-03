"""Public API: loads/dumps, replay, slice, verify, snapshots, exports, diff."""

from __future__ import annotations

import html
import json
from datetime import datetime, timezone

from .canonical import base_of, digest_base_of, finalize, sha256_label
from .figures import FIGURES_V1, FIGURE_BY_ID, figure_set_hash
from .model import ReplayResult, Snapshot, VerifyResult
from .rules import (
    cell_key,
    check_placement,
    compute_dead_cells,
    parse_notation,
    placement_from_anchor,
    placement_from_dots,
)
from .validate import validate_record

ExportFormat = str

_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _parse_time(value: str) -> int:
    """Exact integer milliseconds since the epoch (no float rounding)."""
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    delta = moment.astimezone(timezone.utc) - _EPOCH
    return delta.days * 86_400_000 + delta.seconds * 1_000 + delta.microseconds // 1_000


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _sorted_cells(cells: list[list[int]]) -> list[list[int]]:
    return sorted(cells, key=lambda cell: (cell[0], cell[1]))


def _sorted_keys(keys: list[str]) -> list[str]:
    return sorted(keys, key=lambda key: tuple(int(x) for x in key.split(",")))


def canonical_response_ms(timing: dict) -> int:
    t0, t1 = _parse_time(timing["requestedAt"]), _parse_time(timing["answeredAt"])
    if t1 < t0:
        raise ValueError("matchlog: requestedAt/answeredAt must be ordered ISO timestamps")
    if not timing.get("qualification"):
        expected = int(t1 - t0)
        if timing["responseMs"] != expected:
            raise ValueError(f"matchlog: responseMs must be {expected} for a non-qualification move")
        return expected
    if not timing.get("responseRequestedAt") or not timing.get("responseAnsweredAt"):
        raise ValueError("matchlog: qualification moves need both response timestamps")
    t2 = _parse_time(timing["responseRequestedAt"])
    t3 = _parse_time(timing["responseAnsweredAt"])
    if t2 < t1 or t3 < t2:
        raise ValueError("matchlog: response timestamps must be non-decreasing")
    expected = int(t1 - t0 + (t3 - t2))
    if timing["responseMs"] != expected:
        raise ValueError(f"matchlog: responseMs must be {expected} (two think intervals)")
    return expected


def loads(text: str, verify: bool = True) -> dict:
    def reject_duplicates(pairs: list[tuple[str, object]]) -> dict:
        result: dict = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f'matchlog.loads: duplicate JSON key "{key}"')
            result[key] = value
        return result

    record = json.loads(text, object_pairs_hook=reject_duplicates)
    errors: list[str] = []
    if not validate_record(record, errors):
        raise ValueError(f"matchlog.loads: invalid record: {'; '.join(errors)}")
    if verify:
        result = verify_record(record)
        if not result.ok:
            raise ValueError(f"matchlog.loads: verification failed: {'; '.join(result.errors)}")
    return record


def dumps(record: dict, indent: int | None = 2, trailing_newline: bool = True) -> str:
    text = json.dumps(record, ensure_ascii=False, indent=indent)
    return text + "\n" if trailing_newline else text


def replay(record: dict) -> ReplayResult:
    errors: list[str] = []
    if not validate_record(record, errors):
        raise ValueError(f"matchlog.replay: invalid record: {'; '.join(errors)}")
    if record["scope"] != "full":
        raise ValueError("matchlog.replay: full replay requires scope: full")
    filled: set[str] = set()
    used: set[int] = set()
    for move in record["moves"]:
        seq = move["seq"]
        if move["fig"] in used:
            raise ValueError(f"matchlog.replay: figure {move['fig']} used twice at seq {seq}")
        used.add(move["fig"])
        figure = FIGURE_BY_ID.get(move["fig"])
        if figure is None:
            raise ValueError(f"matchlog.replay: unknown figure {move['fig']}")
        fig_id, points = parse_notation(move["notation"], record["board"]["rows"])
        if fig_id != move["fig"]:
            raise ValueError(f"matchlog.replay: notation figure mismatch at seq {seq}")
        if points != [tuple(dots) for dots in move["dots"]]:
            raise ValueError(f"matchlog.replay: notation dots mismatch at seq {seq}")
        cells = (
            placement_from_dots(figure, points)
            if len(points) > 1
            else placement_from_anchor(figure, 0, points[0])
        )
        if cells is None or _sorted_cells([list(cell) for cell in cells]) != _sorted_cells(move["cells"]):
            raise ValueError(f"matchlog.replay: cells do not match notation at seq {seq}")
        canonical_response_ms(move["timing"])

        dead_before = len(compute_dead_cells(filled, record["board"]["rows"]))
        check = check_placement(cells, filled, record["board"]["rows"], move["result"]["fairPlay"])
        if not check["ok"]:
            raise ValueError(f"matchlog.replay: illegal move {seq}: {check.get('reason', 'rejected')}")
        for row, col in cells:
            filled.add(cell_key(row, col))
        dead_after = len(compute_dead_cells(filled, record["board"]["rows"]))
        expected = {
            "ok": True,
            "overhangPermille": int(check["overhangRatio"] * 1000 + 0.5),
            "sealsExit": bool(check["sealsExit"]),
            "newDead": dead_after - dead_before,
        }
        for key, value in expected.items():
            if move["result"][key] != value:
                raise ValueError(f"matchlog.replay: result.{key} mismatch at seq {seq}")
        snapshot = _sorted_keys(list(filled))
        if snapshot != move["snapshotAfter"]:
            raise ValueError(f"matchlog.replay: snapshotAfter mismatch at seq {seq}")
    return ReplayResult(filled, used, record["moves"][-1]["seq"] if record["moves"] else 0)


def verify_record(record: dict, source_record: dict | None = None) -> VerifyResult:
    errors: list[str] = []
    if not validate_record(record, errors):
        return VerifyResult(False, errors)
    expected_checksum = sha256_label(base_of(record))
    expected_digest = sha256_label(digest_base_of(record))
    if record["checksum"] != expected_checksum:
        errors.append(f"checksum: expected {expected_checksum}")
    if record["digest"] != expected_digest:
        errors.append(f"digest: expected {expected_digest}")
    if record["figureSet"]["hash"] != figure_set_hash():
        errors.append("figureSet.hash: does not match the bundled 27-figure set")

    for move in record["moves"]:
        try:
            canonical_response_ms(move["timing"])
        except ValueError as error:
            errors.append(f"moves[{move['seq']}].timing: {error}")
        stamps = [
            _parse_time(move["timing"][key])
            for key in ("requestedAt", "answeredAt", "responseRequestedAt", "responseAnsweredAt")
            if key in move["timing"]
        ]
        if any(b < a for a, b in zip(stamps, stamps[1:])):
            errors.append(f"moves[{move['seq']}].timing: timestamps not ordered")

    if record["scope"] == "full":
        try:
            replay(record)
        except ValueError as error:
            errors.append(f"replay: {error}")
    elif source_record is not None:
        source = record.get("source") or {}
        if source.get("checksum") != source_record["checksum"] or source.get("digest") != source_record["digest"]:
            errors.insert(0, "source: checksum/digest do not match the supplied full record")
    return VerifyResult(not errors, errors)


def slice_record(
    record: dict,
    scope: str,
    from_seq: int | None = None,
    to_seq: int | None = None,
    updated_at: str | None = None,
) -> dict:
    if record["scope"] != "full":
        raise ValueError("matchlog.slice: slice from a full record")
    start = from_seq if from_seq is not None else 1
    end = to_seq if to_seq is not None else 9007199254740991
    if scope == "full":
        scope_filter: dict | None = None
    elif scope in ("self", "opponent"):
        scope_filter = {"side": scope}
    elif scope == "segment":
        if from_seq is None or to_seq is None:
            raise ValueError("matchlog.slice: segment needs from and to")
        scope_filter = {"from": start, "to": end}
    else:
        raise ValueError(f"matchlog.slice: unknown scope {scope}")

    moves = []
    for move in record["moves"]:
        matches = move["seq"] >= start and move["seq"] <= end if scope == "segment" else (
            move["side"] == scope if scope in ("self", "opponent") else True
        )
        if matches:
            moves.append(json.loads(json.dumps(move)))
    view = {
        "format": "puzzlestow-match", "version": 1, "id": record["id"],
        "createdAt": record["createdAt"], "updatedAt": updated_at or _now(),
        "board": record["board"], "figureSet": record["figureSet"], "scope": scope,
        "moves": moves, "checksum": "", "digest": "",
    }
    if scope_filter is not None:
        view["scopeFilter"] = scope_filter
    if scope != "full":
        view["source"] = {"id": record["id"], "checksum": record["checksum"], "digest": record["digest"]}
    return finalize(view)


def take_snapshot(record: dict, seq: int | None = None) -> Snapshot:
    move = (
        record["moves"][-1] if seq is None
        else next((item for item in record["moves"] if item["seq"] == seq), None)
    )
    return Snapshot(move["seq"] if move else 0, list(move["snapshotAfter"]) if move else [])


def apply_snapshot(record: dict, snapshot: Snapshot) -> dict:
    last = take_snapshot(record)
    if snapshot.seq < 0 or snapshot.seq > last.seq:
        raise ValueError("matchlog.applySnapshot: snapshot seq outside the record")
    checkpoint: list[str] = [] if snapshot.seq == 0 else next(
        move["snapshotAfter"] for move in record["moves"] if move["seq"] == snapshot.seq
    )
    if _sorted_keys(checkpoint) != _sorted_keys(snapshot.cells):
        raise ValueError("matchlog.applySnapshot: snapshot cells do not match the record")
    return slice_record(record, "segment", snapshot.seq + 1, last.seq)


def export_to(record: dict, format: ExportFormat) -> str:
    if format == "json":
        return dumps(record)
    if format == "csv":
        rows = ["seq,side,fig,notation,responseMs,ok,newDead,sealsExit"]
        rows.extend(
            ",".join(str(value) for value in (
                m["seq"], m["side"], m["fig"], m["notation"], m["timing"]["responseMs"],
                str(m["result"]["ok"]).lower(), m["result"]["newDead"], str(m["result"]["sealsExit"]).lower(),
            ))
            for m in record["moves"]
        )
        return "\n".join(rows)
    if format == "markdown":
        lines = [
            f"# PuzzleStow match {record['id']}", "",
            f"Scope: {record['scope']} · Board: {record['board']['rows']}×{record['board']['cols']} · {record['board']['mode']}", "",
            "| Seq | Side | Figure | Notation | Response ms | OK | New dead | Seals exit |",
            "|---:|---|---:|---|---:|:---:|---:|:---:|",
        ]
        for move in record["moves"]:
            lines.append(
                f"| {move['seq']} | {move['side']} | F{move['fig']:02d} | {move['notation']} | "
                f"{move['timing']['responseMs']} | {'✓' if move['result']['ok'] else '✗'} | "
                f"{move['result']['newDead']} | {'✓' if move['result']['sealsExit'] else '✗'} |"
            )
        return "\n".join(lines)
    if format == "html":
        rows = "".join(
            f"<tr><td>{m['seq']}</td><td>{html.escape(m['side'])}</td><td>F{m['fig']:02d}</td>"
            f"<td>{html.escape(m['notation'])}</td><td>{m['timing']['responseMs']}</td>"
            f"<td>{'OK' if m['result']['ok'] else 'FAIL'}</td></tr>"
            for m in record["moves"]
        )
        return (
            "<table><thead><tr><th>Seq</th><th>Side</th><th>Figure</th><th>Notation</th>"
            f"<th>Response ms</th><th>Result</th></tr></thead><tbody>{rows}</tbody></table>"
        )
    lines = [
        '[Event "PuzzleStow"]',
        f'[Set "{record["figureSet"]["id"]}"]',
        f'[Board "{record["board"]["rows"]}x{record["board"]["cols"]} {record["board"]["mode"]}"]',
        f'[Scope "{record["scope"]}"]',
        "",
    ]
    for index, move in enumerate(record["moves"], start=1):
        suffix = " {seals-exit}" if move["result"]["sealsExit"] else ""
        lines.append(
            f"{index}. {'W' if move['side'] == 'self' else 'B'} {move['notation']} "
            f"{{fig:{move['fig']} response:{move['timing']['responseMs']}ms}}{suffix}"
        )
    return "\n".join(lines)


def migrate(record: dict) -> dict:
    errors: list[str] = []
    if not validate_record(record, errors):
        raise ValueError(f"matchlog.migrate: invalid record: {'; '.join(errors)}")
    if record["version"] != 1:
        raise ValueError(f"matchlog.migrate: unsupported version {record['version']}")
    return finalize(record)


def diff(left: dict, right: dict) -> dict:
    a = {move["seq"]: move for move in left["moves"]}
    b = {move["seq"]: move for move in right["moves"]}
    return {
        "same": left["checksum"] == right["checksum"],
        "checksumLeft": left["checksum"],
        "checksumRight": right["checksum"],
        "addedSeq": sorted(set(b) - set(a)),
        "removedSeq": sorted(set(a) - set(b)),
        "changedSeq": sorted(seq for seq in set(a) & set(b) if a[seq] != b[seq]),
    }
