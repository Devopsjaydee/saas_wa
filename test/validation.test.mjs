import test from "node:test";
import assert from "node:assert/strict";
import { validateInviteUrl } from "../src/validation.mjs";

test("accepts valid platform-specific community URLs and normalizes tracking", () => {
  assert.deepEqual(validateInviteUrl("https://chat.whatsapp.com/Abcdef123456?source=share", "whatsapp"), {
    valid: true,
    normalized: "https://chat.whatsapp.com/Abcdef123456",
  });
  assert.equal(validateInviteUrl("https://t.me/+Abcdef123456", "telegram").valid, true);
  assert.equal(validateInviteUrl("https://discord.com/invite/creative-club", "discord").valid, true);
  assert.equal(validateInviteUrl("https://signal.group/#Abcdef123456", "signal").valid, true);
  assert.equal(validateInviteUrl("https://www.facebook.com/groups/plant-friends", "facebook").valid, true);
  assert.equal(validateInviteUrl("https://reddit.com/r/houseplants", "reddit").valid, true);
  assert.equal(validateInviteUrl("https://snapchat.com/t/Abcdef123", "snapchat").valid, true);
});

test("rejects unsupported hosts, unsafe protocols, credentials, and non-invite paths", () => {
  assert.equal(validateInviteUrl("https://attacker.example/Abcdef123456", "whatsapp").valid, false);
  assert.equal(validateInviteUrl("http://chat.whatsapp.com/Abcdef123456", "whatsapp").valid, false);
  assert.equal(validateInviteUrl("https://user:pass@chat.whatsapp.com/Abcdef123456", "whatsapp").valid, false);
  assert.equal(validateInviteUrl("https://chat.whatsapp.com.evil.test/Abcdef123456", "whatsapp").valid, false);
  assert.equal(validateInviteUrl("https://chat.whatsapp.com/", "whatsapp").valid, false);
  assert.equal(validateInviteUrl("https://reddit.com/r/a-very-long-community-name-that-cannot-exist", "reddit").valid, false);
});
