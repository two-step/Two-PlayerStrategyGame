"""PuzzleStow Canonical JSON (PS-CJ) and SHA-256 — format v1 §7.

The byte stream is identical to the TypeScript implementation: ASCII-sorted keys,
UTF-8 strings, minimal escapes, safe integers only, no insignificant whitespace.
"""

from __future__ import annotations

import hashlib
import json


def canonicalize(value: object) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        if not (-9007199254740991 <= value <= 9007199254740991):
            raise ValueError(f"PS-CJ: unsafe integer {value}")
        return str(value)
    if isinstance(value, float):
        raise ValueError("PS-CJ: floating point numbers are not allowed")
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonicalize(item) for item in value) + "]"
    if isinstance(value, dict):
        parts = []
        for key in sorted(value):
            if not isinstance(key, str):
                raise ValueError("PS-CJ: object keys must be strings")
            parts.append(f"{canonicalize(key)}:{canonicalize(value[key])}")
        return "{" + ",".join(parts) + "}"
    raise TypeError(f"PS-CJ: unsupported value type {type(value).__name__}")


def sha256_hex(value: object) -> str:
    return hashlib.sha256(canonicalize(value).encode("utf-8")).hexdigest()


def sha256_label(value: object) -> str:
    return f"sha256:{sha256_hex(value)}"


def base_of(record: dict) -> dict:
    base = dict(record)
    base.pop("checksum", None)
    base.pop("digest", None)
    return base


def digest_base_of(record: dict) -> dict:
    base = base_of(record)
    base.pop("createdAt", None)
    base.pop("updatedAt", None)
    return base


def finalize(record: dict) -> dict:
    return {
        **record,
        "checksum": sha256_label(base_of(record)),
        "digest": sha256_label(digest_base_of(record)),
    }
