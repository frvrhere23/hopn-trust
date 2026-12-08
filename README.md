# HOPn Trust

**Multi-tenant supplier data management and quality platform**

HOPn Trust is a web application for managing supplier data across multiple organisations. It provides role-based access control, CSV ingestion, automated data quality assessment, and an auditable workflow for reviewing supplier records.

The platform is built with React, Node.js, Express, and MongoDB.

## Key capabilities

- **Multi-tenant architecture:** Organisation-specific data isolation.
- **Authentication and access control:** Secure account authentication and role-based permissions.
- **Supplier data ingestion:** Upload supplier records through CSV files.
- **Data quality assessment:** Evaluate supplier records using configurable quality thresholds.
- **Record routing:** Classify records into Pass, Quarantine, and Reject outcomes.
- **Review workflow:** Allow authorised users to review and manage quarantined records.
- **Audit trail:** Record important user actions for traceability.
- **Organisation settings:** Configure quality thresholds for individual organisations.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Node.js, Express |
| Database | MongoDB, Mongoose |
| Authentication | JWT and secure cookies |
| Security | Helmet, CORS, rate limiting |
| Deployment | Docker, Docker Compose |

## Architecture overview

The application follows a client-server architecture.

```text
          React Frontend
                |
                | HTTP / API requests
                v
         Express REST API
                |
        Authentication & RBAC
                |
        Business Logic Layer
                |
                v
             MongoDB
```

The backend is responsible for authentication, authorisation, data validation, supplier processing, and organisation-level access enforcement.

The frontend provides the user interface for interacting with these capabilities.

## Getting started

### Prerequisites

- Git
- Docker
- Docker Compose v2

### 1. Clone the repository

```bash
git clone https://github.com/frvrhere23/hopn-trust.git
cd hopn-trust
```

### 2. Configure environment variables

Create a local environment file:

```bash
cp .env.example .env
```

Generate secure secrets:

```bash
openssl rand -hex 32
openssl rand -hex 16
```

Set the generated values in `.env`:

- `JWT_SECRET`: generated application signing secret.
- `MONGO_PASSWORD`: generated MongoDB password.
- `SEED_PASSWORD`: password for the demo accounts (at least 10 characters).

Review the remaining settings in `.env.example` and configure them as required.

**Security:** Never commit `.env` or production credentials to version control.

### 3. Start the application

```bash
docker compose up --build
```

Once the containers are running, open:

http://localhost:8080

To stop the application:

```bash
docker compose down
```

## Demo accounts

When demo seeding is enabled with `SEED_DEMO=true`, the following accounts are created:

| Email | Role | Organisation |
|---|---|---|
| admin@acme-demo.example | Administrator | Acme Demo |
| analyst@acme-demo.example | Analyst | Acme Demo |
| viewer@acme-demo.example | Viewer | Acme Demo |
| admin@globex-demo.example | Administrator | Globex Demo |

All demo accounts share the password configured through `SEED_PASSWORD`.

**Demo data behaviour:** Initial demo data is created only when the Acme administrator account does not already exist. Changing `SEED_PASSWORD` does not reset existing account passwords.

Demo accounts are intended for evaluation and development, not production use.

## GLEIF sample dataset

