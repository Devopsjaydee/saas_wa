import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, LANGUAGES, PLATFORMS, REGIONS, validateInviteUrl } from "./validation.mjs";
import { DataStore } from "./store.mjs";
import { suggestModeration } from "./moderation.mjs";

const publicDirectory = resolve("public");
const contentTypes = { ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
const maxBodyBytes = 12 * 1024;

function json(response, status, body) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(body));
}

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      const error = new Error("Request is too large.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function validateSubmission(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "Provide a community to submit." };
  }

  const name = cleanText(input.name, 80);
  const platform = cleanText(input.platform, 30);
  const category = cleanText(input.category, 50);
  const language = cleanText(input.language, 30);
  const region = cleanText(input.region, 40);
  const description = cleanText(input.description, 500);
  const invite = validateInviteUrl(input.inviteUrl, platform);
  const membersInput = cleanText(input.members, 16);
  const members = membersInput ? Number(membersInput) : null;

  if (name.length < 3) return { error: "Community name must be at least 3 characters." };
  if (!PLATFORMS[platform]) return { error: "Choose one of the supported platforms." };
  if (!CATEGORIES.includes(category)) return { error: "Choose a listed category." };
  if (!LANGUAGES.includes(language)) return { error: "Choose a listed language." };
  if (!REGIONS.includes(region)) return { error: "Choose a listed region." };
  if (description.length < 20) return { error: "Description must be at least 20 characters." };
  if (!invite.valid) return { error: invite.error };
  if (members !== null && (!Number.isSafeInteger(members) || members < 0 || members > 100_000_000)) {
    return { error: "Member count must be a whole number between 0 and 100 million." };
  }

  const tags = Array.isArray(input.tags)
    ? [...new Set(input.tags.map((tag) => cleanText(tag, 24).toLowerCase()).filter(Boolean))].slice(0, 6)
    : [];

  return {
    value: { name, platform, category, language, region, description, tags, inviteUrl: invite.normalized, members },
  };
}

function matchesFilters(community, params) {
  const query = (params.get("q") || "").trim().toLowerCase();
  const searchable = [community.name, community.description, community.category, community.language, community.region, ...community.tags]
    .join(" ")
    .toLowerCase();
  return (!query || searchable.includes(query))
    && (!params.get("platform") || community.platform === params.get("platform"))
    && (!params.get("category") || community.category === params.get("category"))
    && (!params.get("language") || community.language === params.get("language"))
    && (!params.get("region") || community.region === params.get("region"))
    && (!params.get("tag") || community.tags.includes(params.get("tag").toLowerCase()));
}

function sortCommunities(communities, sort) {
  const result = [...communities];
  if (sort === "members") return result.sort((a, b) => (b.members || 0) - (a.members || 0));
  if (sort === "newest") return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ageInDays = (community) => Math.max(0, (Date.now() - Date.parse(community.createdAt)) / 86_400_000);
  const trendScore = (community) => (community.members || 0) / (1 + ageInDays(community) / 14);
  return result.sort((a, b) => trendScore(b) - trendScore(a) || b.createdAt.localeCompare(a.createdAt));
}

function isSafeWebhook(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  } catch {
    return false;
  }
}

async function sendToN8n(webhookUrl, submission) {
  if (!webhookUrl) return "not_configured";
  if (!isSafeWebhook(webhookUrl)) {
    console.error("N8N_WEBHOOK_URL must use HTTPS, except for localhost.");
    return "configuration_error";
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "community.submitted",
        community: {
          name: submission.name,
          platform: submission.platform,
          category: submission.category,
          description: submission.description,
          inviteUrl: submission.inviteUrl,
          slug: submission.slug,
          moderationSuggestion: submission.moderationSuggestion || null,
        },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) {
      console.error(`n8n webhook returned HTTP ${response.status}.`);
      return "delivery_failed";
    }
    return "sent";
  } catch (error) {
    console.error(`n8n webhook delivery failed: ${error.message}`);
    return "delivery_failed";
  }
}

