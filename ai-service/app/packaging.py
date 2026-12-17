"""Packs generated tables as one CSV per table inside a zip file."""
import csv
import io
import zipfile


def to_zip(schema: dict, rows: dict[str, list[list[str]]]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for table in schema["tables"]:
            with archive.open(f"{table['name']}.csv", "w") as raw, io.TextIOWrapper(raw, "utf-8", newline="") as text:
                writer = csv.writer(text)
                writer.writerow([c["name"] for c in table["columns"]])
                writer.writerows(rows[table["name"]])
    return buffer.getvalue()
