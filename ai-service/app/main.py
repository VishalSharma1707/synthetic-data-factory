"""Internal AI service. Only the Java API calls it; it is not published outside the Docker network."""
import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException, Response
from pydantic import BaseModel, Field

from app.packaging import to_zip
from app.rules_engine import RuleError, generate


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
    return {"engines": ["RULES"]}


@app.post("/v1/generate/rules", dependencies=[Depends(require_token)])
def generate_from_rules(request: GenerateRequest) -> Response:
    try:
        rows = generate(request.data_schema, request.row_counts, request.seed)
    except RuleError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return Response(to_zip(request.data_schema, rows), media_type="application/zip")
