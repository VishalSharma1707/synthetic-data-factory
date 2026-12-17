import csv
import io
import unittest
import zipfile

from app.packaging import to_zip
from app.places import PLACES
from app.rules_engine import RuleError, generate


def column(name, data_type="INTEGER", **extra):
    return {"name": name, "dataType": data_type, **extra}


def key(name, **extra):
    return column(name, primaryKey=True, **extra)


def link(child, child_column, parent, parent_column):
    return {"childTable": child, "childColumn": child_column, "parentTable": parent, "parentColumn": parent_column}


def schema(tables, *links):
    return {"tables": [{"name": n, "columns": c} for n, c in tables.items()], "relationships": list(links)}


# payment is listed first on purpose: order must come from the links
BENEFICIARIES = schema(
    {
        "payment": [
            key("payment_id"), column("beneficiary_id"), column("amount", "DECIMAL", rules={"min": 0.29, "max": 99.99}),
            column("paid_on", "DATE", rules={"min": "2026-02-27", "max": "2026-03-01"}),
        ],
        "beneficiary": [
            key("beneficiary_id", dataType="TEXT"), column("household_id"), column("head_id", "TEXT", nullable=True),
            column("full_name", "TEXT", personal=True, provider="IN_NAME"),
            column("phone", "TEXT", provider="IN_PHONE", rules={"unique": True}),
            column("aadhaar", "TEXT", provider="IN_AADHAAR"), column("pan", "TEXT", provider="IN_PAN"),
            column("gender", "CATEGORY", rules={"values": ["F", "M", "O"]}),
        ],
        "household": [
            key("household_id"), column("members", rules={"min": 1, "max": 12}), column("state", "TEXT", provider="IN_STATE"),
            column("district", "TEXT", provider="IN_DISTRICT"), column("pin", "TEXT", provider="IN_PINCODE"),
        ],
    },
    link("payment", "beneficiary_id", "beneficiary", "beneficiary_id"),
    link("beneficiary", "household_id", "household", "household_id"),
    link("beneficiary", "head_id", "beneficiary", "beneficiary_id"),
)
COUNTS = {"household": 300, "beneficiary": 1000, "payment": 3000}


def values(source, rows, table, name):
    columns = next(t["columns"] for t in source["tables"] if t["name"] == table)
    index = [c["name"] for c in columns].index(name)
    return [row[index] for row in rows[table]]


def one(data_type, count=200, **extra):
    source = schema({"t": [column("x", data_type, **extra)]})
    return values(source, generate(source, {"t": count}, 1), "t", "x")