The sample datasets in `data/` use real company names, countries, LEIs and last-updated dates from the [GLEIF Global LEI Index](https://www.gleif.org/en/lei-data/gleif-concatenated-file). GLEIF makes the LEI data available under [CC0 1.0](https://www.gleif.org/en/meta/lei-data-terms-of-use). This snapshot was retrieved on **8 December 2026**.

The source was sampled through the GLEIF API across 10 countries and five registration statuses (ISSUED, LAPSED, RETIRED, MERGED and ANNULLED). For each country/status pair, the builder selects a deterministic page and keeps up to 12 unique records; pairs without records contribute none. The complete sample is split into alternating rows between `gleif-acme.csv` and `gleif-globex.csv`. **Email addresses and supplier tiers are generated placeholders, not GLEIF data.**

Verify sample records in the [GLEIF search](https://search.gleif.org/):

- [894500WUIDGEQBS0OO69 — KASTRATI Immobilien GmbH](https://search.gleif.org/#/record/894500WUIDGEQBS0OO69/record)
- [39120001IO1IEBNJB640 — CHORUS CleanTech GmbH & Co. Solarpark Bockelwitz KG](https://search.gleif.org/#/record/39120001IO1IEBNJB640/record)
- [984500D6FF8C3756C450 — CHINA UNIPOWER PLC](https://search.gleif.org/#/record/984500D6FF8C3756C450/record)
- [984500EB43E1379DBA55 — DENALI](https://search.gleif.org/#/record/984500EB43E1379DBA55/record)
- [9845006ED2F2A4M42D85 — New Feet B.V.](https://search.gleif.org/#/record/9845006ED2F2A4M42D85/record)
- [894500MLQPH8XPUW0A48 — ALMA1921 MANAGEMENT SL](https://search.gleif.org/#/record/894500MLQPH8XPUW0A48/record)
- [9845006B842C01377F89 — FRAME IMMOBILIARE S.R.L.](https://search.gleif.org/#/record/9845006B842C01377F89/record)
- [254900OOHV52IK3UN713 — MANNING-SQUIRES-HENNIG CO., INC.](https://search.gleif.org/#/record/254900OOHV52IK3UN713/record)

For the seeded demo organizations, the available demo emails are `admin@acme-demo.example`, `analyst@acme-demo.example`, `viewer@acme-demo.example` and `admin@globex-demo.example`. No demo passwords are published; configure `SEED_PASSWORD` locally. Upload the matching CSV **once per organization**—repeated uploads add more records and change dashboard totals.

## Configuration

Application configuration is managed through environment variables.

The main settings include:

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Application authentication signing secret |
| `MONGODB_URI` | Optional external MongoDB connection string |
| `MONGO_PASSWORD` | Password for the bundled MongoDB setup |
| `SEED_DEMO` | Enables demo data creation |
| `SEED_PASSWORD` | Password shared by demo accounts |
| `CLIENT_ORIGIN` | Allowed frontend origin |
| `CLIENT_DIST` | Built frontend directory |
| `NODE_ENV` | Application environment |
| `PORT` | Backend listening port |

For local development, leaving `MONGODB_URI` empty uses the MongoDB service configured in Docker Compose.

For an external MongoDB deployment, configure `MONGODB_URI` with the appropriate connection string and database name.

## Testing

Run the backend test suite:

```bash
cd server
npm ci
npm test
```

Tests should be run before submitting changes or deploying a new version.

## Security considerations

HOPn Trust incorporates several security controls:

- Password hashing.
- Authentication-protected API routes.
- Role-based authorisation.
- Organisation-level data isolation.
- Secure cookie configuration.
- Cross-origin request restrictions.
- HTTP security headers.
- API rate limiting.
- Audit logging.

Production deployments should use unique secrets, restricted database credentials, HTTPS, and appropriate database network access rules.

Demo seeding should be disabled in production unless explicitly required for a controlled demonstration.

## Repository structure

```text
hopn-trust/
├── client/          # React frontend
├── server/          # Express backend
├── sample-data/     # Sample supplier datasets
├── docker-compose.yml
├── package.json
├── .env.example
└── README.md
```

## Project objective

The project demonstrates how a multi-tenant supplier data platform can combine access control, data quality assessment, review workflows, and auditability in a single deployable application.
## Dashboard and demo dataset

The Dashboard page (all roles) shows totals by route, score distribution, top 10 countries,
most frequent reason codes and staleness of last_updated, with an upload filter. Viewers see
accepted and approved records only, matching the Suppliers page. `GET /api/stats` takes the
organisation from the session, never from the request.

**Data source:** GLEIF Global LEI Index (CC0 1.0), https://www.gleif.org/en/meta/lei-data-terms-of-use ,
sampled 2026-12-08T08:55:38.361Z. The sample covers 10 countries and 5 registration statuses (one deterministic page
per combination), category GENERAL only, company data only, no personal data. See
`data/sampling-log.txt`.

**What is real and what is not:** names, countries and last_updated dates are real GLEIF records.
Emails and tiers are generated placeholders (GLEIF does not publish them). No defects were added.
Scores reflect the real last_updated dates (older dates trigger STALE_DATE and VERY_STALE_DATE).
Reject is 0 because real records have names and valid countries.

**Verify a record:** take any LEI from `data/sample-leis.txt` and open
https://search.gleif.org/#/record/LEI/record (replace LEI).

**Reproduce:**
```
cd server
node scripts/build-dataset.mjs
node scripts/split-dataset.mjs ../data/gleif-all.csv
node scripts/check-dataset.mjs ../data/gleif-acme.csv
scripts/upload-dataset.sh ../data/gleif-acme.csv admin@acme-demo.example
scripts/upload-dataset.sh ../data/gleif-globex.csv admin@globex-demo.example
```
Upload each file once per organisation: a second upload marks every row DUPLICATE_EXISTING.

**Demo logins:** admin@acme-demo.example, analyst@acme-demo.example, viewer@acme-demo.example,
admin@globex-demo.example (password set through SEED_PASSWORD).

**Tenant isolation:** Acme and Globex hold different halves of the same sample. The integration
test checks that one organisation cannot see the other's numbers.

**Limits:** the sample is not random and does not represent the whole registry; records are legal
entities, not verified suppliers; non-Latin names produce an empty duplicate key.

**Live demo:** https://hopn-trustbhir.infrlo.com
