"""Compact rule helpers used by replay for the v1 conformance corpus.

Scope: the geometry that the canonical examples exercise — bounds, collision,
world support, transitive overhang, 44f dead cells and the <=3 step return path.
The server-authoritative engine remains the source of truth for rated play.
"""

from __future__ import annotations

import re
from collections import deque

ROWS = 11
COLS = 15
ROW_LABELS = "ABCDEFGHIJK"
NOTATION = re.compile(r"^(\d{2})((?:[A-K](?:[0-9]|1[0-4])){1,2})$")
POINTS = re.compile(r"([A-K])(\d{1,2})")

Cell = tuple[int, int]


def cell_key(row: int, col: int) -> str:
    return f"{row},{col}"


def letter_to_row(letter: str, rows: int = ROWS) -> int:
    return rows - 1 - ROW_LABELS.index(letter.upper())


def parse_notation(text: str, rows: int = ROWS) -> tuple[int, list[Cell]]:
    match = NOTATION.match(text)
    if not match:
        raise ValueError(f"bad notation: {text}")
    points = [
        (letter_to_row(letter, rows), int(col))
        for letter, col in POINTS.findall(match.group(2))
    ]
    return int(match.group(1)), points


def rotate_cw(cells: list[Cell]) -> list[Cell]:
    if not cells:
        return []
    max_row = max(row for row, _ in cells)
    rotated = [(col, max_row - row) for row, col in cells]
    min_row = min(row for row, _ in rotated)
    min_col = min(col for _, col in rotated)
    return [(row - min_row, col - min_col) for row, col in rotated]


def orientations(cells: list[Cell]) -> list[list[Cell]]:
    seen: set[tuple[Cell, ...]] = set()
    result: list[list[Cell]] = []
    current = list(cells)
    for _ in range(4):
        key = tuple(sorted(current))
        if key not in seen:
            seen.add(key)
            result.append(current)
        current = rotate_cw(current)
    return result


def placement_from_dots(figure: dict, points: list[Cell]) -> list[Cell] | None:
    dots = figure["dots"]
    if len(points) < 2:
        return None
    row0, col0 = points[0]
    for orientation in orientations([tuple(cell) for cell in figure["cells"]]):
        a, b = orientation[dots[0]], orientation[dots[1]]
        if points[1][0] - row0 == b[0] - a[0] and points[1][1] - col0 == b[1] - a[1]:
            return [(row + row0 - a[0], col + col0 - a[1]) for row, col in orientation]
    return None


def placement_from_anchor(figure: dict, orientation_index: int, target: Cell) -> list[Cell]:
    options = orientations([tuple(cell) for cell in figure["cells"]])
    orientation = options[orientation_index % len(options)]
    dot = orientation[figure["dots"][0] if figure["dots"] else 0]
    return [(row + target[0] - dot[0], col + target[1] - dot[1]) for row, col in orientation]


def in_bounds(cells: list[Cell], rows: int) -> bool:
    return all(0 <= row < rows and 0 <= col < COLS for row, col in cells)


def collides(cells: list[Cell], filled: set[str]) -> bool:
    return any(cell_key(row, col) in filled for row, col in cells)


