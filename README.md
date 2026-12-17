# Privacy-Preserving Synthetic Data Factory (UC44)

| Folder | What it is |
|---|---|
| `backend/` | Java 25, Spring Boot 4: API, permissions, approvals, audit |
| `ai-service/` | Python 3.13, FastAPI: generation and evaluation only |
| `frontend/` | Angular, TypeScript |
| `infra/` | Keycloak realm and database initialisation |
| `docs/` | Decision log and updates for the documentation pack |

## Run on one PC without Docker (practice only)
1. `node dev/run.mjs`
2. Your browser opens http://localhost:8080. Choose `requester`, `owner` or `privacy`. There is no password: sign-in is a stand-in.
3. Press Ctrl+C in the window to stop.

In VS Code: open this folder and press Ctrl+Shift+B.

Try it with the made-up files in `dev/sample-data/`. Practice data is kept in `data/dev/`; delete that folder to start again. First time only: build the backend and frontend (see Run tests), then run `npm install` in `dev/`.

## Run everything with Docker
Needs Docker with Compose.
1. Copy `.env.example` to `.env` and replace every `change-me`.
2. Run `docker compose up --build`.
3. Open http://localhost:8080 and sign in as `requester`, `owner` or `privacy` with the `DEMO_USER_PASSWORD` you set.

Health check: http://localhost:8080/health

## Run tests
- Backend: `./mvnw test` in `backend/`. On the team's build PC use Git Bash: `mvnw.cmd` does not work there
- AI service: `pip install -r requirements-dev.txt`, then `pytest` in `ai-service/`
- Frontend: `npm ci`, then `npm test` in `frontend/`

On the team's build PC, company policy only allows Python to start from `Desktop/SARJAN`. Copy `ai-service/` there, then run from the copy:
`& "$HOME/Desktop/SARJAN/venv/Scripts/python.exe" -m pytest`

To turn the updates and decision log into PDFs, run `tools/docs_to_pdf.py` from this folder. The PDFs go to `docs/pdf/`.

If the backend stops on Windows with "Unable to establish loopback connection", add `-Djdk.net.unixdomain.tmpdir=C:/Users/<you>` to the `java` command.

On a server, the site and Keycloak must both use HTTPS: browsers block the sign-in library on plain HTTP except on localhost.
