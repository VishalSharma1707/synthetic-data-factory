"""Reads an approved sample and splits it into rows to learn from and rows to keep aside."""
import io
import zlib

import numpy as np
import pandas as pd

from app.rules_engine import parents_first

Frames = dict[str, pd.DataFrame]

TRAIN_SHARE = 0.8


def links_of(schema: dict) -> dict[tuple[str, str], str]:
    return {(r["childTable"], r["childColumn"]): r["parentTable"] for r in schema.get("relationships") or []}


def key_of(table: dict) -> str | None:
    return next((c["name"] for c in table["columns"] if c.get("primaryKey")), None)


def table_rng(seed: int, name: str, purpose: int) -> np.random.Generator:
    return np.random.default_rng([seed, zlib.crc32(name.encode()), purpose])


def read_sample(schema: dict, files: dict[str, bytes]) -> Frames:
    frames = {}
    for table in schema["tables"]:
        content = io.BytesIO(files[table["name"]])
        frame = pd.read_csv(content, dtype=str, keep_default_na=False, encoding="utf-8-sig")
        frame.columns = [c.strip() for c in frame.columns]
        frames[table["name"]] = frame.apply(lambda column: column.str.strip())
    return frames


def split(schema: dict, sample: Frames, seed: int) -> tuple[Frames, Frames]:
    """Return (training, holdout). Children follow their parents, so a family is never on both sides.

    The holdout is never learned from: the privacy report compares both sides to see what leaked.
    Rows whose parents are on different sides are in neither.
    """
    tables = {t["name"]: t for t in schema["tables"]}
    links = links_of(schema)
    sides: dict[str, pd.Series] = {}
    training, holdout = {}, {}
    for name in parents_first(tables, links):
        frame = sample[name]
        own = (table_rng(seed, name, 0).random(len(frame)) < TRAIN_SHARE).astype(float)
        parents = [(column, parent) for (child, column), parent in links.items() if child == name and parent != name]
        if parents:
            found = pd.concat([frame[column].map(sides[parent]) for column, parent in parents], axis=1)
            low, high = found.min(axis=1).to_numpy(), found.max(axis=1).to_numpy()
            side = np.where(np.isnan(low), own, np.where(low == high, low, -1.0))
        else:
            side = own
        if key := key_of(tables[name]):
            sides[name] = pd.Series(side, index=frame[key])
        training[name] = frame[side == 1].reset_index(drop=True)
        holdout[name] = frame[side == 0].reset_index(drop=True)
    return training, holdout