def overhang_ratio(cells: list[Cell], filled: set[str], rows: int) -> float:
    """Share of the contact footprint that hangs, measured PER SIDE (F08 / F16 canon).

    Support points are cells resting DIRECTLY on the floor or on existing cargo; cells
    merely stacked on the figure's own grounded cells are not support points and are
    excluded from both numerator and denominator. Cantilevers on opposite sides are
    separate loads and never add up (Sergey, 2026-12-04: the X-pentomino standing on
    its bottom tip hangs one cell each way — 50 % per side, legal; F08's two cells hang
    on the SAME side of its single support — 67 %, fair play). Each hanging cell is
    attributed to the side of its nearest support point and the worst side is returned:
    ``hanging(side) / (supportPoints + hanging(side))``. Mirrors ``overhangRatio`` in
    ``src/engine/rules.ts`` exactly.
    """
    own = {cell_key(row, col) for row, col in cells}
    memo: dict[str, bool] = {}

    def grounded(key: str) -> bool:
        if key in memo:
            return memo[key]
        row, col = (int(x) for x in key.split(","))
        below = cell_key(row + 1, col)
        value = row == rows - 1 or below in filled or (below in own and grounded(below))
        memo[key] = value
        return value

    supports: list[int] = []  # columns of the support points
    hanging_cols: list[int] = []
    for row, col in cells:
        if row == rows - 1 or cell_key(row + 1, col) in filled:
            supports.append(col)
            continue
        if not grounded(cell_key(row, col)):
            hanging_cols.append(col)
    if not hanging_cols:
        return 0.0
    if not supports:
        return 1.0  # nothing touches the world — fully unsupported
    per_side: dict[int, int] = {}
    for col in hanging_cols:
        nearest = supports[0]
        for support_col in supports:
            if abs(support_col - col) < abs(nearest - col):
                nearest = support_col
        side = (col > nearest) - (col < nearest)
        per_side[side] = per_side.get(side, 0) + 1
    return max(count / (len(supports) + count) for count in per_side.values())


def has_world_support(cells: list[Cell], filled: set[str], rows: int) -> bool:
    return any(row == rows - 1 or cell_key(row + 1, col) in filled for row, col in cells)


def col_heights(filled: set[str], rows: int) -> list[int]:
    heights = [0] * COLS
    for key in filled:
        row, col = (int(x) for x in key.split(","))
        heights[col] = max(heights[col], rows - row)
    return heights


def compute_dead_cells(filled: set[str], rows: int = ROWS) -> set[str]:
    open_cells: set[str] = set()
    queue: deque[str] = deque()
    for row in range(rows):
        key = cell_key(row, 0)
        if key not in filled:
            open_cells.add(key)
            queue.append(key)
    while queue:
        row, col = (int(x) for x in queue.popleft().split(","))
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nr, nc = row + dr, col + dc
            if not (0 <= nr < rows and 0 <= nc < COLS):
                continue
            key = cell_key(nr, nc)
            if key not in filled and key not in open_cells:
                open_cells.add(key)
                queue.append(key)
    return {
        cell_key(row, col)
        for row in range(rows) for col in range(COLS)
        if cell_key(row, col) not in filled and cell_key(row, col) not in open_cells
    }


def seals_exit(filled: set[str], rows: int) -> bool:
    heights = col_heights(filled, rows)
    reachable = {0}
    changed = True
    while changed:
        changed = False
        for col in list(reachable):
            for neighbour in (col - 1, col + 1):
                if 0 <= neighbour < COLS and neighbour not in reachable:
                    if abs(heights[col] - heights[neighbour]) <= 3:
                        reachable.add(neighbour)
                        changed = True
    return not any(col in reachable and heights[col] < rows for col in range(COLS))


def check_placement(
    cells: list[Cell] | None,
    filled: set[str],
    rows: int,
    fair_play_approved: bool = False,
) -> dict:
    if not cells:
        return {"ok": False, "reason": "Placement goes outside the container", "cells": None}
    if not in_bounds(cells, rows):
        return {"ok": False, "reason": "Placement goes outside the container", "cells": cells}
    if collides(cells, filled):
        return {"ok": False, "reason": "Cell already occupied", "cells": cells}
    if not has_world_support(cells, filled, rows):
        return {"ok": False, "reason": "No support — this placement doesn't rest on the floor or on any existing piece anywhere", "cells": cells}
    oh = overhang_ratio(cells, filled, rows)
    if oh > 0.5 and not fair_play_approved:
        return {
            "ok": False,
            "reason": f"{round(oh * 100)}% unsupported — needs fair-play confirmation from both players",
            "overhangRatio": oh,
            "needsFairPlay": True,
            "cells": cells,
        }
    after = set(filled)
    after.update(cell_key(row, col) for row, col in cells)
    return {
        "ok": True,
        "cells": cells,
        "overhangRatio": oh,
        "sealsExit": seals_exit(after, rows),
    }
