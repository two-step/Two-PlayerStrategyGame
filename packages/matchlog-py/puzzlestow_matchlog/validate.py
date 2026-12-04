"""Strict structural validation of a v1 record (mirrors validate.ts)."""

from __future__ import annotations

import re

HASH = re.compile(r"^sha256:[0-9a-f]{64}$")
TIMESTAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(Z|[+-]\d{2}:\d{2})$")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
NOTATION = re.compile(r"^(0[1-9]|1[0-9]|2[0-7])(?:[A-K](?:[0-9]|1[0-4])){1,2}$")
CELL_KEY = re.compile(r"^(?:[0-9]|10),(?:[0-9]|1[0-4])$")

ROOT_KEYS = {
    "format", "version", "id", "createdAt", "updatedAt", "board", "figureSet",
    "scope", "scopeFilter", "source", "moves", "checksum", "digest",
}
ROOT_REQUIRED = ROOT_KEYS - {"scopeFilter", "source"}
MOVE_KEYS = {"seq", "side", "fig", "notation", "dots", "cells", "result", "timing", "snapshotAfter"}
RESULT_KEYS = {"ok", "reason", "overhangPermille", "fairPlay", "newDead", "sealsExit"}
TIMING_KEYS = {"requestedAt", "answeredAt", "responseRequestedAt", "responseAnsweredAt", "responseMs", "qualification"}
TIMING_REQUIRED = {"requestedAt", "answeredAt", "responseMs", "qualification"}


def is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def exact_keys(value: dict, allowed: set[str], required: set[str], path: str, errors: list[str]) -> None:
    for key in sorted(required - value.keys()):
        errors.append(f"{path}.{key}: missing")
    for key in sorted(value.keys() - allowed):
        errors.append(f"{path}.{key}: unknown field")


def check_cell(value: object, path: str, errors: list[str]) -> None:
    if not isinstance(value, list) or len(value) != 2 or not all(is_int(x) for x in value):
        errors.append(f"{path}: expected [row, col] integers")
        return
    if not 0 <= value[0] <= 10:
        errors.append(f"{path}: row out of 0..10")
    if not 0 <= value[1] <= 14:
        errors.append(f"{path}: col out of 0..14")


def check_cell_list(value: object, path: str, errors: list[str], maximum: int) -> None:
    if not isinstance(value, list) or not 1 <= len(value) <= maximum:
        errors.append(f"{path}: expected 1..{maximum} cells")
        return
    for index, cell in enumerate(value):
        check_cell(cell, f"{path}[{index}]", errors)


def check_move(value: object, path: str, errors: list[str]) -> None:
    if not isinstance(value, dict):
        errors.append(f"{path}: expected object")
        return
    exact_keys(value, MOVE_KEYS, MOVE_KEYS, path, errors)
    if not is_int(value.get("seq")) or value.get("seq", 0) < 1:
        errors.append(f"{path}.seq: expected positive integer")
    if value.get("side") not in ("self", "opponent"):
        errors.append(f"{path}.side: expected self or opponent")
    if not is_int(value.get("fig")) or not 1 <= value.get("fig", 0) <= 27:
        errors.append(f"{path}.fig: expected 1..27")
    notation = value.get("notation")
    if not isinstance(notation, str) or not NOTATION.match(notation):
        errors.append(f"{path}.notation: bad notation")
    check_cell_list(value.get("dots"), f"{path}.dots", errors, 2)
    check_cell_list(value.get("cells"), f"{path}.cells", errors, 7)

    result = value.get("result")
    if not isinstance(result, dict):
        errors.append(f"{path}.result: expected object")
    else:
        exact_keys(result, RESULT_KEYS, RESULT_KEYS, f"{path}.result", errors)
        if not isinstance(result.get("ok"), bool):
            errors.append(f"{path}.result.ok: expected boolean")
        if result.get("reason") is not None and not isinstance(result.get("reason"), str):
            errors.append(f"{path}.result.reason: expected string or null")
        if not is_int(result.get("overhangPermille")) or not 0 <= result["overhangPermille"] <= 1000:
            errors.append(f"{path}.result.overhangPermille: expected integer 0..1000")
        for key in ("fairPlay", "sealsExit"):
            if not isinstance(result.get(key), bool):
                errors.append(f"{path}.result.{key}: expected boolean")
        if not is_int(result.get("newDead")) or result.get("newDead", -1) < 0:
            errors.append(f"{path}.result.newDead: expected non-negative integer")

    timing = value.get("timing")
    if not isinstance(timing, dict):
        errors.append(f"{path}.timing: expected object")
    else:
        exact_keys(timing, TIMING_KEYS, TIMING_REQUIRED, f"{path}.timing", errors)
        for key in ("requestedAt", "answeredAt", "responseRequestedAt", "responseAnsweredAt"):
            if key in timing and (not isinstance(timing[key], str) or not TIMESTAMP.match(timing[key])):
                errors.append(f"{path}.timing.{key}: expected ISO timestamp with milliseconds and offset")
        if not is_int(timing.get("responseMs")) or timing.get("responseMs", -1) < 0:
            errors.append(f"{path}.timing.responseMs: expected non-negative integer")
        if not isinstance(timing.get("qualification"), bool):
            errors.append(f"{path}.timing.qualification: expected boolean")
        if timing.get("qualification") is True:
            for key in ("responseRequestedAt", "responseAnsweredAt"):
                if key not in timing:
                    errors.append(f"{path}.timing.{key}: required for qualification moves")

    snapshots = value.get("snapshotAfter")
    if not isinstance(snapshots, list):
        errors.append(f"{path}.snapshotAfter: expected array")
    else:
        for index, key in enumerate(snapshots):
            if not isinstance(key, str) or not CELL_KEY.match(key):
                errors.append(f"{path}.snapshotAfter[{index}]: bad cell key")
        if len(set(snapshots)) != len(snapshots):
            errors.append(f"{path}.snapshotAfter: duplicate cell keys")


