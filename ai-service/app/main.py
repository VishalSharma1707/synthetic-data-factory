"""Internal AI service. Only the Java API calls it; it is not published outside the Docker network."""
import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException


def require_token(x_service_token: str = Header(default="")) -> None:
    expected = os.environ.get("AI_SERVICE_TOKEN", "")
    # An unset secret must refuse everything, not match an empty header.
    if not expected or not secrets.compare_digest(x_service_token.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Invalid service token")


app = FastAPI(title="SDF AI service", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "UP"}


@app.get("/v1/engines", dependencies=[Depends(require_token)])
def engines() -> dict[str, list[str]]:
    """Generation engines available in this build."""
    return {"engines": []}
