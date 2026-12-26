# Gatherwell

Gatherwell is a locally runnable MVP for finding and sharing online communities across WhatsApp, Telegram, Discord, Signal, Facebook, Reddit, and Snapchat. The interface includes search and directory facets, listing details, submission and reporting forms, and a token-protected moderator queue.

The “Popular lately” sort ranks reported member counts with a recency decay; “Most members” shows the size ranking directly. Sample sizes are synthetic and labeled as examples.

## Run locally

Requires Node.js 18 or newer; there are no npm dependencies.

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). The first run creates `data/store.json` with clearly labeled illustrative samples; they do not contain live invite URLs. Set `PORT` or `DATA_DIR` to change the defaults.

To enable moderation, configure `ADMIN_TOKEN` and open [http://localhost:3000/admin](http://localhost:3000/admin). Use a long random secret and keep it out of source control. The browser keeps the token in session storage only.

For local configuration, copy `.env.example` to `.env` and replace the example admin token. Existing shell environment variables take precedence.

To enable optional moderation suggestions from a local OpenAI-compatible LLM, set `FREELLM_API_KEY` in `.env`. The default endpoint is `http://localhost:3001/v1/chat/completions` and the model is `auto`; configure `FREELLM_MODEL` or `FREELLM_BASE_URL` if needed. The server accepts loopback URLs only. It sends community text, but not invite links, and stores the result as an advisory for the moderator. Leave the key unset to disable LLM suggestions.

Run the focused test suite with `npm test`.

## Optional n8n

Import [`n8n/community-submission-review.json`](n8n/community-submission-review.json) into a self-hosted n8n instance, activate it, and set `N8N_WEBHOOK_URL` to the resulting webhook URL. Local HTTP is accepted for `localhost`; remote webhook URLs must use HTTPS. When unset, submissions remain in the manual moderator queue. See [`docs/MODERATION.md`](docs/MODERATION.md) for the workflow contract and LLM adapter notes.

For optional inbound AI reply **drafts** on Telegram bots and WhatsApp Business Cloud, import the channel workflows described in [`docs/CHANNELS_AND_RAILWAY.md`](docs/CHANNELS_AND_RAILWAY.md). Sending is disabled until you configure credentials and deliberately enable the send node. Railway deployment prerequisites and channel limitations are documented there too.

## Data, safety, and deployment

- The MVP stores listings and reports in a local JSON file. Keep backups; run one application instance against its data directory.
- Invite URLs are checked against platform host and path patterns. Gatherwell never fetches invite URLs. A valid shape and moderator review do not prove a link is current, a group is safe, or its members are trustworthy.
- Submission/report throttling is in-memory and resets when the server restarts. Use a reverse proxy with HTTPS before any public deployment; add durable abuse controls and a production database before scaling.
- This stack is free to run on a local machine. A public host, domain, backups, or managed n8n can have separate costs; this repository does not provision any of them.
- Railway deployment requires a persistent mounted volume for the JSON store and a reachable HTTPS model endpoint; your development machine's `localhost:3001` is not reachable from Railway.
- The directory starts with synthetic sample entries only. No real communities are scraped or imported.
