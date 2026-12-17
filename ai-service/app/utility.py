"""Utility report (FR-004): does the synthetic data behave like the source?"""
import numpy as np
import pandas as pd
from sdmetrics.reports import multi_table, single_table
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import r2_score, roc_auc_score

from app.columns import RARE, LevelColumn, NumberColumn
from app.records import Records
from app.sample import Frames, key_of, links_of

QUALITY_LIMIT = 0.8
BINS = 10
MAX_BARS = 12
MAX_TARGETS = 3
MAX_MODEL_ROWS = 20_000


def report(schema: dict, source: Frames, synthetic: Frames, records: dict[str, Records], seed: int) -> dict:
    scores, columns, pairs = _sdmetrics(schema, source, synthetic, records)
    models = [m for name, r in records.items() for m in _models(name, r, seed)]
    auc = [m for m in models if m["metric"] == "AUC"]
    fields = {(name, f.name): f for name, r in records.items() for f in r.fields[: r.own]}
    for column in columns:
        field = fields[column["table"], column["column"]]
        column |= _bars(field.reader, source[field.table][field.name], synthetic[field.table][field.name])
    return {
        "passed": scores["quality"] is not None and scores["quality"] >= QUALITY_LIMIT,
        "metrics": {
            "summary": scores | {
                "threshold": QUALITY_LIMIT,
                "mlReal": _mean([m["real"] for m in auc]),
                "mlSynthetic": _mean([m["synthetic"] for m in auc]),
            },
            "columns": columns,
            "pairs": pairs,
            "models": models,
        },
    }


def _sdmetrics(schema: dict, source: Frames, synthetic: Frames, records: dict[str, Records]):
    """The official SDMetrics quality score, over the columns that were learned."""
    tables = {t["name"]: t for t in schema["tables"] if records[t["name"]].own}
    links = {(c, k): p for (c, k), p in links_of(schema).items() if p != c and c in tables and p in tables}
    details, real, fake = {}, {}, {}
    for name, table in tables.items():
        fields = {f.name: f.reader for f in records[name].fields[: records[name].own]}
        key = key_of(table)
        keep = [c["name"] for c in table["columns"] if c["name"] in fields or c["name"] == key or (name, c["name"]) in links]
        details[name] = {"columns": {c: _sdtype(fields.get(c)) for c in keep}}
        if key:
            details[name]["primary_key"] = key
        real[name], fake[name] = (_typed(side[name][keep], fields) for side in (source, synthetic))

    shapes, trends = "Column Shapes", "Column Pair Trends"
    if links:
        keys = {name: key_of(table) for name, table in tables.items()}
        metadata = {"tables": details, "relationships": [
            {"parent_table_name": p, "parent_primary_key": keys[p], "child_table_name": c, "child_foreign_key": k}
            for (c, k), p in links.items()]}
        quality = multi_table.QualityReport()
        quality.generate(real, fake, metadata, verbose=False)
        total = quality.get_score()
        parts = dict(quality.get_properties().to_numpy())
        detail = {(name, part): quality.get_details(part, name) for name in tables for part in (shapes, trends)}
    else:
        detail, totals, each = {}, [], []
        for name in tables:
            quality = single_table.QualityReport()
            quality.generate(real[name], fake[name], details[name], verbose=False)
            totals.append(quality.get_score())
            each.append(dict(quality.get_properties().to_numpy()))
            detail |= {(name, part): quality.get_details(part) for part in (shapes, trends)}
        total = _mean(totals)
        parts = {part: _mean([e[part] for e in each]) for part in (shapes, trends)}

    columns = [{"table": name, "column": row["Column"], "score": _number(row["Score"])}
               for name in tables for _, row in detail[name, shapes].iterrows()]
    pairs = [{"table": name, "a": row["Column 1"], "b": row["Column 2"], "score": _number(row["Score"])}
             for name in tables for _, row in detail[name, trends].iterrows()]
    summary = {"quality": _number(total), "columnShapes": _number(parts.get(shapes)), "columnPairs": _number(parts.get(trends)),
               "links": _number(parts.get("Intertable Trends")), "familySizes": _number(parts.get("Cardinality"))}
    return summary, columns, [p for p in pairs if p["score"] is not None]


def _sdtype(reader: NumberColumn | LevelColumn | None) -> dict:
    if reader is None:
        return {"sdtype": "id"}
    if reader.discrete:
        return {"sdtype": "categorical"}
    return {"sdtype": "datetime" if reader.data_type in ("DATE", "TIMESTAMP") else "numerical"}


def _typed(frame: pd.DataFrame, fields: dict) -> pd.DataFrame:
    result = frame.copy()
    for name, reader in fields.items():
        if not reader.discrete:
            numbers = reader.encode(frame[name])
            unit = {"DATE": "D", "TIMESTAMP": "s"}.get(reader.data_type)
            result[name] = pd.to_datetime(numbers, unit=unit) if unit else numbers
    return result


