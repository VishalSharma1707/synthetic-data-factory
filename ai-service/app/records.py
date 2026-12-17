"""The rows of each table as numbers, seen the same way for source and synthetic data."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.columns import LevelColumn, NumberColumn, learnable
from app.rules_engine import parents_first
from app.sample import Frames, key_of, links_of


@dataclass
class Field:
    table: str
    name: str
    reader: NumberColumn | LevelColumn


@dataclass
class Records:
    """One table. Each row holds its own learned columns first, then those of its parents."""

    own: int
    fields: list[Field]
    rows: dict[str, np.ndarray]  # by set: source, training, holdout, synthetic


def build(schema: dict, sets: dict[str, Frames]) -> dict[str, Records]:
    """Only columns the engine may learn from are used: keys and personal columns are made up anyway."""
    tables = {t["name"]: t for t in schema["tables"]}
    links = links_of(schema)
    result: dict[str, Records] = {}
    for name in parents_first(tables, links):
        skip = {key_of(tables[name])} | {column for child, column in links if child == name}
        fields = []
        for column in tables[name]["columns"]:
            if column["name"] in skip or column.get("personal") or column.get("provider"):
                continue
            reader = learnable(column["dataType"], sets["training"][name][column["name"]])
            if reader:
                fields.append(Field(name, column["name"], reader))
        own = len(fields)
        parts = {s: [f.reader.encode(frames[name][f.name]) for f in fields] for s, frames in sets.items()}
        for (child, column), parent in links.items():
            if child != name or parent == name:
                continue
            above = result[parent]
            fields = fields + above.fields[: above.own]
            for s, frames in sets.items():
                index = pd.Series(np.arange(len(frames[parent])), index=frames[parent][key_of(tables[parent])])
                at = frames[name][column].map(index).to_numpy(float)
                matrix = np.full((len(at), above.own), np.nan)
                linked = ~np.isnan(at)
                matrix[linked] = above.rows[s][at[linked].astype(int), : above.own]
                parts[s] += list(matrix.T)
        rows = {s: np.column_stack(p) if p else np.empty((len(sets[s][name]), 0)) for s, p in parts.items()}
        result[name] = Records(own, fields, rows)
    return result


def fingerprints(rows: np.ndarray) -> pd.Series:
    tidy = np.ascontiguousarray(np.where(np.isnan(rows), -1e300, rows))
    return pd.Series([row.tobytes() for row in tidy], dtype=object)
