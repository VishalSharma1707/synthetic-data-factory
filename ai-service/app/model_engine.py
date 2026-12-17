"""Learns linked tables from an approved sample and generates new ones like them (FR-002).

Each column is predicted from the columns before it and from the parent row, using a decision tree whose
leaves hold 20 to 80 source rows or more. A new value is drawn from the leaf a new row lands in. Keys are
new, personal columns come from providers, and rows that repeat an identifiable source row are redrawn.
"""
from dataclasses import dataclass
from random import Random

import numpy as np
import pandas as pd
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from app.columns import RARE, LevelColumn, NumberColumn, learnable
from app.places import PLACES
from app.providers import PROVIDERS
from app.rules_engine import RuleError, Rows, make_keys, parents_first
from app.sample import Frames, key_of, links_of, split, table_rng

MIN_ROWS = 100
MAX_REDRAWS = 40
NO_PARENT = -1


def leaf_size(rows: int) -> int:
    """How many source rows must share a leaf. Large leaves hide people better, but a small sample needs small
    ones to show any pattern. Measured on five datasets: below this, an attacker starts to recognise source rows
    once far more rows are generated than the source has."""
    return min(80, max(20, rows // 10))


class Draw:
    """Draws values of one column for new rows, given what is already known about them."""

    def __init__(self, known: np.ndarray, target: np.ndarray, discrete: bool):
        self.discrete = discrete
        self.tree = None
        leaf = leaf_size(len(target))
        # New numbers come from a range that covers this many source rows
        self.spread = max(RARE, min(10, leaf // 4))
        leaves = np.zeros(len(target), dtype=int)
        if known.shape[1] and len(target) >= 2 * leaf:
            model = DecisionTreeClassifier if discrete else DecisionTreeRegressor
            self.tree = model(min_samples_leaf=leaf, random_state=0).fit(known, target)
            leaves = self.tree.apply(known)
        order = np.lexsort((target, leaves))
        self.leaves, self.values = leaves[order], target[order]

    def sample(self, rng: np.random.Generator, known: np.ndarray) -> np.ndarray:
        leaves = self.tree.apply(known) if self.tree else np.zeros(len(known), dtype=int)
        start = np.searchsorted(self.leaves, leaves, "left")
        size = np.searchsorted(self.leaves, leaves, "right") - start
        spot = rng.random(len(known))
        if self.discrete:
            return self.values[start + (spot * size).astype(int)]
        # Not between direct neighbours: a new number would then sit so close to a real one that people in the
        # source could be told apart from people who are not.
        place = spot * (size - 1)
        spread = self.spread
        low = (place // spread).astype(int) * spread
        high = np.minimum(low + spread, size - 1)
        low = np.maximum(np.where(high - low < spread, high - spread, low), 0)
        below, above = self.values[start + low], self.values[start + high]
        return below + (place - low) / np.maximum(high - low, 1) * (above - below)


class ColumnModel:
    def __init__(self, name: str, column: NumberColumn | LevelColumn, values: pd.Series, known: np.ndarray, rng):
        self.name, self.column = name, column
        target = column.encode(values)
        missing = np.isnan(target)
        self.blanks = None
        if column.discrete:
            # Rare values are replaced by common ones, in the proportions the common ones have
            target[missing] = rng.choice(target[~missing], missing.sum())
        elif missing.any():
            self.blanks = Draw(known, missing.astype(float), discrete=True)
            known, target = known[~missing], target[~missing]
        self.values = Draw(known, target, column.discrete) if len(target) else None

    def sample(self, rng: np.random.Generator, known: np.ndarray) -> np.ndarray:
        if self.values is None:
            return np.full(len(known), np.nan)
        result = self.column.tidy(self.values.sample(rng, known))
        if self.blanks:
            result[self.blanks.sample(rng, known) == 1] = np.nan
        return result


@dataclass
class Learned:
    """One finished table: source rows and new rows as numbers, for its children to depend on."""

    keys: list[str]
    positions: pd.Series  # training key -> row number
    source: np.ndarray
    new: np.ndarray
    all_positions: pd.Series  # the same for the whole sample, used to look for copies
    all_source: np.ndarray


def generate_from_sample(schema: dict, sample: Frames, row_counts: dict[str, int], seed: int) -> dict[str, Rows]:
    """Return rows per table, in schema column order. The same inputs always give the same output."""
    tables = {t["name"]: t for t in schema["tables"]}
    links = links_of(schema)
    training, _ = split(schema, sample, seed)
    done: dict[str, Learned] = {}
    result: dict[str, Rows] = {}
    for name in parents_first(tables, links):
        if row_counts.get(name, 0) < 1:
            raise RuleError(f"{name} needs at least one row")
        if len(training[name]) < MIN_ROWS:
            raise RuleError(
                f"{name} has too few rows to learn from safely. It has {len(sample[name])}, and about {round(MIN_ROWS / 0.8)} are needed"
            )
        result[name], done[name] = _table(tables[name], links, training[name], sample[name], row_counts[name], seed, done)
    return result


def _table(table: dict, links: dict, source: pd.DataFrame, everything: pd.DataFrame, count: int, seed: int, done: dict):
    name, columns = table["name"], table["columns"]
    rng, names_rng = table_rng(seed, name, 1), Random(f"{seed}:{name}")
    key = key_of(table)
    parents = {c["name"]: links[name, c["name"]] for c in columns if (name, c["name"]) in links}

    # 1. Parents first: how many children each has, and what is known about a row from them
    chosen: dict[str, np.ndarray] = {}
    known, known_all, known_new = [], [], []
    for column in columns:
        parent = done.get(parents.get(column["name"], ""))
        if parent is None:  # not a link, or a link to its own table
            continue
        rows = _positions(parent.positions, source[column["name"]])
        one_each = column["name"] == key or bool((column.get("rules") or {}).get("unique"))
        chosen[column["name"]] = _choose_parents(rng, f"{name}.{column['name']}", rows, parent, count, one_each)
        known.append(_rows_at(parent.source, rows))
        known_all.append(_rows_at(parent.all_source, _positions(parent.all_positions, everything[column["name"]])))
        known_new.append(_rows_at(parent.new, chosen[column["name"]]))
    start = sum(part.shape[1] for part in known)
    known = np.hstack([np.empty((len(source), 0)), *known])
    known_all = np.hstack([np.empty((len(everything), 0)), *known_all])
    known_new = np.hstack([np.empty((count, 0)), *known_new])

    # 2. Learn the ordinary columns, each from everything before it
    models: list[ColumnModel] = []
    for column in columns:
        if column["name"] == key or column["name"] in parents or column.get("personal") or column.get("provider"):
            continue
        reader = learnable(column["dataType"], source[column["name"]])
        if reader is None:
            continue
        model = ColumnModel(column["name"], reader, source[column["name"]], known, rng)
        models.append(model)
        known = np.column_stack([known, reader.encode(source[column["name"]])])
        known_all = np.column_stack([known_all, reader.encode(everything[column["name"]])])

    # 3. Draw new rows
    new = _without_copies(rng, name, models, known_new, known_all)

    # 4. Put the table together
    if key in chosen:
        parent_keys = done[parents[key]].keys
        keys = [parent_keys[i] for i in chosen[key]]
    elif key:
        keys = make_keys(names_rng, name, next(c for c in columns if c["name"] == key), count, None)
    else:
        keys = []
    learned = {m.name: m.column.decode(new[:, start + i]) for i, m in enumerate(models)}
    places = _places(names_rng, learned, count)
    data = []
    for column in columns:
        label = column["name"]
        blank_share = float((source[label] == "").mean())
        if label == key:
            values = keys
        elif label in chosen:
            parent_keys = done[parents[label]].keys
            values = ["" if i == NO_PARENT else parent_keys[i] for i in chosen[label]]
        elif label in parents:
            values = _blank_some(names_rng, names_rng.choices(keys, k=count), blank_share)
        elif label in learned:
            values = learned[label]
        elif provider := PROVIDERS.get(column.get("provider") or ""):
            values = _blank_some(names_rng, [provider(names_rng, place) for place in places], blank_share)
        else:
            values = _blank_some(names_rng, [f"{label} {names_rng.randrange(10**9):09d}" for _ in range(count)], blank_share)
        data.append(values)

    def index(frame: pd.DataFrame) -> pd.Series:
        return pd.Series(np.arange(len(frame)), index=frame[key]) if key else pd.Series(dtype=int)

    own = Learned(keys, index(source), known[:, start:], new[:, start:], index(everything), known_all[:, start:])
    return [list(row) for row in zip(*data, strict=True)], own


def _choose_parents(rng, label: str, rows: np.ndarray, parent: Learned, count: int, one_each: bool) -> np.ndarray:
    """Give every new child a parent, so that family sizes depend on the parent as they do in the source."""
    linked = rows != NO_PARENT
    sizes = np.bincount(rows[linked], minlength=len(parent.source)).astype(float)
    wanted = Draw(parent.source, sizes, discrete=True).sample(rng, parent.new)
    needed = count if linked.all() else round(count * linked.mean())
    total = len(parent.new)
    if one_each:
        if needed > total:
            raise RuleError(f"{label} allows one row per parent, but {needed} rows were asked for and there are {total} parents")
        # Parents that should have a child come first, in random order
        picked = np.lexsort((rng.random(total), wanted == 0))[:needed]
    else:
        if not wanted.any():
            wanted[:] = 1
        share = wanted * needed / wanted.sum()
        times = np.floor(share).astype(int)
        rest = needed - times.sum()
        if rest:
            part = share - times
            times[rng.choice(total, rest, replace=False, p=part / part.sum())] += 1
        picked = np.repeat(np.arange(total), times)
    return rng.permutation(np.concatenate([picked, np.full(count - needed, NO_PARENT)]))


def _without_copies(rng, name: str, models: list[ColumnModel], parents: np.ndarray, source: np.ndarray) -> np.ndarray:
    """Draw rows, then redraw any that match a source row shared by fewer than RARE people.

    The parent's values count as part of the row. Common combinations are left alone: they identify nobody,
    and removing them would distort the data.
    """

    def draw(known: np.ndarray) -> np.ndarray:
        for model in models:
            known = np.column_stack([known, model.sample(rng, known)])
        return known

    rows = draw(parents)
    # One value alone, such as an age, matches by chance and identifies nobody
    if not models or rows.shape[1] < 2:
        return rows
    seen = pd.Series(_fingerprints(source)).value_counts()
    identifying = set(seen[seen < RARE].index)
    copies = np.flatnonzero(pd.Series(_fingerprints(rows)).isin(identifying))
    for attempt in range(MAX_REDRAWS):
        if not len(copies):
            return rows
        fresh = draw(parents[copies])
        good = ~pd.Series(_fingerprints(fresh)).isin(identifying).to_numpy()
        # Rows with blanks have less in them, so they match more often. Accepting any replacement would
        # slowly remove blanks from the data, so first look for one with the same blanks.
        if attempt < MAX_REDRAWS // 2:
            good &= (np.isnan(fresh) == np.isnan(rows[copies])).all(axis=1)
        rows[copies[good]] = fresh[good]
        copies = copies[~good]
    if not len(copies):
        return rows
    raise RuleError(f"{name} has too little variety to generate new rows without copying source rows")


def _fingerprints(rows: np.ndarray) -> list[bytes]:
    tidy = np.ascontiguousarray(np.where(np.isnan(rows), -1e300, rows))
    return [row.tobytes() for row in tidy]


def _positions(index: pd.Series, keys: pd.Series) -> np.ndarray:
    return keys.map(index).fillna(NO_PARENT).to_numpy(int)


def _rows_at(matrix: np.ndarray, rows: np.ndarray) -> np.ndarray:
    result = matrix[rows].astype(float)
    result[rows == NO_PARENT] = np.nan
    return result


def _places(rng: Random, learned: dict[str, list[str]], count: int) -> list:
    """Made-up addresses should be in the district the row already has."""
    district = next((values for name, values in learned.items() if "district" in name.lower()), None)
    return [("", d, "") for d in district] if district else rng.choices(PLACES, k=count)


def _blank_some(rng: Random, values: list[str], share: float) -> list[str]:
    return ["" if rng.random() < share else v for v in values] if share else values