def validate_record(value: object, errors: list[str] | None = None) -> bool:
    errors = errors if errors is not None else []
    if not isinstance(value, dict):
        errors.append("record: expected object")
        return False
    exact_keys(value, ROOT_KEYS, ROOT_REQUIRED, "record", errors)
    if value.get("format") != "puzzlestow-match":
        errors.append("record.format: must be puzzlestow-match")
    if value.get("version") != 1:
        errors.append("record.version: must be 1")
    if not isinstance(value.get("id"), str) or not UUID.match(value["id"]):
        errors.append("record.id: expected UUID v4")
    for key in ("createdAt", "updatedAt"):
        stamp = value.get(key)
        if not isinstance(stamp, str) or not TIMESTAMP.match(stamp):
            errors.append(f"record.{key}: expected ISO timestamp with milliseconds and offset")

    board = value.get("board")
    if not isinstance(board, dict):
        errors.append("record.board: expected object")
    else:
        exact_keys(board, {"rows", "cols", "mode", "entry", "bottomRow"},
                   {"rows", "cols", "mode", "entry", "bottomRow"}, "record.board", errors)
        if board.get("rows") != 11 or board.get("cols") != 15:
            errors.append("record.board: expected 11x15")
        if board.get("mode") not in ("sandbox", "practice", "rated"):
            errors.append("record.board.mode: invalid")
        if board.get("entry") != "A0" or board.get("bottomRow") != "A":
            errors.append("record.board: A0/A canon violated")

    figure_set = value.get("figureSet")
    if not isinstance(figure_set, dict):
        errors.append("record.figureSet: expected object")
    else:
        exact_keys(figure_set, {"id", "hash"}, {"id", "hash"}, "record.figureSet", errors)
        if figure_set.get("id") != "27-fixed-v1":
            errors.append("record.figureSet.id: must be 27-fixed-v1")
        if not isinstance(figure_set.get("hash"), str) or not HASH.match(figure_set["hash"]):
            errors.append("record.figureSet.hash: bad sha256 label")

    scope = value.get("scope")
    if scope not in ("full", "self", "opponent", "segment"):
        errors.append("record.scope: invalid")
    if scope == "full" and ("scopeFilter" in value or "source" in value):
        errors.append("record: full scope must not have scopeFilter or source")
    if scope != "full" and "source" not in value:
        errors.append("record.source: required for a scoped record")
    if "scopeFilter" in value:
        filt = value["scopeFilter"]
        if not isinstance(filt, dict):
            errors.append("record.scopeFilter: expected object")
        else:
            exact_keys(filt, {"side", "from", "to"}, set(), "record.scopeFilter", errors)
            if "side" in filt and filt["side"] not in ("self", "opponent"):
                errors.append("record.scopeFilter.side: invalid")
            for key in ("from", "to"):
                if key in filt and (not is_int(filt[key]) or filt[key] < 1):
                    errors.append(f"record.scopeFilter.{key}: expected positive integer")
    if scope == "segment":
        filt = value.get("scopeFilter")
        if not isinstance(filt, dict) or "from" not in filt or "to" not in filt:
            errors.append("record.scopeFilter: segment needs from and to")
    if scope in ("self", "opponent") and isinstance(value.get("scopeFilter"), dict):
        if value["scopeFilter"].get("side") != scope:
            errors.append("record.scopeFilter.side: must match scope")
    if "source" in value and isinstance(value["source"], dict):
        source = value["source"]
        exact_keys(source, {"id", "checksum", "digest"}, {"id", "checksum", "digest"}, "record.source", errors)
        for key in ("checksum", "digest"):
            if not isinstance(source.get(key), str) or not HASH.match(source[key]):
                errors.append(f"record.source.{key}: bad sha256 label")

    moves = value.get("moves")
    if not isinstance(moves, list):
        errors.append("record.moves: expected array")
    else:
        for index, move in enumerate(moves):
            check_move(move, f"record.moves[{index}]", errors)
    for key in ("checksum", "digest"):
        if not isinstance(value.get(key), str) or not HASH.match(value[key]):
            errors.append(f"record.{key}: bad sha256 label")
    return errors == []