function adminAuthorized(request, adminToken) {
  const supplied = request.headers["x-admin-token"];
  return typeof supplied === "string" && safeEqual(supplied, adminToken);
}

function publicCommunity(community) {
  const { reviewedBy, moderationSuggestion, ...visible } = community;
  return visible;
}

function moderatorCommunity(community) {
  const { reviewedBy, ...visible } = community;
  return visible;
}

async function loadLocalEnvironment() {
  let contents;
  try {
    contents = await readFile(resolve(".env"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || Object.hasOwn(process.env, match[1])) continue;
    const value = match[2];
    const quote = value[0];
    process.env[match[1]] = (quote === '"' || quote === "'") && value.endsWith(quote)
      ? value.slice(1, -1)
      : value.replace(/\s+#.*$/, "");
  }
}

export function createAppServer({
  dataDirectory = process.env.DATA_DIR || resolve("data"),
  adminToken = process.env.ADMIN_TOKEN || "",
  webhookUrl = process.env.N8N_WEBHOOK_URL || "",
  moderationOptions,
} = {}) {
  const store = new DataStore(dataDirectory);
  const requestCounts = new Map();
  let requestCountMinute = Math.floor(Date.now() / 60_000);
  const server = createServer(async (request, response) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "strict-origin-when-cross-origin");
    response.setHeader("x-frame-options", "DENY");
    response.setHeader("content-security-policy", "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    try {
      const url = new URL(request.url, "http://localhost");
      const path = url.pathname;
      if (request.method === "POST" && (path === "/api/submissions" || path.endsWith("/reports"))) {
        const minute = Math.floor(Date.now() / 60_000);
        if (minute !== requestCountMinute) {
          requestCounts.clear();
          requestCountMinute = minute;
        }
        const key = request.socket.remoteAddress;
        const count = (requestCounts.get(key) || 0) + 1;
        requestCounts.set(key, count);
        if (count > 8) return json(response, 429, { error: "Too many requests. Wait a minute, then try again." });
      }

      if (request.method === "GET" && path === "/api/health") {
        return json(response, 200, { status: "ok" });
      }

      if (request.method === "GET" && path === "/api/meta") {
        return json(response, 200, {
          platforms: Object.entries(PLATFORMS).map(([id, platform]) => ({ id, label: platform.label })),
          categories: CATEGORIES,
          languages: LANGUAGES,
          regions: REGIONS,
        });
      }

      if (request.method === "GET" && path === "/api/communities") {
        const state = await store.read();
        const all = state.communities.filter((community) => community.status === "published");
        const matches = sortCommunities(all.filter((community) => matchesFilters(community, url.searchParams)), url.searchParams.get("sort"));
        const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
        const pageSize = 24;
        return json(response, 200, {
          total: matches.length,
          page,
          pageSize,
          communities: matches.slice((page - 1) * pageSize, page * pageSize).map(publicCommunity),
        });
      }

      const communityMatch = path.match(/^\/api\/communities\/([a-z0-9-]+)$/);
      if (request.method === "GET" && communityMatch) {
        const state = await store.read();
        const community = state.communities.find((item) => item.slug === communityMatch[1] && item.status === "published");
        return community
          ? json(response, 200, { community: publicCommunity(community) })
          : json(response, 404, { error: "That community could not be found." });
      }

      if (request.method === "POST" && path === "/api/submissions") {
        const input = await readJson(request);
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return json(response, 400, { error: "Provide a community to submit." });
        }
        const validation = validateSubmission(input);
        if (validation.error) return json(response, 400, { error: validation.error });
        const entry = await store.submit(validation.value);
        if (!entry) return json(response, 409, { error: "That invite link is already listed or awaiting review." });
        const moderationSuggestion = await suggestModeration(entry, moderationOptions);
        const reviewedEntry = moderationSuggestion
          ? await store.setModerationSuggestion(entry.slug, moderationSuggestion)
          : entry;
        const automation = await sendToN8n(webhookUrl, reviewedEntry || entry);
        return json(response, 201, {
          message: "Your community is in the review queue. It will not appear publicly until a moderator approves it.",
          slug: entry.slug,
          automation,
        });
      }

      const reportMatch = path.match(/^\/api\/communities\/([a-z0-9-]+)\/reports$/);
      if (request.method === "POST" && reportMatch) {
        const state = await store.read();
        const community = state.communities.find((item) => item.slug === reportMatch[1] && item.status === "published");
        if (!community) return json(response, 404, { error: "That community could not be found." });
        const input = await readJson(request);
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return json(response, 400, { error: "Choose a report reason." });
        }
        const reasons = ["Expired invite", "Spam or misleading", "Unsafe or abusive", "Other"];
        if (!reasons.includes(input.reason)) return json(response, 400, { error: "Choose a report reason." });
        const report = await store.addReport({
          communitySlug: community.slug,
          reason: input.reason,
          details: cleanText(input.details, 400),
          status: "open",
        });
        return json(response, 201, { message: "Thanks. A moderator will review your report.", id: report.id });
      }

      if (path.startsWith("/api/admin/")) {
        if (!adminToken) return json(response, 503, { error: "Admin access is disabled. Set ADMIN_TOKEN in the environment." });
        if (!adminAuthorized(request, adminToken)) return json(response, 401, { error: "A valid admin token is required." });

        if (request.method === "GET" && path === "/api/admin/queue") {
          const state = await store.read();
          return json(response, 200, {
            pending: state.communities.filter((community) => community.status === "pending").map(moderatorCommunity),
            reports: state.reports.filter((report) => report.status === "open"),
          });
        }

        const reviewMatch = path.match(/^\/api\/admin\/communities\/([a-z0-9-]+)\/review$/);
        if (request.method === "POST" && reviewMatch) {
          const input = await readJson(request);
          if (!input || typeof input !== "object" || !["approve", "reject"].includes(input.action)) return json(response, 400, { error: "Choose approve or reject." });
          const community = await store.review(reviewMatch[1], input.action);
          if (!community) return json(response, 404, { error: "That submission is no longer awaiting review." });
          return json(response, 200, { community: publicCommunity(community) });
        }

        const reportMatch = path.match(/^\/api\/admin\/reports\/([a-f0-9-]+)\/review$/);
        if (request.method === "POST" && reportMatch) {
          const input = await readJson(request);
          if (!input || typeof input !== "object" || !["resolve", "dismiss"].includes(input.action)) {
            return json(response, 400, { error: "Choose resolve or dismiss." });
          }
          const report = await store.reviewReport(reportMatch[1], input.action);
          if (!report) return json(response, 404, { error: "That report is no longer open." });
          return json(response, 200, { report });
        }

        return json(response, 404, { error: "Admin endpoint not found." });
      }

      if (request.method === "GET") {
        const asset = path === "/" || path === "/admin" || path.startsWith("/community/")
          ? "index.html"
          : path.slice(1);
        if (!["index.html", "app.js", "styles.css"].includes(asset)) {
          return json(response, 404, { error: "Not found." });
        }
        const contents = await readFile(resolve(publicDirectory, asset));
        response.writeHead(200, {
          "content-type": contentTypes[extname(asset)],
          "cache-control": asset === "index.html" ? "no-cache" : "public, max-age=300",
        });
        return response.end(contents);
      }

      return json(response, 404, { error: "Not found." });
    } catch (error) {
      if (error.status) return json(response, error.status, { error: error.message });
      console.error(`Request failed: ${error.message}`);
      return json(response, 500, { error: "Something went wrong. Please try again." });
    }
  });

  server.store = store;
  return server;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  await loadLocalEnvironment();
  const server = createAppServer();
  await server.store.initialize();
  const port = Number(process.env.PORT || 3000);
  server.listen(port, () => console.log(`Gatherwell is ready at http://localhost:${port}`));
}
