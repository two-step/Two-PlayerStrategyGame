"""PuzzleStow canonical matchlog — Python implementation of format v1."""

from .canonical import canonicalize, digest_base_of, finalize, sha256_hex, sha256_label
from .core import (
    apply_snapshot,
    canonical_response_ms,
    dumps,
    export_to,
    loads,
    migrate,
    replay,
    slice_record,
    take_snapshot,
    verify_record,
)
from .extended import (
    diff,
    merge,
    metrics,
    parse_share_code,
    parse_share_link,
    redact,
    share_code,
    share_link,
)
from .figures import FIGURES_V1, FIGURE_BY_ID, FIGURE_SET_ID, figure_set_hash
from .model import MatchMove, MatchRecord, MoveResult, MoveTiming, ReplayResult, Snapshot, VerifyResult
from .validate import validate_record

__all__ = [
    "canonicalize", "digest_base_of", "finalize", "sha256_hex", "sha256_label",
    "loads", "dumps", "replay", "slice_record", "verify_record", "migrate",
    "take_snapshot", "apply_snapshot", "export_to", "diff", "canonical_response_ms",
    "redact", "share_code", "parse_share_code", "share_link", "parse_share_link",
    "metrics", "merge",
    "FIGURES_V1", "FIGURE_BY_ID", "FIGURE_SET_ID", "figure_set_hash", "validate_record",
    "MatchRecord", "MatchMove", "MoveResult", "MoveTiming", "ReplayResult", "Snapshot", "VerifyResult",
]

__version__ = "1.0.0"
