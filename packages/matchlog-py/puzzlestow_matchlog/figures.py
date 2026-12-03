"""The 27 fixed figures in left-first dot canon (shared with the TS library)."""

from __future__ import annotations

import json
from pathlib import Path

from .canonical import sha256_label

with (Path(__file__).parent / "figures.v1.json").open(encoding="utf-8") as handle:
    _FIXTURE = json.load(handle)


def _canonical_figure(figure: dict) -> dict:
    indexed = sorted(enumerate(figure["cells"]), key=lambda item: (item[1][0], item[1][1]))
    remap = {original: index for index, (original, _) in enumerate(indexed)}
    dots = []
    for row, col in figure["reference_dots"]:
        original = next(i for i, cell in enumerate(figure["cells"]) if cell == [row, col])
        dots.append(remap[original])
    dots.sort(key=lambda index: (indexed[index][1][1], indexed[index][1][0]))
    return {"id": figure["id"], "cells": [cell for _, cell in indexed], "dots": dots}


FIGURES_V1: list[dict] = sorted(
    (_canonical_figure(figure) for figure in _FIXTURE["figures"]),
    key=lambda figure: figure["id"],
)
FIGURE_BY_ID = {figure["id"]: figure for figure in FIGURES_V1}
FIGURE_SET_ID = "27-fixed-v1"


def figure_set_hash() -> str:
    return sha256_label(FIGURES_V1)
