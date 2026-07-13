import assert from "node:assert/strict";
import test from "node:test";

import { plugin } from "../dist/index.js";

const DEFAULT_LIMIT = { context: 200000, input: 180000, output: 20000 };

const clone = (value) => JSON.parse(JSON.stringify(value));

function buildModel(id, overrides = {}) {
  const model = {
    id,
    name: overrides.name ?? id,
    api: overrides.api ?? { id, model: id },
    ...overrides,
  };

  if (!("limit" in overrides)) {
    model.limit = DEFAULT_LIMIT;
  }

  return model;
}

async function runModelHook(models) {
  const hooks = await plugin();
  return hooks.provider.models({ models: clone(models) });
}

async function runHeaderHook(providerID) {
  const hooks = await plugin();
  const output = { headers: {} };
  await hooks["chat.headers"]({ model: { providerID } }, output);
  return output.headers;
}

test("creates gpt-5.4-1m while leaving the returned base entry unchanged", async () => {
  const original = buildModel("gpt-5.4", {
    name: "GPT-5.4",
    api: { id: "gpt-5.4", model: "gpt-5.4" },
    limit: { context: 272000, input: 272000, output: 128000 },
  });

  const models = await runModelHook({ "gpt-5.4": original });

  assert.equal(models["gpt-5.4-1m"].id, "gpt-5.4-1m");
  assert.equal(models["gpt-5.4-1m"].limit.context, 1050000);
  assert.equal(models["gpt-5.4-1m"].limit.input, 922000);
  assert.equal(models["gpt-5.4-1m"].limit.output, 128000);
  assert.deepEqual(models["gpt-5.4-1m"].api, original.api);
  assert.deepEqual(models["gpt-5.4"].limit, original.limit);
  assert.deepEqual(models["gpt-5.4"].api, original.api);
});

test("skips gpt-5.4-1m creation when the base model is missing", async () => {
  const models = await runModelHook({});
  assert.equal(models["gpt-5.4-1m"], undefined);
});

test("preserves an existing gpt-5.4-1m entry", async () => {
  const existing = buildModel("gpt-5.4-1m", {
    name: "GPT-5.4 (Existing)",
    limit: { context: 777, input: 666, output: 55 },
  });

  const models = await runModelHook({
    "gpt-5.4": buildModel("gpt-5.4"),
    "gpt-5.4-1m": existing,
  });

  assert.deepEqual(models["gpt-5.4-1m"], existing);
});

test("rebuilds existing Claude 1M variants from their base models", async () => {
  const models = await runModelHook({
    "claude-opus-4.6": buildModel("claude-opus-4.6", {
      name: "Claude Opus 4.6",
      limit: { context: 222000, input: 200000, output: 22000 },
    }),
    "claude-opus-4.6-1m": buildModel("claude-opus-4.6-1m", {
      name: "Stale Claude Opus 4.6 (1M)",
      limit: { context: 1, input: 2, output: 3 },
    }),
  });

  assert.equal(models["claude-opus-4.6-1m"].name, "Claude Opus 4.6 (1M)");
  assert.equal(models["claude-opus-4.6-1m"].limit.context, 1000000);
  assert.equal(models["claude-opus-4.6-1m"].limit.input, 900000);
  assert.equal(models["claude-opus-4.6-1m"].limit.output, 22000);
});

test("fills in overrides even when the base model has no limit object", async () => {
  const models = await runModelHook({
    "gpt-5.4": buildModel("gpt-5.4", { limit: undefined }),
  });

  assert.equal(models["gpt-5.4-1m"].limit.context, 1050000);
  assert.equal(models["gpt-5.4-1m"].limit.input, 922000);
  assert.equal(models["gpt-5.4-1m"].limit.output, undefined);
});

test("keeps the current Claude 1M variants unchanged", async () => {
  const models = await runModelHook({
    "claude-opus-4.6": buildModel("claude-opus-4.6"),
    "claude-opus-4.7": buildModel("claude-opus-4.7"),
    "claude-opus-4.8": buildModel("claude-opus-4.8"),
    "claude-sonnet-4.6": buildModel("claude-sonnet-4.6"),
  });

  for (const id of ["claude-opus-4.6", "claude-opus-4.7", "claude-opus-4.8", "claude-sonnet-4.6"]) {
    assert.equal(models[`${id}-1m`].limit.context, 1000000);
    assert.equal(models[`${id}-1m`].limit.input, 900000);
  }
});

test("creates the GPT-5.5 1M variant", async () => {
  const models = await runModelHook({
    "gpt-5.5": buildModel("gpt-5.5", {
      limit: { context: 272000, input: 272000, output: 128000 },
    }),
  });

  assert.equal(models["gpt-5.5-1m"].limit.context, 1050000);
  assert.equal(models["gpt-5.5-1m"].limit.input, 922000);
  assert.equal(models["gpt-5.5-1m"].limit.output, 128000);
});

