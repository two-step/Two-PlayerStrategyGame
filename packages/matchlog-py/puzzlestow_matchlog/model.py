"""Typed view over the JSON record. Core functions use plain dicts for byte parity."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class MoveResult:
    ok: bool
    reason: str | None
    overhangPermille: int
    fairPlay: bool
    newDead: int
    sealsExit: bool

    @classmethod
    def from_dict(cls, value: dict) -> "MoveResult":
        return cls(**{key: value[key] for key in cls.__annotations__})

    def to_dict(self) -> dict:
        return dict(vars(self))


@dataclass
class MoveTiming:
    requestedAt: str
    answeredAt: str
    responseMs: int
    qualification: bool
    responseRequestedAt: str | None = None
    responseAnsweredAt: str | None = None

    @classmethod
    def from_dict(cls, value: dict) -> "MoveTiming":
        return cls(**{key: value.get(key) for key in cls.__annotations__})

    def to_dict(self) -> dict:
        return {key: value for key, value in vars(self).items() if value is not None}


@dataclass
class MatchMove:
    seq: int
    side: str
    fig: int
    notation: str
    dots: list[list[int]]
    cells: list[list[int]]
    result: MoveResult
    timing: MoveTiming
    snapshotAfter: list[str]

    @classmethod
    def from_dict(cls, value: dict) -> "MatchMove":
        return cls(
            seq=value["seq"], side=value["side"], fig=value["fig"], notation=value["notation"],
            dots=value["dots"], cells=value["cells"],
            result=MoveResult.from_dict(value["result"]), timing=MoveTiming.from_dict(value["timing"]),
            snapshotAfter=value["snapshotAfter"],
        )

    def to_dict(self) -> dict:
        return {
            "seq": self.seq, "side": self.side, "fig": self.fig, "notation": self.notation,
            "dots": self.dots, "cells": self.cells, "result": self.result.to_dict(),
            "timing": self.timing.to_dict(), "snapshotAfter": self.snapshotAfter,
        }


@dataclass
class MatchRecord:
    format: str
    version: int
    id: str
    createdAt: str
    updatedAt: str
    board: dict
    figureSet: dict
    scope: str
    moves: list[MatchMove]
    checksum: str
    digest: str
    scopeFilter: dict | None = None
    source: dict | None = None

    @classmethod
    def from_dict(cls, value: dict) -> "MatchRecord":
        record = cls(
            format=value["format"], version=value["version"], id=value["id"],
            createdAt=value["createdAt"], updatedAt=value["updatedAt"],
            board=value["board"], figureSet=value["figureSet"], scope=value["scope"],
            moves=[MatchMove.from_dict(move) for move in value["moves"]],
            checksum=value["checksum"], digest=value["digest"],
            scopeFilter=value.get("scopeFilter"), source=value.get("source"),
        )
        return record

    def to_dict(self) -> dict:
        data: dict[str, Any] = {
            "format": self.format, "version": self.version, "id": self.id,
            "createdAt": self.createdAt, "updatedAt": self.updatedAt,
            "board": self.board, "figureSet": self.figureSet, "scope": self.scope,
            "moves": [move.to_dict() for move in self.moves],
            "checksum": self.checksum, "digest": self.digest,
        }
        if self.scopeFilter is not None:
            data["scopeFilter"] = self.scopeFilter
        if self.source is not None:
            data["source"] = self.source
        return data


@dataclass
class VerifyResult:
    ok: bool
    errors: list[str] = field(default_factory=list)


@dataclass
class ReplayResult:
    cells: set[str]
    used_figures: set[int]
    last_seq: int


@dataclass
class Snapshot:
    seq: int
    cells: list[str]
