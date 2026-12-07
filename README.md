# The Daily Picks

A shopping hub for style and grooming essentials.

## Local development

Use Node.js 22.12 or newer, npm, and Python 3.12. Run the backend and frontend in separate terminals.

**Backend**

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

**Frontend**

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. The page should show **API connected**. The API health response is also available at http://127.0.0.1:8000/api/health.

To build the frontend for static hosting, run `npm run build` in `frontend`. If the frontend and API are deployed on different origins, set `VITE_API_BASE_URL` to the API origin before building and set `FRONTEND_ORIGIN` to the frontend origin on the API service. Use HTTPS origins without trailing slashes.
