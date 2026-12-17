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
| 11 | - | Generation library | SDV, Synthcity, ydata-synthetic | Waiting for the SDV licence answer | Decided: see 25 |
| 12 | 17 Dec 2026 | A link needs a matching column name and every value present in the parent | Match on values only | Values alone would link unrelated columns that both hold small numbers | Decided |
| 13 | 17 Dec 2026 | Keys and links a user claims are re-checked against the full uploaded files | Trust the user's edit | 100% referential integrity needs a correct starting point | Decided |
| 14 | 17 Dec 2026 | Single-column primary keys only | Composite keys | Covers the demo schema; composite keys add a lot of work | Decided |
| 15 | 17 Dec 2026 | The Data Owner may approve a source with warnings, which stay visible | Block approval | The owner is accountable and may know the column is safe | Proposed |
| 16 | 17 Dec 2026 | Java checks every generated file again before it is accepted | Trust the generator | A separate check means a generator bug cannot hide itself | Decided |
| 17 | 17 Dec 2026 | Made-up Aadhaar, PAN and phone numbers use forms that are never issued | Realistic-looking numbers | A random realistic number could belong to a real person. Some strict format checks will refuse ours | Proposed |
| 18 | 17 Dec 2026 | The rules engine uses only the Python standard library | Faker | No licence question and nothing extra to install; names come from our own short list | Decided |
| 19 | 17 Dec 2026 | Unreleased datasets can be previewed (20 rows per table) but not downloaded | Allow download at once | Nothing leaves before the release approval | Decided |
| 20 | 17 Dec 2026 | Model-based data cannot be released until its utility and privacy reports exist and pass | Let the Privacy Officer override | A clear rule is easier to defend than a judgement call | Decided |
| 21 | 17 Dec 2026 | Rules-only data needs no utility or privacy report | Require both for everything | It never saw source data, so there is nothing to compare or leak. Its proof is the check of keys, links and rules | Proposed |
| 22 | 17 Dec 2026 | A decision is final: rejected data is generated again, not resubmitted | Allow resubmission | Keeps the audit trail simple | Decided |
| 23 | 17 Dec 2026 | On the build PC, Python files are copied to the SARJAN folder and run there; the repository stays the master copy | Run them from the repository | Company policy only allows Python files to start from SARJAN | Decided |
| 24 | 17 Dec 2026 | Use SDMetrics for the utility score, although it installs `copulas`, which has the Business Source Licence | Write our own score | The target is stated as an SDMetrics score. The licence question now covers SDMetrics too, not only SDV | Open |
| 25 | 17 Dec 2026 | Our own generation engine, built with scikit-learn decision trees | SDV, Synthcity, ydata-synthetic | Open licence (BSD), and no waiting for the SDV licence answer. Settles 11 | Decided |
| 26 | 17 Dec 2026 | Hold back 20% of the sample and never learn from it | Learn from the whole sample | The privacy report needs people the engine has not seen | Decided |
| 27 | 17 Dec 2026 | A category or text value, or a whole-row combination of values, seen in fewer than 5 source rows is never repeated. Common combinations may repeat | Remove every row that matches a source row | Common combinations identify nobody, and removing them would distort the data. This defines what "0 exact copies" means, so the team should agree. A single number or date may still match by chance | Proposed |
| 28 | 17 Dec 2026 | At least 100 training rows per table (about 125 uploaded) | Accept any size | Too few rows cannot be learned from safely | Decided |
| 29 | 17 Dec 2026 | Each group the engine learns from holds 20 to 80 source rows (a tenth of the table), and each new number comes from a range covering 5 to 10 source rows | 20 rows, and numbers drawn between two neighbouring values | The privacy report showed the old setting leaked: an attack score of 0.62 to 0.65. Quality stayed about the same | Decided |
| 30 | 17 Dec 2026 | The privacy result is decided by the worst table, not the average | Average of all tables | One leaking table is a leak | Decided |
| 31 | 17 Dec 2026 | Data that fails a report is kept as a draft that cannot be released | Delete it | People can see why it failed | Decided |
| 32 | 17 Dec 2026 | 3D is used for the data model only; charts stay flat | 3D throughout | The 3D model shows how tables connect. 3D charts distort numbers | Decided |
| 33 | 17 Dec 2026 | `three.js` (MIT) for 3D and the Public Sans font (OFL), both packaged with the app | Load them from the internet | The server may have no internet access | Decided |
