# Channel replies and Railway

## n8n channel workflows

Import either or both draft workflows:

- `n8n/telegram-ai-draft-reply.json`
- `n8n/whatsapp-ai-draft-reply.json`

Then add the corresponding account credentials to the trigger and send nodes in n8n:

- **Telegram:** create a bot with BotFather; add its bot token as an n8n Telegram credential and select it on both Telegram nodes. This is a bot integration, not the ability to attach a personal Telegram account.
- **WhatsApp:** connect a Meta developer app and WhatsApp Business account. The WhatsApp Trigger needs its OAuth credential; the send node needs a WhatsApp Business Cloud API token and Business Account ID. Subscribe the Meta app to the WABA. Personal WhatsApp accounts are not supported by this connector.
- **FreeLLM:** create an n8n HTTP Header Auth credential with header `Authorization` and value `Bearer <your API key>`, then select it on “Draft with Auto”. Never put the key into workflow JSON. The default URL is `http://localhost:3001/v1/chat/completions`; `localhost` means the machine/container running n8n. If n8n is hosted elsewhere, configure a reachable HTTPS API endpoint instead.

Both workflows start **inactive**, only process inbound text messages, ignore bot messages, and have their send node disabled. Activate the workflow to generate reply drafts; inspect each execution in n8n. After verifying the account, model output, consent, and applicable messaging policies, attach the send-node credential and deliberately enable the send node. WhatsApp sends must follow Meta's customer-service window and approved-template rules. Bots must only respond to people who have messaged/opted in; do not use these flows for unsolicited outreach.

This MVP does not connect visitors' private social accounts to Gatherwell. Credentials are stored in the operator's n8n credential store, not the SaaS. Adding organization/customer-owned credentials to a multi-tenant product would require an authenticated account model, OAuth consent, per-tenant secret storage, revocation, and isolation first.

### Platform support boundaries

The included workflows cover **Telegram bots** and **WhatsApp Business Cloud**. They do not attach personal accounts. Other directory platforms are not interchangeable APIs:

| Platform | Practical integration boundary |
| --- | --- |
| Discord | Bot accounts and server permissions are required; configure a Discord-specific bot/event integration rather than a personal account. |
| Facebook | Meta Page/Messenger integrations require a Meta app and permissions; Facebook groups and personal inboxes are not a general bot API. |
| Reddit | Requires OAuth and platform policy compliance; no general account-wide auto-reply is configured here. |
| Signal | No official general-purpose bot account API is configured. |
| Snapchat | No general-purpose public chat bot API is configured. |

Do not enter personal-account passwords into n8n or use unofficial scraping/session-cookie bridges. Add additional channels only through their approved bot/business APIs and credentials.

## Railway deployment

Railway CLI is logged in but this repository is **not linked to a Railway project**. A deployment has not been created. The app is a Node service (`npm start`) and reads the Railway-provided `PORT`.

To deploy from the pushed GitHub branch:

1. In Railway, create a project/service from `Devopsjaydee/saas_wa` and select branch `devopsjaydee-full-saas-directory`, or link a Railway project with `railway link`.
2. Add a persistent volume mounted at `/app/data` and set `DATA_DIR=/app/data`. Without the volume, submissions/reports stored in JSON are ephemeral and can be lost on redeploy.
3. Set a strong `ADMIN_TOKEN` in Railway's variable manager. Do not reuse the local admin token or commit credentials.
4. Set `FREELL_API_KEY` only if the model endpoint is reachable from the Railway service. The local `http://localhost:3001` endpoint is **not** your development machine once the app runs in Railway; it must be replaced with an HTTPS endpoint reachable from that service. Do not deploy with an unreachable endpoint and assume AI suggestions work.
5. Set `N8N_WEBHOOK_URL` to a public HTTPS n8n webhook if the app should hand submissions to n8n. A local-only n8n instance is not reachable from Railway without an explicitly secured public tunnel.
6. Configure `/api/health` as the service health check. After deploy, visit `/` and `/admin`, verify directory reads and moderation persistence across a restart.

Railway may charge for compute, volumes, egress, and add-ons according to the chosen account/plan. Review the current Railway estimate before creating paid resources.