class LinkedTables(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = generate(BENEFICIARIES, COUNTS, seed=42)

    def get(self, table, name):
        return values(BENEFICIARIES, self.rows, table, name)

    def test_row_counts(self):
        self.assertEqual({t: len(r) for t, r in self.rows.items()}, COUNTS)

    def test_keys_are_unique_and_links_have_no_orphans(self):
        for table, name in (("household", "household_id"), ("beneficiary", "beneficiary_id"), ("payment", "payment_id")):
            self.assertEqual(len(set(self.get(table, name))), COUNTS[table])
        self.assertLessEqual(set(self.get("payment", "beneficiary_id")), set(self.get("beneficiary", "beneficiary_id")))
        self.assertLessEqual(set(self.get("beneficiary", "household_id")), set(self.get("household", "household_id")))
        self.assertLessEqual(set(self.get("beneficiary", "head_id")) - {""}, set(self.get("beneficiary", "beneficiary_id")))

    def test_rules_hold(self):
        self.assertTrue(all(1 <= int(v) <= 12 for v in self.get("household", "members")))
        self.assertTrue(all(0.29 <= float(v) <= 99.99 for v in self.get("payment", "amount")))
        self.assertEqual(set(self.get("payment", "paid_on")), {"2026-02-27", "2026-02-28", "2026-03-01"})
        self.assertEqual(set(self.get("beneficiary", "gender")), {"F", "M", "O"})
        self.assertEqual(len(set(self.get("beneficiary", "phone"))), COUNTS["beneficiary"])

    def test_blanks_only_where_allowed(self):
        self.assertIn("", self.get("beneficiary", "head_id"))
        self.assertNotIn("", self.get("beneficiary", "household_id"))

    def test_state_district_and_pin_agree(self):
        places = zip(self.get("household", "state"), self.get("household", "district"), self.get("household", "pin"))
        self.assertLessEqual(set(places), set(PLACES))

    def test_identifiers_can_never_be_real(self):
        self.assertTrue(all(v[0] == "1" and len(v) == 12 for v in self.get("beneficiary", "aadhaar")))
        self.assertTrue(all(v[0] == "5" and len(v) == 10 for v in self.get("beneficiary", "phone")))
        self.assertTrue(all(v[3] == "X" and len(v) == 10 for v in self.get("beneficiary", "pan")))

    def test_seed_controls_the_output(self):
        self.assertEqual(self.rows, generate(BENEFICIARIES, COUNTS, seed=42))
        self.assertNotEqual(self.rows, generate(BENEFICIARIES, COUNTS, seed=43))

    def test_zip_holds_one_csv_per_table(self):
        with zipfile.ZipFile(io.BytesIO(to_zip(BENEFICIARIES, self.rows))) as archive:
            self.assertEqual(sorted(archive.namelist()), ["beneficiary.csv", "household.csv", "payment.csv"])
            read = list(csv.reader(io.TextIOWrapper(archive.open("household.csv"), "utf-8", newline="")))
        self.assertEqual(read[0][0], "household_id")
        self.assertEqual(read[1:], self.rows["household"])


class Limits(unittest.TestCase):
    def test_one_sided_limits(self):
        self.assertTrue(all(int(v) >= 5000 for v in one("INTEGER", rules={"min": 5000})))
        self.assertTrue(all(int(v) <= -5 for v in one("INTEGER", rules={"max": -5})))
        self.assertTrue(all(v <= "1990-01-01" for v in one("DATE", rules={"max": "1990-01-01"})))
        self.assertTrue(all(v >= "2030-01-01" for v in one("DATE", rules={"min": "2030-01-01"})))

    def test_negative_decimals(self):
        self.assertEqual(set(one("DECIMAL", rules={"min": -0.01, "max": 0.01})), {"-0.01", "0.00", "0.01"})

    def test_every_type_produces_values(self):
        for data_type in ("INTEGER", "DECIMAL", "TEXT", "CATEGORY", "BOOLEAN", "DATE", "TIMESTAMP"):
            self.assertTrue(all(one(data_type)), data_type)

    def test_impossible_rules_are_explained(self):
        for data_type, rules in (
            ("INTEGER", {"min": 1, "max": 5, "unique": True}),
            ("INTEGER", {"min": 1.2, "max": 1.8}),
            ("CATEGORY", {"values": ["a", "b"], "unique": True}),
            ("BOOLEAN", {"unique": True}),
        ):
            with self.assertRaisesRegex(RuleError, "t.x"):
                one(data_type, rules=rules)

    def test_one_to_one_link_needs_enough_parents(self):
        source = schema({"a": [key("id")], "b": [key("a_id")]}, link("b", "a_id", "a", "id"))
        rows = generate(source, {"a": 10, "b": 10}, 1)
        self.assertEqual(sorted(rows["a"]), sorted(rows["b"]))
        with self.assertRaises(RuleError):
            generate(source, {"a": 10, "b": 11}, 1)

    def test_missing_row_count_and_loops(self):
        with self.assertRaises(RuleError):
            generate(BENEFICIARIES, {"household": 1}, 1)
        loop = schema({"a": [key("id"), column("b")], "b": [key("id"), column("a")]}, link("a", "b", "b", "id"), link("b", "a", "a", "id"))
        with self.assertRaisesRegex(RuleError, "loop"):
            generate(loop, {"a": 1, "b": 1}, 1)


if __name__ == "__main__":
    unittest.main()
