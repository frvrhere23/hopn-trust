# HOPn Trust

Multi-tenant supplier data platform: secure accounts with role-based access, an admin panel, and a CSV quality gate that scores, routes and audits every row. Built with Node/Express, React and MongoDB.

## Quick start

Prerequisites: Docker with Compose v2.

```bash
git clone https://github.com/frvrhere23/hopn-trust && cd hopn-trust
cp .env.example .env
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env
sed -i "s|^MONGO_PASSWORD=.*|MONGO_PASSWORD=$(openssl rand -hex 16)|" .env
```

Edit `.env` and set `SEED_PASSWORD` (at least 10 characters). It becomes the password of the demo users.

```bash
docker compose up --build
```

Open http://localhost:8080.

With `SEED_DEMO=true`, these demo users are created. All use `SEED_PASSWORD`.

| Email | Role | Organisation |
|---|---|---|
| admin@acme-demo.example | Admin | Acme Demo |
| analyst@acme-demo.example | Analyst | Acme Demo |
| viewer@acme-demo.example | Viewer | Acme Demo |
| admin@globex-demo.example | Admin | Globex Demo |

Leave `MONGODB_URI` empty to use the bundled MongoDB container, or set it to an Atlas connection string ending in `/hopn`.

## Testing
```bash
cd server && npm ci && npm test
```

API integration tests are skipped unless `TEST_MONGODB_URI` is set to a MongoDB server; they create and drop a temporary test database.

## Documentation

- [Sample data](sample-data/suppliers_sample.csv): synthetic supplier CSV for the upload page
- [Demo script](docs/DEMO_SCRIPT.md)