def _models(name: str, records: Records, seed: int) -> list[dict]:
    """Train on source rows and on synthetic rows, then test both on source rows neither has seen."""
    if len(records.fields) < 2:
        return []
    own = range(records.own)
    levels = [i for i in own if isinstance(records.fields[i].reader, LevelColumn)]
    results = []
    for i in levels:
        if len(results) == MAX_TARGETS:
            break
        if score := _score(records, i, seed, classify=True):
            results.append({"table": name, "target": records.fields[i].name, "metric": "AUC"} | score)
    if not results:
        for i in own:
            if i not in levels and (score := _score(records, i, seed, classify=False)):
                return [{"table": name, "target": records.fields[i].name, "metric": "R2"} | score]
    return results


def _score(records: Records, target: int, seed: int, classify: bool) -> dict | None:
    rng = np.random.default_rng(seed)
    data = {}
    for side in ("training", "synthetic", "holdout"):
        rows = records.rows[side]
        rows = rows[~np.isnan(rows[:, target])]
        if len(rows) > MAX_MODEL_ROWS:
            rows = rows[rng.choice(len(rows), MAX_MODEL_ROWS, replace=False)]
        data[side] = np.delete(rows, target, axis=1), rows[:, target]
    if classify:
        # A level must be common enough on every side to be tested fairly
        common = set.intersection(*({v for v, n in zip(*np.unique(y, return_counts=True)) if n >= RARE} for _, y in data.values()))
        if len(common) < 2:
            return None
        data = {side: (x[np.isin(y, list(common))], y[np.isin(y, list(common))]) for side, (x, y) in data.items()}
    if min(len(y) for _, y in data.values()) < 20:
        return None
    test_x, test_y = data["holdout"]
    scores = {}
    for side, label in (("training", "real"), ("synthetic", "synthetic")):
        model = (RandomForestClassifier if classify else RandomForestRegressor)(100, min_samples_leaf=5, random_state=0, n_jobs=-1)
        model.fit(*data[side])
        if not classify:
            scores[label] = r2_score(test_y, model.predict(test_x))
        elif len(common) == 2:
            scores[label] = roc_auc_score(test_y, model.predict_proba(test_x)[:, 1])
        else:
            scores[label] = roc_auc_score(test_y, model.predict_proba(test_x), multi_class="ovr")
    return {label: _number(value) for label, value in scores.items()}


def _bars(reader, source: pd.Series, synthetic: pd.Series) -> dict:
    """Shares of rows per value or range, for a chart. Small source groups are hidden."""
    if reader.discrete:
        kind = "level"
        shown = reader.levels[:MAX_BARS]
        groups = [side.where(side.isin(shown), None).map(lambda v: v or "(blank)", na_action="ignore").fillna("(other)")
                  for side in (source, synthetic)]
        order = [level or "(blank)" for level in shown] + ["(other)"]
    else:
        kind = "date" if reader.data_type in ("DATE", "TIMESTAMP") else "number"
        numbers = [reader.encode(side) for side in (source, synthetic)]
        # The ends are open, so the chart does not give away the smallest and largest source value
        edges = np.unique(reader.tidy(np.nanquantile(numbers[0], np.linspace(0.02, 0.98, BINS - 1)))) if (~np.isnan(numbers[0])).any() else []
        texts = [t[:10] if kind == "date" and reader.data_type == "TIMESTAMP" else t for t in reader.decode(np.asarray(edges, float))]
        order = ([f"under {texts[0]}"] + [f"from {a}" for a in texts] if texts else []) + ["(blank)"]
        groups = [pd.Series([order[-1] if np.isnan(n) else order[i] for n, i in zip(side, np.searchsorted(edges, side, "right"))]) for side in numbers]
    counts = [g.value_counts().reindex(order, fill_value=0) for g in groups]
    labels = [label for label in order if counts[0][label] or counts[1][label]]
    hidden = {label for label in labels if counts[0][label] < RARE}
    if len(hidden) == 1 and len(labels) > 1:
        # One hidden share could be worked out from the rest, so hide the next smallest too
        hidden.add(min((label for label in labels if label not in hidden), key=lambda label: counts[0][label]))
    return {"kind": kind, "bars": [{
        "label": label,
        "source": None if label in hidden else round(counts[0][label] / len(source), 4),
        "synthetic": round(counts[1][label] / len(synthetic), 4)} for label in labels]}


def _number(value) -> float | None:
    return None if value is None or pd.isna(value) else round(float(value), 4)


def _mean(values: list) -> float | None:
    known = [v for v in values if v is not None and not pd.isna(v)]
    return _number(np.mean(known)) if known else None
