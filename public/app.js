const platformSymbols = {
  whatsapp: "w",
  telegram: "↗",
  discord: "d",
  signal: "s",
  facebook: "f",
  reddit: "r",
  snapchat: "👻",
};

const state = {
  meta: null,
  platform: "",
  communitySlug: "",
  reportSlug: "",
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

function platformName(id) {
  return state.meta?.platforms.find((platform) => platform.id === id)?.label || id;
}

function memberCount(value) {
  return Number.isFinite(value) ? `${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value)} members` : "Member count not listed";
}

function cardTemplate(community, index) {
  const tags = (community.tags || []).slice(0, 3).map((tag) => `<span class="card-tag">${escapeHtml(tag)}</span>`).join("");
  return `<article class="community-card">
    <div class="card-topline">
      <span class="community-mark mark-${index % 5}" aria-hidden="true">${escapeHtml(community.name.trim().charAt(0).toUpperCase())}</span>
      <span class="platform-label">${escapeHtml(platformName(community.platform))}${community.sample ? ' <span class="sample-label">Example</span>' : ""}</span>
    </div>
    <h3>${escapeHtml(community.name)}</h3>
    <p class="card-description">${escapeHtml(community.description)}</p>
    <div class="card-tags">${tags}</div>
    <div class="card-bottom">
      <span>${escapeHtml(community.category)} · ${escapeHtml(community.region)}</span>
      <a class="detail-link" href="/?community=${encodeURIComponent(community.slug)}">Get to know it ↗</a>
    </div>
  </article>`;
}

function setMessage(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle("is-error", isError);
}

function queryFilters() {
  const form = $("#search-form");
  const data = new FormData(form);
  const params = new URLSearchParams();
  for (const name of ["q", "category", "language", "region"]) {
    const value = String(data.get(name) || "").trim();
    if (value) params.set(name, value);
  }
  if (state.platform) params.set("platform", state.platform);
  params.set("sort", $("#sort-filter").value);
  return params;
}

async function loadCommunities() {
  const params = queryFilters();
  const grid = $("#community-grid");
  grid.innerHTML = `<div class="queue-empty">Gathering good places…</div>`;
  try {
    const response = await fetch(`/api/communities?${params}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load the directory.");
    const communities = payload.communities || [];
    grid.innerHTML = communities.map(cardTemplate).join("");
    $("#result-count").textContent = `${payload.total} ${payload.total === 1 ? "community" : "communities"} to explore`;
    $("#empty-state").hidden = communities.length > 0;
    $("#sample-notice").hidden = !communities.some((community) => community.sample);
  } catch (error) {
    grid.innerHTML = `<div class="queue-empty">${escapeHtml(error.message)} Refresh the page to try again.</div>`;
    $("#result-count").textContent = "Directory unavailable";
    $("#empty-state").hidden = true;
  }
}

function renderPlatformChips() {
  const host = $("#platform-chips");
  host.innerHTML = `<button class="platform-chip" type="button" data-platform="" aria-pressed="${!state.platform}"><span class="platform-symbol">✳</span>All platforms</button>`
    + state.meta.platforms.map(({ id, label }) =>
      `<button class="platform-chip" type="button" data-platform="${escapeHtml(id)}" aria-pressed="${state.platform === id}"><span class="platform-symbol">${escapeHtml(platformSymbols[id] || "•")}</span>${escapeHtml(label)}</button>`,
    ).join("");
}

function updateClearFilterVisibility() {
  const hasFilters = Boolean(state.platform)
    || ["q", "category", "language", "region"].some((name) => String(new FormData($("#search-form")).get(name) || "").trim());
  $$(".clear-filters").forEach((button) => { button.hidden = !hasFilters; });
}

function appendOptions(select, entries, placeholder) {
  select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + entries.map((entry) => {
    const value = typeof entry === "string" ? entry : entry.id;
    const label = typeof entry === "string" ? entry : entry.label;
    return `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  }).join("");
}

function applyMeta() {
  renderPlatformChips();
  updateClearFilterVisibility();
  appendOptions($("#category-filter"), state.meta.categories, "All interests");
  appendOptions($("#language-filter"), state.meta.languages, "Any language");
  appendOptions($("#region-filter"), state.meta.regions, "Anywhere");
  appendOptions($('[name="platform"]', $("#submission-form")), state.meta.platforms, "Choose a platform");
  appendOptions($('[name="category"]', $("#submission-form")), state.meta.categories, "Choose an interest");
  appendOptions($('[name="language"]', $("#submission-form")), state.meta.languages, "Choose a language");
  appendOptions($('[name="region"]', $("#submission-form")), state.meta.regions, "Choose a region");
}

function clearFilters() {
  $("#search-form").reset();
  $("#sort-filter").value = "trending";
  state.platform = "";
  renderPlatformChips();
  updateClearFilterVisibility();
  loadCommunities();
}

async function loadDetail(slug) {
  $("#home").hidden = true;
  $("#detail-page").hidden = false;
  const page = $("#detail-page");
  page.innerHTML = `<a class="back-link" href="/">← Back to communities</a><div class="empty-state"><span class="empty-mark">✳</span><h3>Finding this community…</h3></div>`;
  try {
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "That community could not be found.");
    const community = payload.community;
    const inviteAction = community.inviteUrl
      ? `<a class="button button-green" href="${escapeHtml(community.inviteUrl)}" target="_blank" rel="noopener noreferrer">Open community invite ↗</a>`
      : `<div class="detail-missing">This illustrative listing has no invite link. Share a real community and a moderator can review it.</div>`;
    const safetyNote = community.sample
      ? "This is synthetic example data, not a real community. Its displayed member count is illustrative, and it has no invite link."
      : "This community was submitted by a user and reviewed before listing. Link format is checked, but invite availability and community safety are not verified. Review the destination before joining and never share sensitive information with people you don’t know.";
    page.innerHTML = `<a class="back-link" href="/">← Back to communities</a>
      <article class="detail-card">
        <div class="card-topline"><span class="community-mark mark-${community.name.length % 5}" aria-hidden="true">${escapeHtml(community.name.charAt(0).toUpperCase())}</span><span class="platform-label">${escapeHtml(platformName(community.platform))} · ${community.sample ? "illustrative example" : "community-submitted"}</span></div>
        <h1>${escapeHtml(community.name)}</h1>
        <p class="detail-description">${escapeHtml(community.description)}</p>
        <div class="detail-meta"><span>${escapeHtml(community.category)}</span><span>${escapeHtml(community.language)}</span><span>${escapeHtml(community.region)}</span><span>${escapeHtml(community.members == null ? memberCount(null) : `~${memberCount(community.members)}`)}</span></div>
        <div class="card-tags detail-tags">${(community.tags || []).map((tag) => `<span class="card-tag">${escapeHtml(tag)}</span>`).join("")}</div>
        ${inviteAction}
        <div class="detail-actions"><button class="button button-outline" type="button" data-report="${escapeHtml(community.slug)}">Report this listing</button></div>
        <p class="detail-safety">${escapeHtml(safetyNote)}</p>
      </article>`;
  } catch (error) {
    page.innerHTML = `<a class="back-link" href="/">← Back to communities</a><div class="empty-state"><span class="empty-mark">⌕</span><h3>${escapeHtml(error.message)}</h3><p>Head back to the directory to find another community.</p></div>`;
  }
}

