"""Generates linked tables from a schema and its rules, with no source data (FR-003)."""
import math
from collections.abc import Callable
from datetime import date, datetime, timedelta
from random import Random

from app.places import PLACES
from app.providers import PROVIDERS

Rows = list[list[str]]

BLANK_SHARE = 0.05
DEFAULT_SPAN = 1000
DEFAULT_DATES = (date(2020, 1, 1), date(2026, 12, 31))
MAX_TRIES = 200


class RuleError(ValueError):
    """The rules cannot be met; the message says why in plain words."""


def generate(schema: dict, row_counts: dict[str, int], seed: int) -> dict[str, Rows]:
    """Return rows per table, in schema column order. The same inputs always give the same output."""
    tables = {t["name"]: t for t in schema["tables"]}
    links = {(r["childTable"], r["childColumn"]): r["parentTable"] for r in schema.get("relationships") or []}
    for name in tables:
        if row_counts.get(name, 0) < 1:
            raise RuleError(f"{name} needs at least one row")

    keys: dict[str, list[str]] = {}
    result: dict[str, Rows] = {}
    for name in parents_first(tables, links):
        # Seeded per table, so changing one table's size does not reshuffle unrelated tables.
        rng = Random(f"{seed}:{name}")
        count = row_counts[name]
        columns = tables[name]["columns"]
        key = next((c for c in columns if c.get("primaryKey")), None)
        if key:
            parent = links.get((name, key["name"]))
            keys[name] = make_keys(rng, name, key, count, keys[parent] if parent else None)
        places = rng.choices(PLACES, k=count)
        data = []
        for column in columns:
            label = f"{name}.{column['name']}"
            parent = links.get((name, column["name"]))
            if column is key:
                data.append(keys[name])
            elif parent:
                data.append(_linked(rng, label, column, count, keys[parent]))
            else:
                data.append(_values(rng, label, column, count, places))
        result[name] = [list(row) for row in zip(*data, strict=True)]
    return result


def parents_first(tables: dict, links: dict) -> list[str]:
    waiting = {name: {p for (child, _), p in links.items() if child == name and p != name} for name in tables}
    order: list[str] = []
    while waiting:
        ready = [name for name, parents in waiting.items() if parents <= set(order)]
        if not ready:
            raise RuleError("The links form a loop, so no table can be generated first")
        order += ready
        for name in ready:
            del waiting[name]
    return order


def _rules(column: dict) -> dict:
    return column.get("rules") or {}


def make_keys(rng: Random, table: str, column: dict, count: int, parent_keys: list[str] | None) -> list[str]:
    label = f"{table}.{column['name']}"
    if parent_keys is not None:
        return _sample(rng, label, parent_keys, count)
    rules = _rules(column)
    if rules.get("values"):
        return _sample(rng, label, [_text(v) for v in rules["values"]], count)
    if column["dataType"] == "INTEGER":
        low, high = _whole_range(label, rules, default_low=1, span=count)
        if high - low + 1 < count:
            raise RuleError(f"{label} allows only {high - low + 1} different values, but {count} rows need one each")
        return [str(low + i) for i in range(count)]
    return [f"{table.upper()}-{i:07d}" for i in range(1, count + 1)]


def _linked(rng: Random, label: str, column: dict, count: int, parent_keys: list[str]) -> list[str]:
    if _rules(column).get("unique"):
        return _sample(rng, label, parent_keys, count)
    return _with_blanks(rng, column, rng.choices(parent_keys, k=count))


