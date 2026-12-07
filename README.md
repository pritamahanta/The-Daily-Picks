# The Daily Picks

A shopping hub for style and grooming essentials.

## Local development

Use Node.js 22.12 or newer, npm, and Python 3.12. Run the backend and frontend in separate terminals.

**Database**

Run from the repository root with Docker Compose, or use an existing PostgreSQL database.

```sh
docker compose up -d --wait db
```

The Compose database uses port 5433 and a password for local development. Use your own PostgreSQL connection URL for a hosted database.

**Backend**

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
export DATABASE_URL='postgresql+psycopg://daily_picks:daily_picks_dev@127.0.0.1:5433/daily_picks'
python -m alembic upgrade head
export AUTH_SECRET="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
python -m uvicorn app.main:app --reload
```

The command generates a local login signing key. Reuse the same key across restarts if you want existing tokens to stay valid. For a deployed API, set a persistent `AUTH_SECRET` in the service environment.

**Frontend**

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite to reach the sign-in page. The API health response is available at http://127.0.0.1:8000/api/health. Check the database connection at http://127.0.0.1:8000/api/ready.

To build the frontend for static hosting, run `npm run build` in `frontend`. If the frontend and API are deployed on different origins, set `VITE_API_BASE_URL` to the API origin before building and set `FRONTEND_ORIGIN` to the frontend origin on the API service. Use HTTPS origins without trailing slashes.


## Build and run the beta container

From the repository root, build the image. It serves the React frontend and FastAPI from the same URL.

```sh
docker build -t the-daily-picks .
```

Provide a private environment file outside the repository with `DATABASE_URL` for a PostgreSQL database reachable from the container and a persistent `AUTH_SECRET` generated with the command above. For hosted receipt forwarding, also provide `RECEIPT_INBOUND_DOMAIN` and `POSTMARK_INBOUND_SECRET` after configuring Postmark.

Apply database migrations once per release, then start the web service.

```sh
docker run --rm --env-file ~/daily-picks-beta.env the-daily-picks python -m alembic upgrade head
docker run --rm --env-file ~/daily-picks-beta.env -p 127.0.0.1:8000:8000 the-daily-picks
```

Open http://127.0.0.1:8000. On a container host, use the same image as a web service, expose it over HTTPS, and set the health check path to `/api/ready`. The container listens on `PORT` when provided and defaults to port 8000.