function showDialog(dialog, messageElement) {
  setMessage(messageElement, "");
  dialog.showModal();
}

async function postJson(url, body, headers = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "The request could not be completed.");
  return payload;
}

function setSubmitting(form, isSubmitting) {
  const button = $('button[type="submit"]', form);
  button.disabled = isSubmitting;
  button.setAttribute("aria-busy", String(isSubmitting));
}

async function submitCommunity(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = $("#submission-message");
  const data = new FormData(form);
  const payload = Object.fromEntries(data.entries());
  payload.tags = payload.tags.split(",").map((tag) => tag.trim()).filter(Boolean);
  setSubmitting(form, true);
  setMessage(message, "Sending your community for review…");
  try {
    const result = await postJson("/api/submissions", payload);
    const automationMessage = result.automation === "delivery_failed" || result.automation === "configuration_error"
      ? " The n8n handoff could not be completed; the listing is safely queued for manual review."
      : result.automation === "sent" ? " The n8n review workflow received it."
        : " It is queued for manual review.";
    setMessage(message, `${result.message}${automationMessage}`);
    form.reset();
    window.setTimeout(() => $("#submit-dialog").close(), 3000);
  } catch (error) {
    setMessage(message, error.message, true);
  } finally {
    setSubmitting(form, false);
  }
}