test("creates claude-sonnet-5-1m with context 1000000 and rebuilds if stale", async () => {
  const base = buildModel("claude-sonnet-5", { name: "Claude Sonnet 5", limit: { context: 200000, input: 180000, output: 20000 } });
  const models = await runModelHook({ "claude-sonnet-5": base });

  assert.equal(models["claude-sonnet-5-1m"].id, "claude-sonnet-5-1m");
  assert.equal(models["claude-sonnet-5-1m"].limit.context, 1000000);
  assert.equal(models["claude-sonnet-5-1m"].limit.input, 900000);
  assert.equal(models["claude-sonnet-5-1m"].limit.output, 20000);

  // preserveExisting false: stale variant gets rebuilt
  const staleModels = await runModelHook({
    "claude-sonnet-5": base,
    "claude-sonnet-5-1m": buildModel("claude-sonnet-5-1m", { limit: { context: 1, input: 2, output: 3 } }),
  });
  assert.equal(staleModels["claude-sonnet-5-1m"].limit.context, 1000000);
});

test("creates claude-fable-5-1m with context 1000000 and rebuilds if stale", async () => {
  const base = buildModel("claude-fable-5", { name: "Claude Fable 5", limit: { context: 200000, input: 180000, output: 20000 } });
  const models = await runModelHook({ "claude-fable-5": base });

  assert.equal(models["claude-fable-5-1m"].id, "claude-fable-5-1m");
  assert.equal(models["claude-fable-5-1m"].limit.context, 1000000);
  assert.equal(models["claude-fable-5-1m"].limit.input, 900000);

  // preserveExisting false: stale variant gets rebuilt
  const staleModels = await runModelHook({
    "claude-fable-5": base,
    "claude-fable-5-1m": buildModel("claude-fable-5-1m", { limit: { context: 1, input: 2, output: 3 } }),
  });
  assert.equal(staleModels["claude-fable-5-1m"].limit.context, 1000000);
});

test("creates gpt-5.3-codex-1m with official 1M context and preserves existing", async () => {
  const base = buildModel("gpt-5.3-codex", { name: "GPT-5.3 Codex", limit: { context: 400000, input: 320000, output: 80000 } });
  const models = await runModelHook({ "gpt-5.3-codex": base });

  assert.equal(models["gpt-5.3-codex-1m"].id, "gpt-5.3-codex-1m");
  assert.equal(models["gpt-5.3-codex-1m"].limit.context, 1000000);
  assert.equal(models["gpt-5.3-codex-1m"].limit.input, 320000);
  assert.equal(models["gpt-5.3-codex-1m"].limit.output, 80000);

  // preserveExisting true: existing variant is kept
  const existing = buildModel("gpt-5.3-codex-1m", { name: "Existing", limit: { context: 777, input: 666, output: 55 } });
  const preservedModels = await runModelHook({ "gpt-5.3-codex": base, "gpt-5.3-codex-1m": existing });
  assert.deepEqual(preservedModels["gpt-5.3-codex-1m"], existing);
});

test("creates gpt-5.6-luna-1m, gpt-5.6-sol-1m, gpt-5.6-terra-1m with context 1050000 and preserves existing", async () => {
  const input = {
    "gpt-5.6-luna": buildModel("gpt-5.6-luna", { limit: { context: 272000, input: 272000, output: 128000 } }),
    "gpt-5.6-sol": buildModel("gpt-5.6-sol", { limit: { context: 272000, input: 272000, output: 128000 } }),
    "gpt-5.6-terra": buildModel("gpt-5.6-terra", { limit: { context: 272000, input: 272000, output: 128000 } }),
  };
  const models = await runModelHook(input);

  for (const id of ["gpt-5.6-luna-1m", "gpt-5.6-sol-1m", "gpt-5.6-terra-1m"]) {
    assert.equal(models[id].id, id);
    assert.equal(models[id].limit.context, 1050000);
    assert.equal(models[id].limit.input, 922000);
    assert.equal(models[id].limit.output, 128000);
  }

  // preserveExisting true: existing variant kept for all three
  const existing = buildModel("gpt-5.6-luna-1m", { limit: { context: 42, input: 42, output: 42 } });
  const preserved = await runModelHook({ ...input, "gpt-5.6-luna-1m": existing });
  assert.deepEqual(preserved["gpt-5.6-luna-1m"], existing);
});

test("sets the Copilot integration header only for Copilot models", async () => {
  assert.equal(
    (await runHeaderHook("github-copilot"))["Copilot-Integration-Id"],
    "copilot-developer-cli",
  );
  assert.deepEqual(await runHeaderHook("openai"), {});
});
