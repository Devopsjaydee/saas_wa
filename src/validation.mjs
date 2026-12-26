export const PLATFORMS = {
  whatsapp: { label: "WhatsApp", hosts: ["chat.whatsapp.com"] },
  telegram: { label: "Telegram", hosts: ["t.me", "telegram.me"] },
  discord: { label: "Discord", hosts: ["discord.gg", "discord.com"] },
  signal: { label: "Signal", hosts: ["signal.group"] },
  facebook: { label: "Facebook", hosts: ["facebook.com", "www.facebook.com", "m.facebook.com"] },
  reddit: { label: "Reddit", hosts: ["reddit.com", "www.reddit.com"] },
  snapchat: { label: "Snapchat", hosts: ["snapchat.com", "www.snapchat.com", "snap.com"] },
};

export const CATEGORIES = [
  "Art & design",
  "Books & learning",
  "Business",
  "Gaming",
  "Lifestyle",
  "Music",
  "Parenting",
  "Technology",
  "Wellbeing",
];

export const LANGUAGES = ["English", "Español", "Français", "Português", "हिन्दी", "العربية", "Other"];
export const REGIONS = ["Global", "Africa", "Asia Pacific", "Europe", "Latin America", "Middle East", "North America"];

const invitePatterns = {
  whatsapp: (url) => url.pathname.match(/^\/[A-Za-z0-9_-]{10,100}\/?$/),
  telegram: (url) => url.pathname.match(/^\/(?:\+[A-Za-z0-9_-]{8,100}|joinchat\/[A-Za-z0-9_-]{8,100})\/?$/),
  discord: (url) => url.pathname.match(/^\/(?:invite\/)?[A-Za-z0-9_-]{2,100}\/?$/),
  signal: (url) => url.pathname === "/" && /^#[A-Za-z0-9_-]{10,100}$/.test(url.hash),
  facebook: (url) => url.pathname.match(/^\/groups\/[A-Za-z0-9._-]{2,100}\/?$/),
  reddit: (url) => url.pathname.match(/^\/r\/[A-Za-z0-9_]{2,21}\/?$/),
  snapchat: (url) => url.pathname.match(/^\/(?:add\/[A-Za-z0-9._-]{2,100}|t\/[A-Za-z0-9_-]{6,100})\/?$/),
};

export function validateInviteUrl(value, platform) {
  if (typeof value !== "string" || value.length > 500) {
    return { valid: false, error: "Enter a supported community invite link." };
  }

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return { valid: false, error: "Enter a complete HTTPS invite link." };
  }

  const definition = PLATFORMS[platform];
  if (!definition) return { valid: false, error: "Choose a supported platform." };
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    return { valid: false, error: "Invite links must use HTTPS and cannot include credentials or a custom port." };
  }
  if (!definition.hosts.includes(url.hostname.toLowerCase())) {
    return { valid: false, error: `This link does not belong to ${definition.label}.` };
  }
  if (!invitePatterns[platform](url)) {
    return { valid: false, error: `This does not look like a ${definition.label} community link.` };
  }

  url.hostname = url.hostname.toLowerCase();
  url.search = "";
  return { valid: true, normalized: url.toString() };
}
