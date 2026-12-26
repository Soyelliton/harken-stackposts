# Stackposts integration API

These endpoints are optional and intended for trusted server-to-server calls from Stackposts.
They do not alter Harken's existing dashboard or API routes.

## Configure credentials

Set `HARKEN_INTEGRATION_TOKENS` to a JSON object mapping tenant/workspace IDs to unique secret tokens.
For example (use generated secrets in production):

```dotenv
HARKEN_INTEGRATION_TOKENS={"tenant-257":"replace-with-a-long-random-token"}
HARKEN_TENANT_DB_DIR=/var/lib/harken/tenants
```

The tenant ID is resolved from the Bearer token mapping; clients must not submit a tenant ID as an authority.
Harken hashes tenant IDs to form SQLite filenames, and each tenant gets an independent database. Protect the
configuration and tenant database directory with filesystem permissions and expose these endpoints only over HTTPS.

## Search / scan mentions

`POST /api/integration/mentions/search`

`POST /api/integration/track`

Both accept `Authorization: Bearer <tenant-token>` and JSON such as:

```json
{
  "keyword": "Acme",
  "sources": ["reddit", "bluesky"],
  "window_hours": 24,
  "limit": 100,
  "mode": "incremental",
  "pages": 3
}
```

`mentions/search` returns scan metadata and a `mentions` array. The `track` endpoint returns scan metadata only.
Sources must be registered in Harken. `window_hours` is bounded to 1–720, `limit` to 1–200, and `pages` to 1–20.
A scan is performed for each request; Stackposts should call this endpoint from its server-side service, not a browser.
