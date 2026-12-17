"""Internal AI service. Only the Java API calls it; it is not published outside the Docker network."""
import os
import secrets
import zipfile

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.evaluate import evaluate
from app.model_engine import generate_from_sample
from app.packaging import from_zip, synthetic_from_zip, to_zip
from app.rules_engine import RuleError, generate
from app.sample import read_sample


def require_token(x_service_token: str = Header(default="")) -> None:
    expected = os.environ.get("AI_SERVICE_TOKEN", "")
    # An unset secret must refuse everything, not match an empty header.
    if not expected or not secrets.compare_digest(x_service_token.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Invalid service token")


class GenerateRequest(BaseModel):
    """The Java API has already validated the schema, so it is passed through as it is."""

    data_schema: dict = Field(alias="schema")
    row_counts: dict[str, int] = Field(alias="rowCounts")
    seed: int


app = FastAPI(title="SDF AI service", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "UP"}


@app.get("/v1/engines", dependencies=[Depends(require_token)])
def engines() -> dict[str, list[str]]:
    """Generation engines available in this build."""
    return {"engines": ["RULES", "MODEL"]}


@app.post("/v1/generate/rules", dependencies=[Depends(require_token)])
def generate_from_rules(request: GenerateRequest) -> Response:
    try:
        rows = generate(request.data_schema, request.row_counts, request.seed)
    except RuleError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return Response(to_zip(request.data_schema, rows), media_type="application/zip")


@app.post("/v1/generate/model", dependencies=[Depends(require_token)])
async def generate_from_model(upload: Request) -> Response:
    """The zip holds request.json (the same fields as for rules) and the sample, one CSV per table."""
    # Learning takes seconds, so it runs in a thread and health checks keep answering
    return await run_in_threadpool(_learn_and_generate, await upload.body())


def _learn_and_generate(content: bytes) -> Response:
    try:
        body, files = from_zip(content)
        request = GenerateRequest.model_validate(body)
    except (zipfile.BadZipFile, KeyError, ValueError) as error:
        raise HTTPException(status_code=400, detail="Expected a zip with request.json and one CSV per table") from error
    try:
        sample = read_sample(request.data_schema, files)
        rows = generate_from_sample(request.data_schema, sample, request.row_counts, request.seed)
    except RuleError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return Response(to_zip(request.data_schema, rows), media_type="application/zip")


@app.post("/v1/evaluate", dependencies=[Depends(require_token)])
async def evaluate_dataset(upload: Request) -> dict:
    """The same zip as for /v1/generate/model, with the generated data added as synthetic.zip."""
    return await run_in_threadpool(_evaluate, await upload.body())


def _evaluate(content: bytes) -> dict:
    try:
        body, files = from_zip(content)
        request = GenerateRequest.model_validate(body)
        made = synthetic_from_zip(content, request.data_schema)
    except (zipfile.BadZipFile, KeyError, ValueError) as error:
        raise HTTPException(status_code=400, detail="Expected a zip with request.json, the sample and synthetic.zip") from error
    schema = request.data_schema
    return evaluate(schema, read_sample(schema, files), read_sample(schema, made), request.seed)
