import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

test("n8n workflow files are valid and safe to import", async () => {
  const directory = new URL("../n8n/", import.meta.url);
  const files = (await readdir(directory)).filter((file) => file.endsWith(".json"));
  assert.ok(files.length >= 3);

  for (const file of files) {
    const workflow = JSON.parse(await readFile(new URL(file, directory), "utf8"));
    assert.equal(workflow.active, false, `${file} should require explicit activation`);
    assert.ok(workflow.nodes.length > 0, `${file} should include nodes`);

    for (const node of workflow.nodes) {
      if (node.type === "n8n-nodes-base.code") {
        assert.doesNotThrow(() => new Function(node.parameters.jsCode), `${file}/${node.name} code should parse`);
      }
      if (node.type.includes("httpRequest")) {
        assert.equal(node.parameters.authentication, "genericCredentialType");
        assert.equal(node.parameters.genericAuthType, "httpHeaderAuth");
        assert.equal("credentials" in node, false, `${file}/${node.name} must not embed credentials`);
      }
      if (/^Send .* reply/.test(node.name)) {
        assert.equal(node.disabled, true, `${file}/${node.name} should require deliberate enabling`);
      }
    }
  }
});
