"""Privacy report (FR-005): could anyone in the source be recognised?

Exact copies are looked for in the whole source. The attack plays an outsider who holds someone's row and asks
whether that person was learned from: rows learned from should be no closer to the synthetic data than rows
that were held back. A score of 0.5 is guessing.
"""
import numpy as np
from sklearn.metrics import roc_auc_score
from sklearn.neighbors import NearestNeighbors

from app.columns import RARE
from app.records import Records, fingerprints

ATTACK_LIMIT = 0.6
MIN_HOLDOUT = 20
MAX_ATTACKED = 2000
MAX_SYNTHETIC = 50_000
BINS = 12


def report(records: dict[str, Records], seed: int) -> dict:
    tables = [_table(name, r, np.random.default_rng(seed)) for name, r in records.items()]
    attacks = [t["attackAuc"] for t in tables if t["attackAuc"] is not None]
    closer = [t["closerToTraining"] for t in tables if t["closerToTraining"] is not None]
    copies = sum(t["identifiableCopies"] for t in tables)
    untested = [t for t in tables if not t["measured"] and t["needed"]]
    for table in tables:
        del table["needed"]
    return {
        "passed": copies == 0 and not untested and all(a <= ATTACK_LIMIT for a in attacks),
        "metrics": {
            # The worst table counts, not the average: one leaking table is a leak
            "summary": {"identifiableCopies": copies, "attackAuc": max(attacks, default=None), "threshold": ATTACK_LIMIT,
                        "closerToTraining": max(closer, default=None)},
            "tables": tables,
        },
    }


def _table(name: str, records: Records, rng: np.random.Generator) -> dict:
    source, synthetic = records.rows["source"], records.rows["synthetic"]
    result = {"table": name, "measured": False, "needed": False, "reason": None, "rows": len(synthetic), "identifiableCopies": 0,
              "commonMatches": 0, "attackAuc": None, "closerToTraining": None, "medianDistance": None,
              "medianDistanceHoldout": None, "bars": []}
    if not records.own:
        return result | {"reason": "It has no learned columns: everything in it is made up."}
    if len(records.fields) < 2:
        return result | {"reason": "Only one value is known about each row, which cannot identify anyone."}

    seen = fingerprints(source).value_counts()
    matches = fingerprints(synthetic).map(seen).fillna(0)
    result["identifiableCopies"] = int(((matches > 0) & (matches < RARE)).sum())
    result["commonMatches"] = int((matches >= RARE).sum())
    if len(records.rows["holdout"]) < MIN_HOLDOUT or len(records.rows["training"]) < MIN_HOLDOUT:
        return result | {"needed": True, "reason": "Too few source rows were held back to test this table."}

    space = _Space(records)
    training, holdout = space.place(records.rows["training"]), space.place(records.rows["holdout"])
    made = space.place(_some(rng, synthetic, MAX_SYNTHETIC))
    few = min(len(training), len(holdout), MAX_ATTACKED)
    unknown = _some(rng, holdout, few)
    attacked = [_some(rng, training, MAX_ATTACKED), _some(rng, holdout, MAX_ATTACKED)]
    attack = roc_auc_score(np.repeat([1, 0], [len(a) for a in attacked]), -np.concatenate([_nearest(made, a) for a in attacked]))

    probe = _some(rng, made, MAX_ATTACKED)
    # Equal numbers on both sides, or the larger side would always be closer
    near, far = _nearest(_some(rng, training, few), probe), _nearest(unknown, probe)
    closer = np.mean(near < far) + np.mean(near == far) / 2
    distance, usual = _nearest(training, probe), _nearest(training, unknown)
    return result | {
        "measured": True,
        "attackAuc": round(float(attack), 4),
        "closerToTraining": round(float(closer), 4),
        "medianDistance": round(float(np.median(distance)), 4),
        "medianDistanceHoldout": round(float(np.median(usual)), 4),
        "bars": _bars(distance, usual),
    }


class _Space:
    """Places rows so that distances make sense: one step is one standard deviation, or one different level."""

    def __init__(self, records: Records):
        self.fields = records.fields
        training = records.rows["training"]
        self.middle = [0 if f.reader.discrete else np.nanmedian(c) if (~np.isnan(c)).any() else 0 for f, c in zip(self.fields, training.T)]
        self.scale = [1 if f.reader.discrete else np.nanstd(c) or 1 if (~np.isnan(c)).any() else 1 for f, c in zip(self.fields, training.T)]

    def place(self, rows: np.ndarray) -> np.ndarray:
        parts = []
        for field, middle, scale, column in zip(self.fields, self.middle, self.scale, rows.T):
            missing = np.isnan(column)
            if field.reader.discrete:
                parts += [(column == level) * np.sqrt(0.5) for level in range(len(field.reader.levels))]
            else:
                parts += [np.where(missing, 0, (column - middle) / scale), missing.astype(float)]
        return np.column_stack(parts).astype(np.float32)


def _some(rng: np.random.Generator, rows: np.ndarray, count: int) -> np.ndarray:
    return rows if len(rows) <= count else rows[rng.choice(len(rows), count, replace=False)]


def _nearest(among: np.ndarray, rows: np.ndarray) -> np.ndarray:
    # Rounded so that equal rows count as equal in spite of floating point
    return np.round(NearestNeighbors(n_neighbors=1, n_jobs=-1).fit(among).kneighbors(rows)[0][:, 0], 5)


def _bars(distance: np.ndarray, usual: np.ndarray) -> list[dict]:
    top = float(np.quantile(np.concatenate([distance, usual]), 0.95)) or 1.0
    edges = np.linspace(0, top, BINS)[1:]
    counts = [np.bincount(np.searchsorted(edges, d, "right"), minlength=BINS) / len(d) for d in (distance, usual)]
    labels = [f"{a:.2f}" for a in np.concatenate([[0], edges[:-1]])] + [f"{top:.2f}+"]
    return [{"label": label, "synthetic": round(float(a), 4), "holdout": round(float(b), 4)} for label, a, b in zip(labels, *counts)]
