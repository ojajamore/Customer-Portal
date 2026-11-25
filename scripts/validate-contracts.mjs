// Validates contracts/submission-rules.json two ways:
//   1. structurally, against contracts/schema.json (a JSON-Schema subset engine, no npm needed)
//   2. semantically, against the rules in Technical_Design_Document.md sections 11.2-11.6
// Exit code 1 on any finding. Run: node scripts/validate-contracts.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTRACT_PATH = path.join(ROOT, "contracts", "submission-rules.json");
const SCHEMA_PATH = path.join(ROOT, "contracts", "schema.json");

const readJson = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));

const errors = [];
const fail = (where, message) => errors.push(`${where}: ${message}`);
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// ---------------------------------------------------------------- schema engine
function validate(value, schema, root, where) {
  if (schema.$ref) {
    const parts = schema.$ref.replace(/^#\//, "").split("/");
    let target = root;
    for (const part of parts) target = target?.[part];
    if (!target) return fail(where, `unresolvable $ref ${schema.$ref}`);
    return validate(value, target, root, where);
  }

  if (schema.type) {
    const actual = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
    const ok =
      (schema.type === "integer" && Number.isInteger(value)) ||
      (schema.type === "number" && typeof value === "number") ||
      schema.type === actual;
    if (!ok) return fail(where, `expected ${schema.type}, got ${actual}`);
  }

  if (schema.enum && !schema.enum.some((option) => JSON.stringify(option) === JSON.stringify(value))) {
    fail(where, `not in enum ${JSON.stringify(schema.enum)}`);
  }
  if (schema.const !== undefined && JSON.stringify(schema.const) !== JSON.stringify(value)) {
    fail(where, `expected const ${JSON.stringify(schema.const)}`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) fail(where, `shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) fail(where, `longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail(where, `does not match ${schema.pattern}`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) fail(where, `below minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) fail(where, `above maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) fail(where, `fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) fail(where, `more than ${schema.maxItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set();
      for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.has(key)) fail(where, `duplicate item ${key}`);
        seen.add(key);
      }
    }
    if (schema.items) value.forEach((item, index) => validate(item, schema.items, root, `${where}[${index}]`));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) {
      if (!(key in value)) fail(where, `missing required key "${key}"`);
    }
    if (schema.minProperties !== undefined && Object.keys(value).length < schema.minProperties) {
      fail(where, `fewer than ${schema.minProperties} properties`);
    }
    if (schema.additionalProperties === false) {
      const allowed = new Set([...(schema.required ?? []), ...Object.keys(schema.properties ?? {})]);
      for (const key of Object.keys(value)) {
        if (!allowed.has(key) && key !== "$comment") fail(where, `unexpected key "${key}"`);
      }
    } else if (typeof schema.additionalProperties === "object") {
      for (const [key, item] of Object.entries(value)) {
        if (!(schema.properties ?? {})[key] && key !== "$comment" && key !== "$schema") {
          validate(item, schema.additionalProperties, root, `${where}.${key}`);
        }
      }
    }
    for (const [key, itemSchema] of Object.entries(schema.properties ?? {})) {
      if (key in value) validate(value[key], itemSchema, root, `${where}.${key}`);
    }
  }
}

// ------------------------------------------------------------------ TDD checks
const TYPE = ["missing_product", "product_suggestion", "product_feedback", "shopping_experience"];
const STATUS = ["new", "under_review", "planned", "resolved", "declined"];
const PRIORITY = ["low", "normal", "high", "urgent"];
const FREQUENCY = ["weekly", "monthly", "occasionally", "first_time"];
const FEEDBACK = [
  "quality", "price", "availability", "freshness_expiry", "packaging", "food_safety",
  "staff_service", "cleanliness", "checkout", "store_layout", "other",
];
const FIELD_UNIVERSE = [
  "productName", "brand", "category", "description", "purchaseFrequency",
  "rating", "feedbackCategory", "comments", "images",
  "formType", "submittedAt", "storeLocation", "fieldValues",
];
const MATRIX = {
  missing_product: {
    required: ["productName", "category", "formType", "submittedAt", "storeLocation", "fieldValues"],
    optional: ["brand", "description", "purchaseFrequency", "comments", "images"],
  },
  product_suggestion: {
    required: ["productName", "category", "description", "formType", "submittedAt", "storeLocation", "fieldValues"],
    optional: ["brand", "purchaseFrequency", "comments", "images"],
  },
  product_feedback: {
    required: ["productName", "rating", "feedbackCategory", "formType", "submittedAt", "storeLocation", "fieldValues"],
    optional: ["brand", "purchaseFrequency", "comments", "images"],
  },
  shopping_experience: {
    required: ["rating", "feedbackCategory", "comments", "formType", "submittedAt", "storeLocation", "fieldValues"],
    optional: ["category", "images"],
  },
};
const EDGES = [
  ["new", "under_review"],
  ["under_review", "planned"],
  ["under_review", "declined"],
  ["under_review", "resolved"],
  ["planned", "resolved"],
  ["planned", "under_review"],
  ["resolved", "under_review"],
  ["declined", "under_review"],
];

