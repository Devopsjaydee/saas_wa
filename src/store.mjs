import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

const demoCommunities = [
  {
    slug: "tiny-garden-club",
    name: "Tiny Garden Club",
    platform: "whatsapp",
    category: "Lifestyle",
    language: "English",
    region: "Global",
    description: "A friendly corner for balcony growers, windowsill herbs, and anyone learning to keep a plant alive.",
    tags: ["gardening", "beginners", "plants"],
    members: 840,
    featured: true,
  },
  {
    slug: "indie-game-makers",
    name: "Indie Game Makers",
    platform: "discord",
    category: "Gaming",
    language: "English",
    region: "Global",
    description: "Swap prototypes, get kind feedback, and find other people building games one small step at a time.",
    tags: ["indie games", "creative", "feedback"],
    members: 2300,
    featured: true,
  },
  {
    slug: "the-reading-room",
    name: "The Reading Room",
    platform: "telegram",
    category: "Books & learning",
    language: "English",
    region: "Europe",
    description: "A low-pressure book club for thoughtful conversations, monthly reads, and recommendations beyond the bestseller list.",
    tags: ["books", "book club", "reading"],
    members: 670,
    featured: true,
  },
  {
    slug: "designers-who-draw",
    name: "Designers Who Draw",
    platform: "discord",
    category: "Art & design",
    language: "Español",
    region: "Latin America",
    description: "Sketches in progress, practical creative prompts, and a supportive community for visual thinkers.",
    tags: ["illustration", "design", "creative"],
    members: 1250,
    featured: false,
  },
  {
    slug: "weekend-makers",
    name: "Weekend Makers",
    platform: "reddit",
    category: "Technology",
    language: "English",
    region: "North America",
    description: "Show and tell for side projects, tiny experiments, and useful things made just for the joy of it.",
    tags: ["makers", "side projects", "technology"],
    members: 4800,
    featured: true,
  },
  {
    slug: "slow-mornings",
    name: "Slow Mornings",
    platform: "signal",
    category: "Wellbeing",
    language: "Français",
    region: "Europe",
    description: "A gentle, private space to share small rituals and encouragement for a less rushed start to the day.",
    tags: ["wellbeing", "habits", "mindfulness"],
    members: 92,
    featured: false,
  },
  {
    slug: "first-time-founders",
    name: "First-time Founders",
    platform: "facebook",
    category: "Business",
    language: "English",
    region: "Africa",
    description: "Honest peer conversations for people turning an early idea into a thoughtful, sustainable business.",
    tags: ["startups", "founders", "small business"],
    members: 3100,
    featured: false,
  },
  {
    slug: "music-after-hours",
    name: "Music After Hours",
    platform: "snapchat",
    category: "Music",
    language: "Português",
    region: "Asia Pacific",
    description: "Discover new sounds, share what you are listening to, and meet people who always have one more playlist.",
    tags: ["music", "discovery", "playlists"],
    members: 560,
    featured: false,
  },
];

function createDemoState() {
  const now = Date.now();
  return {
    communities: demoCommunities.map((community, index) => ({
      ...community,
      id: `demo-${index + 1}`,
      inviteUrl: null,
      status: "published",
      sample: true,
      createdAt: new Date(now - index * 86_400_000).toISOString(),
      reviewedAt: null,
    })),
    reports: [],
  };
}

export class DataStore {
  constructor(directory) {
    this.directory = directory;
    this.file = join(directory, "store.json");
    this.queue = Promise.resolve();
  }

  async initialize() {
    await mkdir(this.directory, { recursive: true });
    try {
      await readFile(this.file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.write(createDemoState());
    }
  }

  async read() {
    return JSON.parse(await readFile(this.file, "utf8"));
  }

  async write(state) {
    const operation = this.queue.then(() => this.persist(state));
    this.queue = operation.catch(() => {});
    return operation;
  }

  async persist(state) {
    const temporaryFile = `${this.file}.${randomUUID()}.tmp`;
    await writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await rename(temporaryFile, this.file);
  }

  async mutate(change) {
    const operation = this.queue.then(async () => {
      const state = await this.read();
      const result = await change(state);
      await this.persist(state);
      return result;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }

  async submit(community) {
    return this.mutate((state) => {
      if (state.communities.some((item) => item.inviteUrl === community.inviteUrl && item.status !== "rejected")) return null;
      const entry = {
        ...community,
        id: randomUUID(),
        slug: `${community.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)}-${randomUUID().slice(0, 6)}`,
        status: "pending",
        sample: false,
        featured: false,
        createdAt: new Date().toISOString(),
        reviewedAt: null,
      };
      state.communities.push(entry);
      return entry;
    });
  }

  async addReport(report) {
    return this.mutate((state) => {
      const entry = { ...report, id: randomUUID(), createdAt: new Date().toISOString() };
      state.reports.push(entry);
      return entry;
    });
  }

  async setModerationSuggestion(slug, suggestion) {
    return this.mutate((state) => {
      const community = state.communities.find((item) => item.slug === slug && item.status === "pending");
      if (!community) return null;
      community.moderationSuggestion = suggestion;
      return community;
    });
  }

  async review(slug, decision) {
    return this.mutate((state) => {
      const community = state.communities.find((item) => item.slug === slug && item.status === "pending");
      if (!community) return null;
      community.status = decision === "approve" ? "published" : "rejected";
      community.reviewedAt = new Date().toISOString();
      community.reviewedBy = "admin";
      return community;
    });
  }

  async reviewReport(id, decision) {
    return this.mutate((state) => {
      const report = state.reports.find((item) => item.id === id && item.status === "open");
      if (!report) return null;
      report.status = decision === "resolve" ? "resolved" : "dismissed";
      report.reviewedAt = new Date().toISOString();
      return report;
    });
  }
}
