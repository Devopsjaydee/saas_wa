# Moderation and n8n

## Human review is the publishing gate

New submissions are stored with `pending` status and do not appear in directory search, details, or public invite listings until an administrator approves them. Reports are held in the protected queue until resolved or dismissed.

Start the app with a long random `ADMIN_TOKEN`, then visit `/admin`. The token is sent as an `x-admin-token` header and kept in browser session storage until sign-out or the tab session ends. Keep it private. The admin endpoints return `401` without a matching token; without `ADMIN_TOKEN`, admin routes are disabled.

Community invite fields are checked for HTTPS, known platform hosts, and expected invite path shapes. Gatherwell does not request or follow visitor-submitted invite URLs, and n8n must not be configured to fetch them. A human review and a valid-looking URL do not establish that a link works or a community is safe.

## Import and connect the workflow

1. Import `n8n/community-submission-review.json` into your n8n instance.
2. Review the Code node, then activate the workflow.
3. Set `N8N_WEBHOOK_URL` in the Gatherwell server environment to the workflow's production webhook URL. Use HTTPS for any non-local host.
4. Restart the app and submit a test community. The form reports whether the optional handoff was delivered; delivery failure does not remove the submission from the human review queue.

The webhook accepts `community.submitted` and returns a `community.review_requested` response containing a platform URL-shape result and an explicit `review_required: true`. It does not publish listings or fetch invite links.

## Optional local LLM suggestions

Set `FREELLM_API_KEY` in the app's ignored `.env` file. The default adapter calls `http://localhost:3001/v1/chat/completions` with model `auto`; optionally configure `FREELLM_BASE_URL` (loopback only) or `FREELLM_MODEL`. Use a quoted `.env` value if the key contains `#` or whitespace. Never put the key in tracked files, browser code, or the n8n workflow.

The adapter sends only the listing name, platform, category, language, region, description, and tags—not the invite URL. Its short summary and concerns appear in the protected moderator queue as an AI suggestion. If the key is unset, the endpoint is unavailable, or the response is unusable, the listing remains pending for manual review.

Model output is untrusted advisory text. It does not prove an invite is valid, active, or safe, and cannot approve or reject a listing. Keep the human review as the publishing gate.

## Operating limits

The starter app uses one local JSON store and process-local request throttling. Back up `data/store.json`, use one server process, put public traffic behind an HTTPS reverse proxy, and introduce durable storage and shared abuse controls before production traffic.
