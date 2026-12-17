"""Reads and writes the zip files exchanged with the Java API: one CSV per table."""
import csv
import io
import json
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


def from_zip(content: bytes) -> tuple[dict, dict[str, bytes]]:
    """Return request.json and the CSV of each table it names."""
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        request = json.loads(archive.read("request.json"))
        return request, _tables(archive, request["schema"])


def synthetic_from_zip(content: bytes, schema: dict) -> dict[str, bytes]:
    """Return the generated tables, which travel as they were stored: a zip inside the zip."""
    with zipfile.ZipFile(io.BytesIO(content)) as outer, zipfile.ZipFile(io.BytesIO(outer.read("synthetic.zip"))) as archive:
        return _tables(archive, schema)


def _tables(archive: zipfile.ZipFile, schema: dict) -> dict[str, bytes]:
    return {t["name"]: archive.read(f"{t['name']}.csv") for t in schema["tables"]}