def _values(rng: Random, label: str, column: dict, count: int, places: list) -> list[str]:
    rules = _rules(column)
    unique = bool(rules.get("unique"))
    if rules.get("values"):
        allowed = [_text(v) for v in rules["values"]]
        return _sample(rng, label, allowed, count) if unique else _with_blanks(rng, column, rng.choices(allowed, k=count))

    provider = PROVIDERS.get(column.get("provider") or "")
    if provider:
        make: Callable[[int], str] = lambda i: provider(rng, places[i])
    else:
        span = _number_span(label, column)
        if span:
            numbers, show = span
            if unique:
                return [show(n) for n in _sample(rng, label, numbers, count)]
            make = lambda i: show(rng.choice(numbers))
        else:
            make = _plain(rng, column)

    if not unique:
        return _with_blanks(rng, column, [make(i) for i in range(count)])
    seen: dict[str, None] = {}
    for i in range(count):
        for _ in range(MAX_TRIES):
            value = make(i)
            if value not in seen:
                seen[value] = None
                break
        else:
            raise RuleError(f"{label} must be unique, but there are not enough different values for {count} rows")
    return list(seen)


def _number_span(label: str, column: dict) -> tuple[range, Callable[[int], str]] | None:
    """Numbers and dates are both drawn from a range of whole steps, which keeps the limits exact."""
    rules = _rules(column)
    match column["dataType"]:
        case "INTEGER":
            low, high = _whole_range(label, rules, default_low=0, span=DEFAULT_SPAN)
            return range(low, high + 1), str
        case "DECIMAL":
            low, high = _limits(rules, 0, DEFAULT_SPAN)
            # round() first: 0.29 * 100 is 28.999999999999996
            low, high = math.ceil(round(low * 100, 6)), math.floor(round(high * 100, 6))
            if low > high:
                raise RuleError(f"{label} has no value with two decimals between its min and max")
            return range(low, high + 1), _cents
        case "DATE":
            low = date.fromisoformat(rules["min"]) if "min" in rules else None
            high = date.fromisoformat(rules["max"]) if "max" in rules else None
            low = low or min(DEFAULT_DATES[0], high or DEFAULT_DATES[0])
            high = high or max(DEFAULT_DATES[1], low)
            return range(low.toordinal(), high.toordinal() + 1), lambda n: date.fromordinal(n).isoformat()
    return None


def _plain(rng: Random, column: dict) -> Callable[[int], str]:
    match column["dataType"]:
        case "BOOLEAN":
            return lambda i: rng.choice(("true", "false"))
        case "TIMESTAMP":
            start = datetime.combine(DEFAULT_DATES[0], datetime.min.time())
            seconds = (DEFAULT_DATES[1] - DEFAULT_DATES[0]).days * 86400
            return lambda i: (start + timedelta(seconds=rng.randrange(seconds))).isoformat(sep=" ")
        case "CATEGORY":
            return lambda i: rng.choice(("A", "B", "C"))
        case _:
            return lambda i: f"{column['name']} {rng.randrange(10**9):09d}"


def _limits(rules: dict, default_low: int, span: int) -> tuple[float, float]:
    low, high = rules.get("min"), rules.get("max")
    if low is None:
        low = default_low if high is None or high >= default_low else high - span
    return low, low + span if high is None else high


def _whole_range(label: str, rules: dict, default_low: int, span: int) -> tuple[int, int]:
    low, high = _limits(rules, default_low, span)
    low, high = math.ceil(low), math.floor(high)
    if low > high:
        raise RuleError(f"{label} has no whole number between its min and max")
    return low, high


def _cents(value: int) -> str:
    sign = "-" if value < 0 else ""
    return f"{sign}{abs(value) // 100}.{abs(value) % 100:02d}"


def _sample(rng: Random, label: str, choices, count: int) -> list:
    if len(choices) < count:
        raise RuleError(f"{label} must be unique, but only {len(choices)} values are available for {count} rows")
    return rng.sample(choices, count)


def _with_blanks(rng: Random, column: dict, values: list[str]) -> list[str]:
    if not column.get("nullable"):
        return values
    return ["" if rng.random() < BLANK_SHARE else v for v in values]


def _text(value) -> str:
    return str(value).lower() if isinstance(value, bool) else str(value)
