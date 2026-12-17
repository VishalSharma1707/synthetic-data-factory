"""Turns CSV text into numbers a tree can learn from, and back."""
import numpy as np
import pandas as pd

# A value seen in fewer rows than this could point to a person, so it is never repeated in the output.
RARE = 5

DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y")
EPOCH = pd.Timestamp("1970-01-01")


class NumberColumn:
    """Numbers, dates and timestamps. Blanks are NaN."""

    discrete = False

    def __init__(self, data_type: str, values: pd.Series):
        self.data_type = data_type
        filled = values[values != ""]
        if data_type == "DATE":
            self.format = next(
                (f for f in DATE_FORMATS if pd.to_datetime(filled, format=f, errors="coerce").notna().all()), DATE_FORMATS[0]
            )
        # Keep the precision people used: 1200.50 has two decimals
        self.decimals = 0
        if data_type == "DECIMAL" and len(filled):
            self.decimals = min(6, int(filled.str.partition(".")[2].str.len().max()))

    def encode(self, values: pd.Series) -> np.ndarray:
        if self.data_type == "DATE":
            days = pd.to_datetime(values.where(values != ""), format=self.format) - EPOCH
            return days.dt.total_seconds().to_numpy(float) / 86400
        if self.data_type == "TIMESTAMP":
            times = pd.to_datetime(values.where(values != ""), format="ISO8601", utc=True).dt.tz_localize(None) - EPOCH
            return np.floor(times.dt.total_seconds().to_numpy(float))
        return self.tidy(pd.to_numeric(values.where(values != "")).to_numpy(float))

    def tidy(self, numbers: np.ndarray) -> np.ndarray:
        """Round to a value this column could really hold. Adding zero turns -0.0 into 0.0."""
        return np.round(numbers, self.decimals) + 0.0

    def decode(self, numbers: np.ndarray) -> list[str]:
        if self.data_type in ("DATE", "TIMESTAMP"):
            unit, shape = ("D", self.format) if self.data_type == "DATE" else ("s", "%Y-%m-%d %H:%M:%S")
            text = pd.Series(pd.to_datetime(numbers, unit=unit)).dt.strftime(shape)
            return text.fillna("").tolist()
        return ["" if np.isnan(n) else f"{n:.{self.decimals}f}" for n in numbers]


class LevelColumn:
    """A fixed set of values. A blank is one of them. Unknown or rare values are NaN."""

    discrete = True

    def __init__(self, values: pd.Series):
        counts = values.value_counts()
        self.levels = counts[counts >= RARE].index.tolist()
        self.codes = {level: float(i) for i, level in enumerate(self.levels)}

    def encode(self, values: pd.Series) -> np.ndarray:
        return values.map(self.codes).to_numpy(float)

    def tidy(self, numbers: np.ndarray) -> np.ndarray:
        return numbers

    def decode(self, numbers: np.ndarray) -> list[str]:
        return [self.levels[int(n)] for n in numbers]


def learnable(data_type: str, values: pd.Series) -> NumberColumn | LevelColumn | None:
    """None when no value is common enough to repeat safely, such as free text."""
    if data_type in ("INTEGER", "DECIMAL", "DATE", "TIMESTAMP"):
        return NumberColumn(data_type, values)
    column = LevelColumn(values)
    return column if any(column.levels) else None
