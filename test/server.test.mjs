import test from "node:test";
import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppServer } from "../src/server.mjs";

const validSubmission = {
  name: "Local Makers Circle",
  platform: "discord",
  category: "Technology",
  language: "English",
  region: "North America",
  description: "A thoughtful place to share small projects and get useful feedback.",
  inviteUrl: "https://discord.gg/makers-circle",
  members: "320",
  tags: ["makers", "feedback"],
};

async function startApp(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), "gatherwell-test-"));
  const server = createAppServer({ dataDirectory: directory, adminToken: "test-admin-token", ...options });
  await server.store.initialize();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(directory, { recursive: true, force: true });
  });
  return { base, server };
}

async function request(base, path, options) {
  const response = await fetch(`${base}${path}`, options);
  return { response, body: await response.json() };
}

test("directory filtering returns only public matching communities", async (t) => {
  const { base } = await startApp(t);
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await home.text(), /Find your/);
  const { response, body } = await request(base, "/api/communities?platform=telegram&category=Books+%26+learning");
  assert.equal(response.status, 200);
  assert.equal(body.total, 1);
  assert.equal(body.communities[0].slug, "the-reading-room");
  assert.equal(body.communities[0].sample, true);
});

test("submissions stay private until authorized moderator approval; reports can be resolved", async (t) => {
  const { base } = await startApp(t);
  const submission = await request(base, "/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validSubmission),
  });
  assert.equal(submission.response.status, 201);
  assert.equal(submission.body.automation, "not_configured");

  const duplicate = await request(base, "/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validSubmission),
  });
  assert.equal(duplicate.response.status, 409);

  const hidden = await request(base, `/api/communities/${submission.body.slug}`);
  assert.equal(hidden.response.status, 404);

  const denied = await request(base, "/api/admin/queue");
  assert.equal(denied.response.status, 401);

  const headers = { "content-type": "application/json", "x-admin-token": "test-admin-token" };
  const queue = await request(base, "/api/admin/queue", { headers });
  assert.equal(queue.body.pending.length, 1);
  assert.equal(queue.body.pending[0].inviteUrl, validSubmission.inviteUrl);
  assert.equal(queue.body.pending[0].members, 320);

  const approved = await request(base, `/api/admin/communities/${submission.body.slug}/review`, {
    method: "POST",
    headers,
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approved.response.status, 200);

  const visible = await request(base, `/api/communities/${submission.body.slug}`);
  assert.equal(visible.response.status, 200);
  assert.equal(visible.body.community.status, "published");

  const reported = await request(base, `/api/communities/${submission.body.slug}/reports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: "Expired invite", details: "The invite has expired." }),
  });
  assert.equal(reported.response.status, 201);

  const reportQueue = await request(base, "/api/admin/queue", { headers });
  assert.equal(reportQueue.body.reports.length, 1);
  const resolved = await request(base, `/api/admin/reports/${reportQueue.body.reports[0].id}/review`, {
    method: "POST",
    headers,
    body: JSON.stringify({ action: "resolve" }),
  });
  assert.equal(resolved.response.status, 200);
});

test("submission rejects an invite from a different platform", async (t) => {
  const { base } = await startApp(t);
  const result = await request(base, "/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...validSubmission, inviteUrl: "https://attacker.example/makers-circle" }),
  });
  assert.equal(result.response.status, 400);
  assert.match(result.body.error, /does not belong to Discord/);
});

test("optional n8n webhook receives a review-only submission event", async (t) => {
  let received;
  const webhook = createHttpServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    received = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    response.writeHead(200).end("ok");
  });
  await new Promise((resolve) => webhook.listen(0, "127.0.0.1", resolve));
  t.after(async () => new Promise((resolve, reject) => webhook.close((error) => error ? reject(error) : resolve())));

  const webhookUrl = `http://127.0.0.1:${webhook.address().port}/webhook/community-submission`;
  const { base } = await startApp(t, { webhookUrl });
  const result = await request(base, "/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validSubmission),
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.body.automation, "sent");
  assert.equal(received.event, "community.submitted");
  assert.equal(received.community.inviteUrl, validSubmission.inviteUrl);
  assert.equal(received.community.review_required, undefined);
});

test("local LLM suggestion reaches only the protected moderator queue", async (t) => {
  let received;
  const llm = createHttpServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    received = {
      authorization: request.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
    };
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ summary: "Peer learning group for small maker projects.", concerns: ["Member count is self-reported."] }) } }],
    }));
  });
  await new Promise((resolve) => llm.listen(0, "127.0.0.1", resolve));
  t.after(async () => new Promise((resolve, reject) => llm.close((error) => error ? reject(error) : resolve())));

  const { base } = await startApp(t, {
    moderationOptions: {
      apiKey: "test-provider-key",
      baseUrl: `http://127.0.0.1:${llm.address().port}/v1/chat/completions`,
      model: "auto",
    },
  });
  const submitted = await request(base, "/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validSubmission),
  });
  assert.equal(submitted.response.status, 201);
  assert.equal(received.authorization, "Bearer test-provider-key");
  assert.equal(received.body.model, "auto");
  assert.equal(received.body.messages[1].content.includes(validSubmission.inviteUrl), false);

  const headers = { "x-admin-token": "test-admin-token" };
  const queue = await request(base, "/api/admin/queue", { headers });
  assert.deepEqual(queue.body.pending[0].moderationSuggestion, {
    summary: "Peer learning group for small maker projects.",
    concerns: ["Member count is self-reported."],
  });
  const publicListing = await request(base, `/api/communities/${submitted.body.slug}`);
  assert.equal(publicListing.response.status, 404);

  const approved = await request(base, `/api/admin/communities/${submitted.body.slug}/review`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approved.response.status, 200);
  const visible = await request(base, `/api/communities/${submitted.body.slug}`);
  assert.equal(visible.body.community.moderationSuggestion, undefined);
});

test("local LLM suggestion failure never blocks the manual review queue", async (t) => {
  const { base } = await startApp(t, {
    moderationOptions: {
      apiKey: "test-provider-key",
      baseUrl: "https://example.com",
      model: "auto",
    },
  });
  const submitted = await request(base, "/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validSubmission),
  });
  assert.equal(submitted.response.status, 201);
  const queue = await request(base, "/api/admin/queue", {
    headers: { "x-admin-token": "test-admin-token" },
  });
  assert.equal(queue.body.pending.length, 1);
  assert.equal(queue.body.pending[0].moderationSuggestion, undefined);
});

test("popular directory ranking uses community size and more recent listings", async (t) => {
  const { base } = await startApp(t);
  const { body } = await request(base, "/api/communities?sort=trending");
  assert.equal(body.communities[0].slug, "weekend-makers");
});

test("simultaneous writes are retained in persistent storage", async (t) => {
  const { server } = await startApp(t);
  await Promise.all(Array.from({ length: 6 }, (_, index) => server.store.submit({
    ...validSubmission,
    name: `Maker Circle ${index}`,
    inviteUrl: `https://discord.gg/makers-${index}`,
  })));
  const state = await server.store.read();
  assert.equal(state.communities.filter((community) => community.status === "pending").length, 6);
});