async function submitReport(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = $("#report-message");
  const data = new FormData(form);
  setSubmitting(form, true);
  setMessage(message, "Sending your report…");
  try {
    const result = await postJson(`/api/communities/${encodeURIComponent(state.reportSlug)}/reports`, Object.fromEntries(data.entries()));
    setMessage(message, result.message);
    form.reset();
    window.setTimeout(() => $("#report-dialog").close(), 2000);
  } catch (error) {
    setMessage(message, error.message, true);
  } finally {
    setSubmitting(form, false);
  }
}

function adminHeaders() {
  return { "x-admin-token": sessionStorage.getItem("gatherwell-admin-token") || "" };
}

function adminCard(community) {
  const suggestion = community.moderationSuggestion
    ? `<div class="moderation-suggestion"><strong>AI suggestion · human review required</strong><p>${escapeHtml(community.moderationSuggestion.summary)}</p>${community.moderationSuggestion.concerns.length ? `<ul>${community.moderationSuggestion.concerns.map((concern) => `<li>${escapeHtml(concern)}</li>`).join("")}</ul>` : ""}</div>`
    : `<div class="moderation-suggestion"><strong>AI suggestion unavailable</strong><p>Use the human review checklist; no link activity or safety is verified.</p></div>`;
  return `<article class="admin-item">
    <h3>${escapeHtml(community.name)} <span class="platform-label">· ${escapeHtml(platformName(community.platform))}</span></h3>
    <p>${escapeHtml(community.description)}</p><p>${escapeHtml(community.category)} · ${escapeHtml(community.language)} · ${escapeHtml(community.region)}</p>
    <a href="${escapeHtml(community.inviteUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(community.inviteUrl)}</a>
    <p>Link shape checked only; group activity and safety are not verified.</p>
    ${suggestion}
    <div class="admin-item-actions"><button class="button button-green button-small" data-review-community="${escapeHtml(community.slug)}" data-action="approve" type="button">Approve listing</button><button class="button button-small button-reject" data-review-community="${escapeHtml(community.slug)}" data-action="reject" type="button">Reject</button></div>
  </article>`;
}

function reportCard(report) {
  return `<article class="admin-item"><h3>${escapeHtml(report.reason)}</h3><p>Community: ${escapeHtml(report.communitySlug)}</p><p>${escapeHtml(report.details || "No extra details provided.")}</p>
    <div class="admin-item-actions"><button class="button button-green button-small" data-review-report="${escapeHtml(report.id)}" data-action="resolve" type="button">Resolve report</button><button class="button button-small button-reject" data-review-report="${escapeHtml(report.id)}" data-action="dismiss" type="button">Dismiss</button></div>
  </article>`;
}

async function refreshAdminQueue() {
  const message = $("#admin-message");
  try {
    const response = await fetch("/api/admin/queue", { headers: adminHeaders() });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not open the moderation queue.");
    $("#admin-login").hidden = true;
    $("#admin-queue").hidden = false;
    $("#submission-queue").innerHTML = payload.pending.length
      ? payload.pending.map(adminCard).join("")
      : `<div class="queue-empty">No community submissions are waiting right now.</div>`;
    $("#report-queue").innerHTML = payload.reports.length
      ? payload.reports.map(reportCard).join("")
      : `<div class="queue-empty">No open reports. Thank you for keeping an eye out.</div>`;
    setMessage(message, "");
  } catch (error) {
    sessionStorage.removeItem("gatherwell-admin-token");
    $("#admin-queue").hidden = true;
    $("#admin-login").hidden = false;
    setMessage(message, error.message, true);
  }
}

