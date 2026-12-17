# Decision log

| # | Date | Decision | Options considered | Reason | Status |
|---|---|---|---|---|---|
| 1 | 17 Dec 2026 | Spring Boot 4 on Java 25 for services | .NET 10 | Team choice | Decided |
| 2 | 17 Dec 2026 | Angular for screens | React | Team choice | Decided |
| 3 | 17 Dec 2026 | Generation and evaluation in a separate FastAPI service, called over REST | Everything in Java | The stack rule limits Python to AI work | Decided |
| 4 | 17 Dec 2026 | Maker-checker enforced in the database as well as the API | API only | A code mistake still cannot let someone approve their own request | Decided |
| 5 | 17 Dec 2026 | Audit table is append-only | Ordinary table | Updates and deletes are refused by a trigger | Decided |
| 6 | 17 Dec 2026 | Personal columns are marked in the registry and filled by providers, never learned from | Train on all columns | A model could repeat real names | Decided |
| 7 | 17 Dec 2026 | Store files on a Docker volume first | MinIO | The public MinIO image tag we tried was not available on Docker Hub | Proposed |
| 8 | 17 Dec 2026 | Queue jobs in PostgreSQL first | Kafka | One fewer system to run in a three-day sprint | Proposed |
| 9 | 17 Dec 2026 | Demo schema `household -> beneficiary -> payment`, derived from Adult census | Other public data | Public data; must be described as a constructed stand-in | Proposed |
| 10 | 17 Dec 2026 | Membership inference passes at AUC 0.60 or lower | Wait for an official number | 0.50 is random guessing; the brief gives no number | Proposed |
| 11 | - | Generation library | SDV, Synthcity, ydata-synthetic | Waiting for the SDV licence answer | Open |
| 12 | 17 Dec 2026 | A link needs a matching column name and every value present in the parent | Match on values only | Values alone would link unrelated columns that both hold small numbers | Decided |
| 13 | 17 Dec 2026 | Keys and links a user claims are re-checked against the full uploaded files | Trust the user's edit | 100% referential integrity needs a correct starting point | Decided |
| 14 | 17 Dec 2026 | Single-column primary keys only | Composite keys | Covers the demo schema; composite keys add a lot of work | Decided |
| 15 | 17 Dec 2026 | The Data Owner may approve a source with warnings, which stay visible | Block approval | The owner is accountable and may know the column is safe | Proposed |
