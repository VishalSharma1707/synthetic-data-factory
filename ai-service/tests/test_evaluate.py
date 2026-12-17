import json
import unittest

import numpy as np
import pandas as pd

from app.columns import RARE, learnable
from app.evaluate import evaluate
from app.model_engine import generate_from_sample
from app.sample import split
from app.utility import _bars
from tests.test_model_engine import SCHEMA, UnusualSchemas, frames, make_sample

SEED = 5


class GoodData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = make_sample()
        # Twice as many rows as the source: more synthetic rows give an attacker more to work with
        counts = {name: 2 * len(frame) for name, frame in cls.source.items()}
        cls.made = frames(generate_from_sample(SCHEMA, cls.source, counts, SEED))
        cls.reports = evaluate(SCHEMA, cls.source, cls.made, SEED)

    def test_passes_with_room_to_spare(self):
        utility, privacy = self.reports["utility"], self.reports["privacy"]
        self.assertTrue(utility["passed"] and privacy["passed"])
        self.assertGreater(utility["metrics"]["summary"]["quality"], 0.9)
        self.assertEqual(privacy["metrics"]["summary"]["identifiableCopies"], 0)
        self.assertLess(privacy["metrics"]["summary"]["attackAuc"], 0.59)

    def test_a_model_learns_as_much_from_synthetic_rows(self):
        summary = self.reports["utility"]["metrics"]["summary"]
        self.assertAlmostEqual(summary["mlReal"], summary["mlSynthetic"], delta=0.03)

    def test_is_plain_json(self):
        json.dumps(self.reports, allow_nan=False)

    def test_shows_nothing_personal_or_rare(self):
        text = json.dumps(self.reports)
        for secret in ("Realname", "Real street", "secret note", "Onlyone"):
            self.assertNotIn(secret, text)


class BadData(unittest.TestCase):
    """A report that never fails proves nothing."""

    def setUp(self):
        self.source = make_sample(homes=500)

    def test_copying_the_source_fails_privacy(self):
        training, _ = split(SCHEMA, self.source, SEED)
        privacy = evaluate(SCHEMA, self.source, training, SEED)["privacy"]
        self.assertFalse(privacy["passed"])
        self.assertGreater(privacy["metrics"]["summary"]["identifiableCopies"], 100)
        self.assertGreater(privacy["metrics"]["summary"]["attackAuc"], 0.9)

    def test_almost_copying_is_caught_by_the_attack(self):
        training, _ = split(SCHEMA, self.source, SEED)
        close = {name: frame.copy() for name, frame in training.items()}
        paid = close["payment"]["amount"].astype(float)
        close["payment"]["amount"] = [f"{v + 0.01:.2f}" for v in paid]
        tables = {t["table"]: t for t in evaluate(SCHEMA, self.source, close, SEED)["privacy"]["metrics"]["tables"]}
        self.assertLess(tables["payment"]["identifiableCopies"], 50)
        self.assertGreater(tables["payment"]["attackAuc"], 0.9)

    def test_shuffled_columns_lose_their_relations(self):
        shuffled = {name: pd.DataFrame({c: f[c].sample(frac=1, random_state=i).to_numpy() for i, c in enumerate(f)})
                    for name, f in self.source.items()}
        summary = evaluate(SCHEMA, self.source, shuffled, SEED)["utility"]["metrics"]["summary"]
        self.assertGreater(summary["columnShapes"], 0.99)
        self.assertLess(summary["columnPairs"], 0.8)
        self.assertLess(summary["mlSynthetic"], summary["mlReal"] - 0.1)

    def test_too_few_held_back_rows_do_not_pass(self):
        small = make_sample(homes=20)
        privacy = evaluate(SCHEMA, small, small, SEED)["privacy"]
        self.assertFalse(privacy["passed"])
        self.assertIn("Too few", privacy["metrics"]["tables"][0]["reason"])


class OddCases(unittest.TestCase):
    def test_tables_with_little_to_learn(self):
        case = UnusualSchemas()
        case.setUp()
        counts = {"home": 400, "shop": 400, "card": 200, "visit": 1200}
        rows = generate_from_sample(case.schema, case.sample, counts, 1)
        made = {t["name"]: pd.DataFrame(rows[t["name"]], columns=[c["name"] for c in t["columns"]]) for t in case.schema["tables"]}
        reports = evaluate(case.schema, case.sample, made, 1)
        json.dumps(reports, allow_nan=False)
        tables = {t["table"]: t for t in reports["privacy"]["metrics"]["tables"]}
        self.assertFalse(tables["home"]["measured"])
        self.assertTrue(tables["visit"]["measured"])

    def test_one_table_without_links(self):
        rng = np.random.default_rng(0)
        size = rng.integers(1, 1000, 500)
        source = {"t": pd.DataFrame({"size": size.astype(str), "cost": (size * 3 + rng.integers(0, 50, 500)).astype(str)})}
        schema = {"tables": [{"name": "t", "columns": [{"name": "size", "dataType": "INTEGER"}, {"name": "cost", "dataType": "INTEGER"}]}]}
        made = {"t": pd.DataFrame(generate_from_sample(schema, source, {"t": 500}, 1)["t"], columns=["size", "cost"])}
        summary = evaluate(schema, source, made, 1)["utility"]["metrics"]["summary"]
        self.assertGreater(summary["quality"], 0.9)
        self.assertIsNone(summary["links"])

    def test_small_groups_are_hidden_and_cannot_be_worked_out(self):
        source = pd.Series([str(v) for v in [1.5] * 3 + list(np.linspace(10, 20, 200))] + [""] * (RARE - 1))
        bars = {b["label"]: b["source"] for b in _bars(learnable("DECIMAL", source), source, source)["bars"]}
        self.assertIsNone(bars["(blank)"])
        self.assertGreaterEqual(sum(v is None for v in bars.values()), 2)


if __name__ == "__main__":
    unittest.main()