async function reviewAdminItem(button) {
  const isReport = button.hasAttribute("data-review-report");
  const id = button.getAttribute(isReport ? "data-review-report" : "data-review-community");
  const action = button.dataset.action;
  button.disabled = true;
  try {
    const endpoint = isReport ? `/api/admin/reports/${encodeURIComponent(id)}/review` : `/api/admin/communities/${encodeURIComponent(id)}/review`;
    await postJson(endpoint, { action }, adminHeaders());
    await refreshAdminQueue();
  } catch (error) {
    $("#admin-message").hidden = false;
    setMessage($("#admin-message"), error.message, true);
    button.disabled = false;
  }
}

async function initialize() {
  const response = await fetch("/api/meta");
  if (!response.ok) throw new Error("Could not load directory options.");
  state.meta = await response.json();
  applyMeta();
  const params = new URLSearchParams(window.location.search);
  if (params.has("community")) {
    state.communitySlug = params.get("community");
    await loadDetail(state.communitySlug);
  } else if (window.location.pathname === "/admin") {
    $("#home").hidden = true;
    $("#admin-page").hidden = false;
    const token = sessionStorage.getItem("gatherwell-admin-token");
    if (token) refreshAdminQueue();
  } else {
    await loadCommunities();
  }
}

document.addEventListener("click", (event) => {
  const openSubmit = event.target.closest("[data-open-submit]");
  if (openSubmit) showDialog($("#submit-dialog"), $("#submission-message"));

  const closeButton = event.target.closest("[data-close-dialog]");
  if (closeButton) closeButton.closest("dialog").close();

  const platformButton = event.target.closest("[data-platform]");
  if (platformButton) {
    state.platform = platformButton.dataset.platform;
    renderPlatformChips();
    updateClearFilterVisibility();
    loadCommunities();
  }

  const clearButton = event.target.closest("[data-clear-filters]");
  if (clearButton) clearFilters();

  const reportButton = event.target.closest("[data-report]");
  if (reportButton) {
    state.reportSlug = reportButton.dataset.report;
    showDialog($("#report-dialog"), $("#report-message"));
  }

  const reviewButton = event.target.closest("[data-review-community], [data-review-report]");
  if (reviewButton) reviewAdminItem(reviewButton);

  if (event.target.closest(".header-nav a")) {
    $(".header-nav").classList.remove("is-open");
    $(".mobile-menu").setAttribute("aria-expanded", "false");
  }
});

$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  loadCommunities();
});
$("#search-form").addEventListener("input", updateClearFilterVisibility);
$("#search-form").addEventListener("change", updateClearFilterVisibility);
$("#sort-filter").addEventListener("change", loadCommunities);
$("#submission-form").addEventListener("submit", submitCommunity);
$("#report-form").addEventListener("submit", submitReport);

$("#admin-login").addEventListener("submit", (event) => {
  event.preventDefault();
  const token = $("#admin-token").value.trim();
  if (!token) return;
  sessionStorage.setItem("gatherwell-admin-token", token);
  refreshAdminQueue();
});
$("#admin-sign-out").addEventListener("click", () => {
  sessionStorage.removeItem("gatherwell-admin-token");
  $("#admin-token").value = "";
  $("#admin-queue").hidden = true;
  $("#admin-login").hidden = false;
});
$(".mobile-menu").addEventListener("click", (event) => {
  const menu = $(".header-nav");
  const open = menu.classList.toggle("is-open");
  event.currentTarget.setAttribute("aria-expanded", String(open));
});

initialize().catch((error) => {
  $("#result-count").textContent = error.message;
  $("#community-grid").innerHTML = `<div class="queue-empty">Refresh the page to try again.</div>`;
});