let contract;
try {
  contract = readJson(CONTRACT_PATH);
} catch (error) {
  console.error(`FAIL ${CONTRACT_PATH}: ${error.message}`);
  process.exit(1);
}

let schema;
try {
  schema = readJson(SCHEMA_PATH);
} catch (error) {
  console.error(`FAIL ${SCHEMA_PATH}: ${error.message}`);
  process.exit(1);
}

validate(contract, schema, schema, "$");

const { enums, limits, validation, forms, statusTransitions, reopens, priorityRules, sourceTags, defaults, fields, reference } = contract;

if (!same(enums?.type ?? [], TYPE)) fail("$.enums.type", "does not match TDD 11.2");
if (!same(enums?.status ?? [], STATUS)) fail("$.enums.status", "does not match TDD 11.2");
if (!same(enums?.priority ?? [], PRIORITY)) fail("$.enums.priority", "does not match TDD 11.2");
if (!same(enums?.purchaseFrequency ?? [], FREQUENCY)) fail("$.enums.purchaseFrequency", "does not match TDD 11.2");
if (!same(enums?.feedbackCategory ?? [], FEEDBACK)) fail("$.enums.feedbackCategory", "does not match TDD 11.2");

const expectedLimits = { productName: 120, comments: 2000, description: 1000, brand: 80, shortText: 100, longText: 1000 };
for (const [key, value] of Object.entries(expectedLimits)) {
  if (limits?.[key] !== value) fail(`$.limits.${key}`, `expected ${value}, got ${limits?.[key]}`);
}
if (limits?.images?.max !== 3) fail("$.limits.images.max", "TDD section 11.3 allows max 3 images");
if (limits?.images?.maxBytesEach > limits?.request?.maxBytes) {
  fail("$.limits.images.maxBytesEach", "exceeds the whole-request limit");
}
if (!(limits?.images?.acceptedInputMimeTypes ?? []).includes(limits?.images?.outputMimeType)) {
  fail("$.limits.images.outputMimeType", "output type must be an accepted input type");
}

if (!same(Object.keys(validation ?? {}), TYPE)) fail("$.validation", "must have exactly one entry per type");
for (const type of TYPE) {
  const rule = validation?.[type];
  if (!rule) continue;
  const lists = { required: rule.required ?? [], optional: rule.optional ?? [], rejected: rule.rejected ?? [] };
  for (const [listName, list] of Object.entries(lists)) {
    for (const field of list) {
      if (!FIELD_UNIVERSE.includes(field)) fail(`$.validation.${type}.${listName}`, `unknown field "${field}"`);
    }
  }
  const union = [...lists.required, ...lists.optional, ...lists.rejected];
  if (new Set(union).size !== union.length) fail(`$.validation.${type}`, "a field appears in more than one list");
  if (!same(union, FIELD_UNIVERSE)) fail(`$.validation.${type}`, `lists do not partition ${FIELD_UNIVERSE.length} fields`);
  for (const field of lists.required) {
    if (lists.rejected.includes(field)) fail(`$.validation.${type}`, `"${field}" is both required and rejected`);
  }
  const expected = MATRIX[type];
  if (!same(lists.required, expected.required)) fail(`$.validation.${type}.required`, `expected ${expected.required.join(", ")}`);
  if (!same(lists.optional, expected.optional)) fail(`$.validation.${type}.optional`, `expected ${expected.optional.join(", ")}`);
}

