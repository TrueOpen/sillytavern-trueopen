// Run with: cd tests && npm install && npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import yaml from 'yaml';

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// What SillyTavern 1.20.1 does with the text: applyAdditionalBodyParameters in src/additional-parameters.js
function mergeDeep(target, source) {
    for (const [key, value] of Object.entries(source)) {
        if (isPlainObject(value) && isPlainObject(target[key])) mergeDeep(target[key], value);
        else target[key] = structuredClone(value);
    }
}
function sent(text) {
    const body = {};
    let parsed;
    try {
        parsed = yaml.parse(text || '');
    } catch {
        return body;
    }
    for (const item of (Array.isArray(parsed) ? parsed : [parsed]).filter(isPlainObject)) mergeDeep(body, item);
    return body;
}

let onRequest;
const context = {
    extensionSettings: { provider_trueopen: { reasoningMode: 'enabled' } },
    chatCompletionSettings: { min_p_openai: 0.05, top_k_openai: 40, repetition_penalty_openai: 1.05 },
    customProviders: { apiVersion: 1, register: () => ({ id: 'trueopen' }), active: () => null },
    eventSource: { on: (event, handler) => { if (event === 'ready') onRequest = handler; } },
    eventTypes: { CHAT_COMPLETION_SETTINGS_READY: 'ready' },
};
globalThis.SillyTavern = { getContext: () => context, libs: { yaml } };
globalThis.document = { getElementById: () => null };
const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const extension = await import(`data:text/javascript,${encodeURIComponent(source)}`);
extension.onActivate();

const OURS = { min_p: 0.05, top_k: 40, repetition_penalty: 1.05, chat_template_kwargs: { enable_thinking: true } };
const CASES = {
    'nothing': '',
    'mapping': 'a: 1\nb: two',
    'list': '- a: 1\n- b: 2',
    'indented list': '  - a: 1',
    'JSON object': '{"a": 1}',
    'JSON list': '[{"a": 1}]',
    'comment before a list': '# note\n- a: 1',
    'same parameter twice in a list': '- logit_bias: {x: 1}\n- logit_bias: {y: 2}',
    'user sets one of ours in a list': '- min_p: 0.2',
    'user sets one of ours, quoted': '"top_k": 7',
    'user sets the template options twice': '- chat_template_kwargs: {a: 1}\n- chat_template_kwargs: {b: 2}',
    'nested parameter with the name of ours': 'x:\n  min_p: 9',
    'text that starts with a space and a line break': 'a: " \\nb"',
    'anchors, long numbers and dates': 'a: &x {n: 12345678901234567890}\nb: *x\nc: 2026-12-25',
    'only a comment': '# note',
};
for (const [name, text] of Object.entries(CASES)) {
    test(name, () => {
        const request = { custom_include_body: text };
        onRequest(request, { customProviderId: 'trueopen' });
        assert.deepEqual(sent(request.custom_include_body), { ...OURS, ...sent(text) });
    });
}

for (const text of ['a: [1', '- a: 1\n- b', 'just text', 'a: 1\na: 2']) {
    test(`text SillyTavern refuses is left alone: ${JSON.stringify(text)}`, () => {
        const request = { custom_include_body: text };
        onRequest(request, { customProviderId: 'trueopen' });
        assert.equal(request.custom_include_body, text);
    });
}
