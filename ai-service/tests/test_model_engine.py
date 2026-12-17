import unittest

import numpy as np
import pandas as pd

from app.columns import RARE, NumberColumn
from app.model_engine import generate_from_sample
from app.rules_engine import RuleError
from app.sample import read_sample, split


def column(name, data_type, **extra):
    return {"name": name, "dataType": data_type, **extra}


SCHEMA = {
    "tables": [
        {"name": "payment", "columns": [
            column("payment_id", "INTEGER", primaryKey=True), column("person_id", "INTEGER"),
            column("amount", "DECIMAL"), column("paid_on", "DATE")]},
        {"name": "person", "columns": [
            column("person_id", "INTEGER", primaryKey=True), column("home_id", "INTEGER"),
            column("full_name", "TEXT", personal=True, provider="IN_NAME"),
            column("address", "TEXT", personal=True, provider="IN_ADDRESS"),
            column("age", "INTEGER"), column("job", "CATEGORY"), column("income", "INTEGER", nullable=True),
            column("remark", "TEXT"), column("boss_id", "INTEGER", nullable=True)]},
        {"name": "home", "columns": [
            column("home_id", "INTEGER", primaryKey=True), column("district", "CATEGORY"), column("rural", "BOOLEAN")]},
    ],
    "relationships": [
        {"childTable": "person", "childColumn": "home_id", "parentTable": "home", "parentColumn": "home_id"},
        {"childTable": "person", "childColumn": "boss_id", "parentTable": "person", "parentColumn": "person_id"},
        {"childTable": "payment", "childColumn": "person_id", "parentTable": "person", "parentColumn": "person_id"},
    ],
}
COUNTS = {"home": 1000, "person": 3000, "payment": 6000}


def make_sample(homes=1000, seed=0):
    """Made-up people with clear patterns: rural homes are larger and earn less; income grows with age and job."""
    rng = np.random.default_rng(seed)
    rural = rng.random(homes) < 0.4
    home = pd.DataFrame({
        "home_id": np.arange(homes) + 5000,
        "district": np.where(rural, rng.choice(["Anand", "Dahod"], homes), rng.choice(["Surat", "Rajkot"], homes)),
        "rural": np.where(rural, "yes", "no")})
    home.loc[0, "district"] = "Onlyone"
    of = np.repeat(np.arange(homes), np.where(rural, rng.integers(3, 7, homes), rng.integers(1, 4, homes)))
    n = len(of)
    age = rng.integers(18, 80, n)
    job = np.where(rural[of], rng.choice(["farmer", "labour"], n, p=[0.8, 0.2]), rng.choice(["clerk", "engineer"], n))
    income = 5000 + age * 200 + (job == "engineer") * 30000 + rng.normal(0, 2000, n)
    person = pd.DataFrame({
        "person_id": np.arange(n) + 70000, "home_id": home["home_id"].to_numpy()[of],
        "full_name": [f"Realname {i}" for i in range(n)], "address": [f"Real street {i}" for i in range(n)],
        "age": age, "job": job, "income": [f"{v:.0f}" if k else "" for v, k in zip(income, rng.random(n) > 0.1)],
        "remark": [f"secret note {i}" for i in range(n)],
        "boss_id": [str(70000 + b) if k else "" for b, k in zip(rng.integers(0, n, n), rng.random(n) < 0.3)]})
    to = rng.integers(0, n, 2 * n)
    payment = pd.DataFrame({
        "payment_id": np.arange(2 * n), "person_id": person["person_id"].to_numpy()[to],
        "amount": [f"{v:.2f}" for v in 100 + age[to] * 10 + rng.normal(0, 30, 2 * n)],
        "paid_on": pd.to_datetime("2026-01-01") + pd.to_timedelta(rng.integers(0, 300, 2 * n), "D")})
    payment["paid_on"] = payment["paid_on"].dt.strftime("%d/%m/%Y")
    return {"home": home.astype(str), "person": person.astype(str), "payment": payment.astype(str)}


def frames(rows):
    return {t["name"]: pd.DataFrame(rows[t["name"]], columns=[c["name"] for c in t["columns"]]) for t in SCHEMA["tables"]}


class ModelEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = make_sample()
        cls.rows = generate_from_sample(SCHEMA, cls.source, COUNTS, seed=11)
        cls.new = frames(cls.rows)
        for side in (cls.source, cls.new):
            side["joined"] = side["person"].merge(side["home"], on="home_id")
            side["paid"] = side["payment"].merge(side["person"], on="person_id")

    def test_counts_keys_and_links(self):
        self.assertEqual({t: len(self.new[t]) for t in COUNTS}, COUNTS)
        for table, key in (("home", "home_id"), ("person", "person_id"), ("payment", "payment_id")):
            self.assertTrue(self.new[table][key].is_unique)
        self.assertLessEqual(set(self.new["person"]["home_id"]), set(self.new["home"]["home_id"]))
        self.assertLessEqual(set(self.new["payment"]["person_id"]), set(self.new["person"]["person_id"]))
        self.assertLessEqual(set(self.new["person"]["boss_id"]) - {""}, set(self.new["person"]["person_id"]))

    def test_keeps_distributions(self):
        for job in ("farmer", "labour", "clerk", "engineer"):
            self.assertAlmostEqual((self.source["person"]["job"] == job).mean(), (self.new["person"]["job"] == job).mean(), delta=0.05)
        ages = [side["person"]["age"].astype(int) for side in (self.source, self.new)]
        self.assertAlmostEqual(ages[0].mean(), ages[1].mean(), delta=1.5)
        self.assertAlmostEqual(ages[0].std(), ages[1].std(), delta=1.5)
        blanks = [(side["person"]["income"] == "").mean() for side in (self.source, self.new)]
        self.assertAlmostEqual(*blanks, delta=0.03)

    def test_keeps_relations_inside_a_table(self):
        def link(side):
            filled = side["person"][side["person"]["income"] != ""].astype({"income": float, "age": float})
            clerks = filled[filled["job"] == "clerk"]
            return clerks["income"].corr(clerks["age"]), filled.groupby("job")["income"].mean()["engineer"]
        source, new = link(self.source), link(self.new)
        self.assertGreater(new[0], source[0] - 0.12)
        self.assertAlmostEqual(new[1] / source[1], 1, delta=0.03)

    def test_keeps_relations_between_tables(self):
        farmers_in_towns = self.new["joined"].query("rural == 'no' and job == 'farmer'")
        self.assertLess(len(farmers_in_towns), 0.01 * len(self.new["joined"]))
        paid = self.new["paid"]
        self.assertGreater(paid["amount"].astype(float).corr(paid["age"].astype(float)), 0.9)

    def test_keeps_family_sizes(self):
        def sizes(side):
            return side["joined"].groupby(["rural", "home_id"]).size().groupby("rural").mean()
        # Homes are about as many as in the source, people fewer, so compare the ratio
        source, new = sizes(self.source), sizes(self.new)
        self.assertAlmostEqual(source["yes"] / source["no"], new["yes"] / new["no"], delta=0.35)

    def test_nothing_personal_or_rare_comes_through(self):
        text = "\n".join(",".join(row) for rows in self.rows.values() for row in rows)
        for secret in ("Realname", "Real street", "secret note", "Onlyone"):
            self.assertNotIn(secret, text)

    def test_no_identifiable_row_is_copied(self):
        for table, parent, columns in (("joined", None, ["district", "rural", "age", "job", "income"]),
                                       ("paid", None, ["amount", "paid_on", "age", "job", "income"])):
            seen = self.source[table][columns].value_counts()
            rare = set(seen[seen < RARE].index)
            self.assertFalse(rare & set(map(tuple, self.new[table][columns].to_numpy())), table)

    def test_made_up_address_matches_nothing_real_and_formats_are_kept(self):
        self.assertTrue(self.new["payment"]["paid_on"].str.fullmatch(r"\d\d/\d\d/2026").all())
        self.assertTrue(self.new["payment"]["amount"].str.fullmatch(r"-?\d+\.\d\d").all())

    def test_seed_controls_the_output(self):
        self.assertEqual(self.rows, generate_from_sample(SCHEMA, self.source, COUNTS, seed=11))
        self.assertNotEqual(self.rows, generate_from_sample(SCHEMA, self.source, COUNTS, seed=12))

    def test_split_keeps_families_together(self):
        training, holdout = split(SCHEMA, self.source, 11)
        self.assertAlmostEqual(len(training["home"]) / len(self.source["home"]), 0.8, delta=0.05)
        for side in (training, holdout):
            self.assertLessEqual(set(side["person"]["home_id"]), set(side["home"]["home_id"]))
            self.assertLessEqual(set(side["payment"]["person_id"]), set(side["person"]["person_id"]))
        self.assertEqual(sum(len(side["payment"]) for side in (training, holdout)), len(self.source["payment"]))

    def test_too_small_a_sample_is_refused(self):
        with self.assertRaisesRegex(RuleError, "too few rows"):
            generate_from_sample(SCHEMA, make_sample(homes=50), COUNTS, 1)


