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

With `SEED_DEMO=true`, demo users are created for two organisations: `admin@`, `analyst@` and `viewer@acme-demo.example`, plus a Globex Demo organisation. All use `SEED_PASSWORD`.


## Testing

```bash
cd server && npm ci && npm test
```

## Documentation

- [Sample data](sample-data/suppliers_sample.csv): synthetic supplier CSV for the upload page
- [Demo script](docs/DEMO_SCRIPT.md)
