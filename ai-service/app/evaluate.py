"""Makes both reports for one generated dataset."""
from app import privacy, utility
from app.records import build
from app.sample import Frames, split


def evaluate(schema: dict, sample: Frames, synthetic: Frames, seed: int) -> dict:
    """The seed must be the one used to generate: it decides which rows were held back."""
    training, holdout = split(schema, sample, seed)
    records = build(schema, {"source": sample, "training": training, "holdout": holdout, "synthetic": synthetic})
    return {"utility": utility.report(schema, sample, synthetic, records, seed), "privacy": privacy.report(records, seed)}