if (!forms?.shared?.store) fail("$.forms.shared", "store section is required");
if (!same(Object.keys(forms?.types ?? {}), TYPE)) fail("$.forms.types", "must have exactly one form per type");
for (const [type, definition] of Object.entries(forms?.types ?? {})) {
  if (!definition.title || !definition.subtitle) fail(`$.forms.types.${type}`, "title and subtitle are required");
  if (!Array.isArray(definition.sections) || definition.sections.length === 0) {
    fail(`$.forms.types.${type}.sections`, "at least one section is required");
    continue;
  }
  const names = new Set();
  for (const [index, section] of definition.sections.entries()) {
    if (!section.id) fail(`$.forms.types.${type}.sections[${index}]`, "id is required");
    if (section.shared) {
      if (!forms.shared[section.shared]) fail(`$.forms.types.${type}.sections[${index}]`, `unknown shared section "${section.shared}"`);
      continue;
    }
    for (const [fieldIndex, field] of (section.fields ?? []).entries()) {
      const where = `$.forms.types.${type}.sections[${index}].fields[${fieldIndex}]`;
      if (!field.name || !field.kind || !field.label) fail(where, "name, kind and label are required");
      if (names.has(field.name)) fail(where, `duplicate field "${field.name}"`);
      names.add(field.name);
    }
  }
}
if (!same(Object.keys(statusTransitions ?? {}), STATUS)) fail("$.statusTransitions", "must have one entry per status");
for (const [from, targets] of Object.entries(statusTransitions ?? {})) {
  if (!STATUS.includes(from)) fail(`$.statusTransitions.${from}`, "unknown status");
  for (const to of targets) {
    if (!STATUS.includes(to)) fail(`$.statusTransitions.${from}`, `unknown target "${to}"`);
    if (to === from) fail(`$.statusTransitions.${from}`, "self-transition is not allowed");
  }
}
for (const [from, to] of EDGES) {
  if (!(statusTransitions?.[from] ?? []).includes(to)) fail("$.statusTransitions", `missing transition ${from} -> ${to}`);
}
if (!same(statusTransitions?.new ?? [], ["under_review"])) fail("$.statusTransitions.new", "new may only move to under_review");
if (!same(reopens ?? [], ["under_review"])) fail("$.reopens", "reopening always means going to under_review");
if (defaults?.status !== "new") fail("$.defaults.status", "new submissions start as new");
if (defaults?.priority !== "normal") fail("$.defaults.priority", "new submissions start as normal");

if (!(priorityRules ?? []).some((rule) => JSON.stringify(rule.when) === JSON.stringify({ type: ["product_feedback", "shopping_experience"], feedbackCategory: "food_safety" }) && rule.priority === "urgent")) {
  fail("$.priorityRules", "food_safety must escalate to urgent (TDD 11.5)");
}
for (const [index, rule] of (priorityRules ?? []).entries()) {
  if (!PRIORITY.includes(rule.priority)) fail(`$.priorityRules[${index}].priority`, "not a priority value");
  for (const [field, value] of Object.entries(rule.when ?? {})) {
    const domain = field === "type" ? TYPE : fields?.shared?.includes(field) ? [] : null;
    const allowed = field === "type" ? TYPE : field === "feedbackCategory" ? FEEDBACK : domain;
    if (!allowed) {
      fail(`$.priorityRules[${index}].when`, `unknown field "${field}"`);
      continue;
    }
    for (const item of Array.isArray(value) ? value : [value]) {
      if (!allowed.includes(item)) fail(`$.priorityRules[${index}].when.${field}`, `"${item}" is not a valid value`);
    }
  }
}

const tags = sourceTags?.allowed ?? [];
if (new Set(tags).size !== tags.length) fail("$.sourceTags.allowed", "duplicate tag");
if (!tags.includes(sourceTags?.fallback)) fail("$.sourceTags.fallback", "fallback must be an allowed tag");
for (const tag of tags) {
  if (tag.length > (limits?.sourceTag ?? 0)) fail("$.sourceTags.allowed", `"${tag}" longer than the limit`);
}

if (reference?.prefix !== "YVOS") fail("$.reference.prefix", "expected YVOS");
const referencePattern = new RegExp(reference?.pattern ?? "$^");
if (!referencePattern.test("YVOS-2026-000001")) fail("$.reference.pattern", "does not match the documented sample");
if (referencePattern.test("YVOS-26-1")) fail("$.reference.pattern", "accepts a malformed reference");

const requestIdPattern = new RegExp(fields?.clientRequestIdPattern ?? "$^");
if (!requestIdPattern.test("3f2b0c1e-9a4d-4c2b-8f6e-1d2c3b4a5e6f")) fail("$.fields.clientRequestIdPattern", "rejects a valid UUID v4");
if (requestIdPattern.test("3f2b0c1e-9a4d-1c2b-8f6e-1d2c3b4a5e6f")) fail("$.fields.clientRequestIdPattern", "accepts a UUID v1");

// ---------------------------------------------------------------------- report
if (errors.length) {
  console.error(`contracts FAILED: ${errors.length} finding(s)\n`);
  for (const error of errors) console.error(`  ${error}`);
  process.exit(1);
}

const counts = [
  `${enums.type.length} types`,
  `${enums.status.length} statuses`,
  `${enums.feedbackCategory.length} feedback categories`,
  `${Object.values(validation).reduce((n, rule) => n + rule.required.length, 0)} required-field rules`,
  `${EDGES.length} transitions`,
  `${tags.length} source tags`,
  `${priorityRules.length} priority rule(s)`,
];
console.log(`contracts OK (version ${contract.version}): ${counts.join(", ")}.`);
console.log(`schema validated ${Object.keys(contract).length} top-level sections; ${errors.length} findings.`);
