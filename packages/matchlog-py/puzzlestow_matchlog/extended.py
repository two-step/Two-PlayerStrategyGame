"""Extended matchlog capabilities (#44): redaction, share links, metrics, diff/merge."""

from __future__ import annotations

import base64
import copy
import gzip

from .canonical import canonicalize, finalize
from .core import loads


def _anonymous_uuid(value: str) -> str:
    hex_digest = value.removeprefix("sha256:")
    variant = (int(hex_digest[16], 16) & 0x3) | 0x8
    return (
        f"{hex_digest[0:8]}-{hex_digest[8:12]}-4{hex_digest[13:16]}-"
        f"{variant:x}{hex_digest[17:20]}-{hex_digest[20:32]}"
    )


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64url_decode(value: str) -> bytes:
    padded = value + "=" * ((4 - len(value) % 4) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def redact(record: dict, drop_opponent: bool = True, anonymize: bool = True, updated_at: str | None = None) -> dict:
    """Publish a `self` view without opponent moves and/or without the original identity."""
    if record["scope"] != "full":
        raise ValueError("matchlog.redact: redact from a full record")
    identity = _anonymous_uuid(record["digest"]) if anonymize else record["id"]
    moves = [
        copy.deepcopy(move)
        for move in record["moves"]
        if not drop_opponent or move["side"] != "opponent"
    ]
    view = {
        "format": "puzzlestow-match",
        "version": 1,
        "id": identity,
        "createdAt": record["createdAt"],
        "updatedAt": updated_at if updated_at is not None else record["updatedAt"],
        "board": record["board"],
        "figureSet": record["figureSet"],
        "scope": "self" if drop_opponent else record["scope"],
        "moves": moves,
        "checksum": "",
        "digest": "",
    }
    if drop_opponent:
        view["scopeFilter"] = {"side": "self"}
        view["source"] = {"id": identity, "checksum": record["checksum"], "digest": record["digest"]}
    elif record.get("source"):
        source = copy.deepcopy(record["source"])
        source["id"] = _anonymous_uuid(source["id"]) if anonymize else source["id"]
        view["source"] = source
    if record.get("scopeFilter") and not drop_opponent:
        view["scopeFilter"] = copy.deepcopy(record["scopeFilter"])
    return finalize(view)


def share_code(record: dict) -> str:
    """Deterministic base64url share code (PS-CJ bytes, prefix `psm1.`)."""
    return "psm1." + _b64url_encode(canonicalize(record).encode("utf-8"))


def parse_share_code(code: str) -> dict:
    if not code.startswith("psm1."):
        raise ValueError("matchlog.parse_share_code: expected psm1. prefix")
    return loads(_b64url_decode(code[5:]).decode("utf-8"))


def share_link(record: dict) -> str:
    """gzip + base64url share link with a stable header (mtime=0), prefix `psg1.`."""
    raw = canonicalize(record).encode("utf-8")
    return "psg1." + _b64url_encode(gzip.compress(raw, mtime=0))


def parse_share_link(link: str) -> dict:
    if not link.startswith("psg1."):
        raise ValueError("matchlog.parse_share_link: expected psg1. prefix")
    return loads(gzip.decompress(_b64url_decode(link[5:])).decode("utf-8"))


def metrics(record: dict) -> dict:
    """Aggregate response-time, fair-play and dead-cell metrics for review."""
    by_side = {"self": 0, "opponent": 0}
    used: set[int] = set()
    total_response_ms = 0
    max_response_ms = 0
    fair_play_events = 0
    total_new_dead = 0
    max_overhang_permille = 0
    sealed_exit_moves = 0
    for move in record["moves"]:
        by_side[move["side"]] += 1
        used.add(move["fig"])
        response_ms = move["timing"]["responseMs"]
        total_response_ms += response_ms
        max_response_ms = max(max_response_ms, response_ms)
        fair_play_events += 1 if move["result"]["fairPlay"] else 0
        total_new_dead += move["result"]["newDead"]
        max_overhang_permille = max(max_overhang_permille, move["result"]["overhangPermille"])
        sealed_exit_moves += 1 if move["result"]["sealsExit"] else 0
    return {
        "moves": len(record["moves"]),
        "bySide": by_side,
        "totalResponseMs": total_response_ms,
        "avgResponseMs": total_response_ms // len(record["moves"]) if record["moves"] else 0,
        "maxResponseMs": max_response_ms,
        "fairPlayEvents": fair_play_events,
        "totalNewDead": total_new_dead,
        "maxOverhangPermille": max_overhang_permille,
        "sealedExitMoves": sealed_exit_moves,
        "usedFigures": sorted(used),
        "digest": record["digest"],
    }


def diff(left: dict, right: dict) -> dict:
    """Compare checksums and seq-level changes (same contract as the TS library)."""
    a = {move["seq"]: move for move in left["moves"]}
    b = {move["seq"]: move for move in right["moves"]}
    return {
        "same": left["checksum"] == right["checksum"],
        "checksumLeft": left["checksum"],
        "checksumRight": right["checksum"],
        "addedSeq": sorted(seq for seq in b if seq not in a),
        "removedSeq": sorted(seq for seq in a if seq not in b),
        "changedSeq": sorted(seq for seq in a if seq in b and canonicalize(a[seq]) != canonicalize(b[seq])),
    }


def merge(left: dict, right: dict, strategy: str = "error", updated_at: str | None = None) -> dict:
    """Merge two full records; equal seq with different content is a conflict."""
    if left["scope"] != "full" or right["scope"] != "full":
        raise ValueError("matchlog.merge: merge two full records")
    if strategy not in ("error", "left", "right"):
        raise ValueError(f"matchlog.merge: unknown strategy {strategy}")
    merged: dict[int, dict] = {move["seq"]: copy.deepcopy(move) for move in left["moves"]}
    for move in right["moves"]:
        existing = merged.get(move["seq"])
        if existing is None:
            merged[move["seq"]] = copy.deepcopy(move)
            continue
        if canonicalize(existing) == canonicalize(move):
            continue
        if strategy == "error":
            raise ValueError(f"matchlog.merge: conflicting move at seq {move['seq']}")
        if strategy == "right":
            merged[move["seq"]] = copy.deepcopy(move)
    result = copy.deepcopy(left)
    result["updatedAt"] = updated_at if updated_at is not None else left["updatedAt"]
    result["moves"] = [merged[seq] for seq in sorted(merged)]
    return finalize(result)