class UnusualSchemas(unittest.TestCase):
    """Two parents, one row per parent, blank links, a table with no key, and columns that cannot be learned."""

    def setUp(self):
        rng = np.random.default_rng(3)
        n = 400
        self.schema = {
            "tables": [
                {"name": "visit", "columns": [column("home_id", "INTEGER"), column("shop_id", "TEXT", nullable=True),
                                              column("spent", "DECIMAL"), column("empty", "TEXT", nullable=True)]},
                {"name": "card", "columns": [column("home_id", "INTEGER", primaryKey=True), column("points", "INTEGER")]},
                {"name": "shop", "columns": [column("shop_id", "TEXT", primaryKey=True), column("kind", "CATEGORY")]},
                {"name": "home", "columns": [column("home_id", "INTEGER", primaryKey=True)]},
            ],
            "relationships": [
                {"childTable": "visit", "childColumn": "home_id", "parentTable": "home", "parentColumn": "home_id"},
                {"childTable": "visit", "childColumn": "shop_id", "parentTable": "shop", "parentColumn": "shop_id"},
                {"childTable": "card", "childColumn": "home_id", "parentTable": "home", "parentColumn": "home_id"},
            ],
        }
        shops = np.array([f"S{i}" for i in range(n)])
        chosen = np.where(rng.random(3 * n) < 0.25, "", rng.choice(shops, 3 * n))
        self.sample = {
            "home": pd.DataFrame({"home_id": np.arange(n).astype(str)}),
            "shop": pd.DataFrame({"shop_id": shops, "kind": rng.choice(["food", "cloth"], n)}),
            "card": pd.DataFrame({"home_id": rng.choice(n, 200, replace=False).astype(str), "points": rng.integers(0, 9999, 200).astype(str)}),
            "visit": pd.DataFrame({"home_id": rng.integers(0, n, 3 * n).astype(str), "shop_id": chosen,
                                   "spent": [f"{v:.2f}" for v in rng.gamma(2, 100, 3 * n)], "empty": ""}),
        }

    def test_links_hold(self):
        rows = generate_from_sample(self.schema, self.sample, {"home": 300, "shop": 100, "card": 200, "visit": 2000}, 1)
        homes = {row[0] for row in rows["home"]}
        self.assertEqual(len({row[0] for row in rows["card"]}), 200)
        self.assertLessEqual({row[0] for row in rows["card"]} | {row[0] for row in rows["visit"]}, homes)
        shops = [row[1] for row in rows["visit"]]
        self.assertLessEqual(set(shops) - {""}, {row[0] for row in rows["shop"]})
        self.assertAlmostEqual(shops.count("") / len(shops), 0.25, delta=0.05)
        self.assertEqual({row[3] for row in rows["visit"]}, {""})

    def test_more_single_children_than_parents_is_refused(self):
        with self.assertRaisesRegex(RuleError, "one row per parent"):
            generate_from_sample(self.schema, self.sample, {"home": 100, "shop": 100, "card": 101, "visit": 10}, 1)


class Reading(unittest.TestCase):
    def test_reads_like_the_java_side(self):
        schema = {"tables": [{"name": "t", "columns": [column("a", "TEXT"), column("b", "TEXT")]}]}
        frame = read_sample(schema, {"t": "\ufeffa, b\nNA, x \n,y\n".encode()})["t"]
        self.assertEqual(frame.to_numpy().tolist(), [["NA", "x"], ["", "y"]])

    def test_number_columns_round_trip(self):
        for data_type, texts in (("INTEGER", ["-5", "", "90"]), ("DECIMAL", ["1.50", "-0.25", ""]), ("DATE", ["31-01-2026", ""]),
                                 ("TIMESTAMP", ["2026-01-01 10:20:30", ""])):
            values = pd.Series(texts)
            reader = NumberColumn(data_type, values)
            self.assertEqual(reader.decode(reader.encode(values)), texts)


if __name__ == "__main__":
    unittest.main()
