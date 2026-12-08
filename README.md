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

Open the URL printed by Vite to reach the sign-in page. Use http://127.0.0.1:8000/api/health to check that the API responds and http://127.0.0.1:8000/api/ready to check the database connection and migration version.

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

## Deploy the beta on Render

The `render.yaml` Blueprint creates one Docker web service on Render's Free plan in Singapore. Use a separate hosted PostgreSQL database.

1. Create a database for this beta. Copy `deploy/beta.env.example` to a private file outside the repo and set `DATABASE_URL` to the direct, TLS-enabled connection string. Build the image and run the migration command from the container section above against that database.
2. Commit and push `render.yaml` and the application changes. In the [Render Dashboard](https://dashboard.render.com/), create a **Blueprint**, connect this repository, and supply the hosted `DATABASE_URL` when prompted. Render generates `AUTH_SECRET`.
3. After deployment, open the service's HTTPS URL. Check `/api/ready` for `{"status":"ok"}`, then create a test account and sign in. A migration mismatch keeps the new release unready until the database is at the expected revision.
4. For hosted Gmail, add the hosted HTTPS URL ending in `/api/gmail/callback` to the Google OAuth client's authorized redirect URIs. Set the four `GMAIL_*` variables in the Render service environment using the same exact callback URL, then redeploy. For beta tests, use an account listed under **Test users** in Google Auth Platform. Test authorization, receipt import, review, and sign-out from the hosted app.

For later releases, run migrations from the version being deployed before selecting **Manual Deploy → Deploy latest commit** on the Render service. Automatic code deploys are disabled so you can control this order. See the [Render Blueprint reference](https://render.com/docs/blueprint-spec) and [manual deployment docs](https://render.com/docs/deploys#manual-deploys).

Render's Free web service sleeps after inactivity, so the first request can be slow. Configure live receipt forwarding separately by adding `RECEIPT_INBOUND_DOMAIN` and `POSTMARK_INBOUND_SECRET` in the service environment when the Postmark inbound domain and webhook are ready. See [Render Free service limits](https://render.com/docs/free).

Run Gmail sync separately from the web service. For a beta, the worker can run from a trusted machine with the hosted database URL and the same Gmail configuration, including the same token key. Run `python -m app.gmail.sync_receipts --interval-minutes 15` from `backend/`. If you want Render to run the job, create a separately billed Docker cron job with the same configuration and override its Docker Command to `python -m app.gmail.sync_receipts` for one pass per scheduled run. See [Render cron jobs](https://render.com/docs/cronjobs).

## Search your stores

Sign in and open **My Stores** to save a connected catalog or a store website. Explore searches only the connected catalogs saved to your account. Stores without a connected catalog remain available as saved links. Use the store filter and lowest-price sort to compare results, then open the retailer listing to shop.

Explore uses the existing `GEMINI_API_KEY` to search saved catalogs, refine the keywords once when useful, and rank real listings. The search sends the query, shopping preferences, and recent saved and purchased product names to Gemini. Store selection and explicit price caps are enforced by the backend. Explore can still return store results when Gemini is unavailable.

## Saved products

Open a result in Explore and choose **Save**. Find all saved products under **Explore → Saved items**. Products from existing collections appear once, using their newest saved price and listing details. Select up to three products to compare, or open a listing at the retailer for the current price and availability.

Apply migration `0019` with `python -m alembic upgrade head` against the app's PostgreSQL database before deploying this release.

## Shopping preferences

Open **Preferences** to set a usual per-item budget and favorite fits, colors, and styles. Explore boosts matches using those choices. A usual budget affects ranking, while a maximum in the search filters qualifying prices. Preferences are optional.

Apply migration `0020` with `python -m alembic upgrade head` against the app's database before deploying this release.

## Orders and history

**Orders** shows purchases with a shipment in progress or a pending refund. Open **Receipt inbox** from Orders to connect Gmail or review order emails.

**History** shows recorded monthly spending after confirmed refunds and lists delivered or fully refunded orders with no active updates. Use **All purchases** to find any recorded purchase, including ones with no shipment yet. Monthly spending is grouped by purchase month and covers all recorded purchases.

## Order assistant

Create an API key in a GroqCloud Free organization and set `GROQ_API_KEY` in the backend environment. Restart the backend after exporting the variable. Ask uses Groq and `openai/gpt-oss-20b` by default. The Free plan has rate limits. See [Groq API keys](https://console.groq.com/keys) and [Groq rate limits](https://console.groq.com/docs/rate-limits).

To use Gemini for local testing, create a key in a Free tier project and add the following to the backend environment before restarting the server. The default Gemini model is `gemini-3.5-flash-lite`. See [Google AI Studio API keys](https://aistudio.google.com/apikey) and [Gemini pricing and free tier](https://ai.google.dev/gemini-api/docs/pricing).

```dotenv
ASSISTANT_PROVIDER=gemini
GEMINI_API_KEY='your-key-here'
```

Test the Gemini Free tier with fictional orders in a demo account. The free service may use prompts and outputs to improve Google's products. See the [Gemini API terms](https://ai.google.dev/gemini-api/terms).

To use the original OpenAI integration, explicitly set `ASSISTANT_PROVIDER=openai` and provide `OPENAI_API_KEY`. The model defaults to `gpt-5.4-mini` for that provider. The app sends each question to the selected provider only.

Sign in to the app, open **Ask**, and enter a question about a saved order. For API testing in `/docs`, sign in through `POST /api/auth/login`, then use **Authorize** to provide the returned access token. Try `POST /api/assistant/ask` with an order number you have saved.

```json
{"question":"What is the latest shipment status for order ORDER-1234?"}
```

On the **Ask** page, you can answer a clarification or ask a follow-up. The model receives your current question, up to four recent exchanges, and the purchase and shipment summaries it requests. **New conversation** clears the thread. The app keeps the thread in memory while the Ask page is open. The tools read saved records for the signed-in account. They do not contact the carrier or send email.

To check whether a package is overdue, open **View shipments** on the order and check its **Expected delivery date**. If you need to add the first shipment, find the purchase under **History → All purchases**. In Ask, a shipment is overdue once the saved expected date has passed in India Standard Time and the shipment still has a pending or shipped status.

Ask can also prepare a support email for an overdue shipment. Try **"If order ORDER-1234 is overdue, draft a delivery update email."** The order needs a saved order number and an overdue shipment. Review and edit the draft in **Ask**, then copy it to your email client.

## Gmail sending setup

In Google Cloud, enable the Gmail API and create a **Web application** OAuth client. Add the Google account you will test with to the consent screen's test users. Add `http://127.0.0.1:8000/api/gmail/callback` as an authorized redirect URI for local development.

Set these backend environment variables and restart the backend after running the migrations:

```dotenv
GMAIL_CLIENT_ID='your-OAuth-client-ID'
GMAIL_CLIENT_SECRET='your-OAuth-client-secret'
GMAIL_REDIRECT_URI='http://127.0.0.1:8000/api/gmail/callback'
GMAIL_TOKEN_KEY='your-generated-Fernet-key'
```

Generate the token encryption key with `python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'`. Keep the same key for existing Gmail connections. Use the exact deployed HTTPS callback URL for a hosted backend. The Gmail consent screen requests permission to send messages and identify the connected account. Start with test users before making the integration public. See [Google OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server).

In an email draft on **Ask**, open **Send via Gmail**, choose **Connect Gmail**, and approve the Google permission in the new tab. Once the tab says Gmail is connected, return to the draft and click **Check connection**. Confirm the **From** account, enter the support address in **To**, review the subject and body, then click **Send email**.

To grant Gmail receipt access, open **Receipt inbox → Gmail receipt access** and click **Allow receipt access**. Use the same Google account if you connected Gmail for sending, then return to the app and click **Check connection**. This step grants read-only access. Gmail read-only access is a restricted scope for public release. See [Gmail API scope requirements](https://developers.google.com/workspace/gmail/api/auth/scopes).


After granting access, click **Import recent receipts**. The app checks up to 20 messages matching common order-confirmation subjects from the last 30 days. It looks for receipt fields in the plain-text body, or in text extracted from the HTML body when plain text is unavailable. It puts a draft in the review queue when it finds an order number or total. Check unfamiliar formats and missing fields in Gmail before approving. The app stores the draft fields and a deduplication key, while the original email stays in Gmail.

In **Ask**, use **Look up a Gmail-imported order** with the saved order number. If needed, enter the store name to disambiguate. This reads saved shipment updates inside the app, and can prepare an optional support email for an overdue shipment. The original receipt and lookup response stay out of AI provider requests and chat history.

## Run Gmail receipt sync

Sync is off for existing and new connections until the user opts in. After granting receipt access, open **Receipt inbox → Gmail receipt access** and toggle **Automatic receipt sync**. Toggle it off or disconnect Gmail to opt out.

From `backend/`, with the same environment settings as the API, run the sync worker in a separate terminal or service:

```sh
python -m app.gmail.sync_receipts --interval-minutes 15
```

It checks opted-in accounts immediately and waits 15 minutes after each completed pass. Keep one worker process running alongside the web service. Imported drafts appear under **To review**. In a local terminal, stop it with **Ctrl+C**. To run a single pass, omit `--interval-minutes`.

In **Gmail receipt access**, click **Check connection** to see the latest background sync result and time. Click **Refresh inbox** to load drafts added by the worker.

## Automatic Gmail order updates

Apply migration `0021` from `backend/` with `python -m alembic upgrade head`. Restart both the web service and the Gmail sync worker with the updated code. In **Orders → Receipt inbox → Gmail receipt access**, turn on **Automatic receipt sync**, then **Automatic order updates**. Order updates start off for every account and use the existing Gmail read access.

The worker checks recent notices for supported retailers and requires Gmail's sender authentication, one matching order, and a distinct tracking or refund reference. It records shipments and advances known packages to delivered. It records refunds as pending until you confirm receipt of the money. Repeat notices do not create more shipments or refunds with the same reference. Use the preview controls to review cancellations and matched notices that could not be applied.

## Preview Gmail shipment updates

After granting receipt access, open **Receipt inbox → Gmail receipt access** and click **Check shipment emails**. The app checks up to 20 recent shipment notices from the last 30 days and returns suggestions only when the sender display name and order number match exactly one saved purchase. Verify the original email, then use **View shipments** on the match to add or edit a shipment. Previewing makes no changes to purchases or shipments.

For cancellations and refunds, click **Check refund and cancellation emails** in the same section. The same matching rules apply. Open **View refunds** on a matched purchase to record or update a refund. Check that the money arrived before confirming a refund in the app.
