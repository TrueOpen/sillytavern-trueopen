/**
 * TrueOpen.AI Custom Provider extension for SillyTavern (1.20.0+).
 *
 * Adds TrueOpen.AI to the Chat Completion source list under "Custom Providers",
 * pre-configured for https://llm.trueopen.ai/v1 with /v1/models discovery,
 * preserved open-weight sampling parameters (min_p, top_k, repetition_penalty),
 * and safe vLLM request normalization.
 *
 * The extension only describes the connection and per-request adjustments.
 * It never connects on its own and never stores or reads API keys directly.
 */

/* global SillyTavern */

/** @typedef {import('../../../custom-providers.js').CustomProviderDefaults} CustomProviderDefaults */
/** @typedef {import('../../../custom-providers.js').ModelSetup} ModelSetup */
/** @typedef {import('../../../custom-providers.js').AuthPolicy} AuthPolicy */
/** @typedef {import('../../../custom-providers.js').CustomProviderControls} CustomProviderControls */
/** @typedef {import('../../../custom-providers.js').Registration} Registration */

// ===== Identity ==============================================================
const PROVIDER_ID = 'trueopen';
const PROVIDER_LABEL = 'TrueOpen.AI';

// ===== Connection defaults ===================================================
/** @type {CustomProviderDefaults} */
const CONNECTION = {
    custom_url: 'https://llm.trueopen.ai/v1',
    custom_model: 'huihui-ai/huihui-qwen3.8-27b-abliterated',
    custom_include_headers: '',
    custom_exclude_body: '',
    custom_include_body: '',
    custom_prompt_post_processing: '',
};

// ===== Model discovery, authentication, and links ============================
/** @type {ModelSetup} */
const MODELS = {
    mode: 'discover',
    suggestions: [
        {
            id: 'huihui-ai/huihui-qwen3.8-27b-abliterated',
            label: 'Huihui Qwen3.8 27B Abliterated',
        },
    ],
};

/** @type {AuthPolicy} */
const AUTH = { mode: 'bearer', required: true };

const LINKS = {
    documentationUrl: 'https://platform.trueopen.ai/guides',
    supportUrl: 'https://platform.trueopen.ai',
    note: 'Create an API key at platform.trueopen.ai. Bare-metal Zero Data Retention (ZDR) inference.',
};

// ===== SillyTavern sampling & capability controls ============================
/** @type {CustomProviderControls} */
const CONTROLS = {
    hide: [],
    show: [
        'temperature',
        'top_p',
        'top_k',
        'min_p',
        'repetition_penalty',
        'presence_penalty',
        'frequency_penalty',
        'seed',
        'reasoning_effort',
        'function_calling',
    ],
};

// ===== Per-request adjustments ===============================================
const PASSTHROUGH_SAMPLING_MAP = [
    { bodyKey: 'min_p', settingKey: 'min_p_openai', isActive: (v) => v > 0 },
    { bodyKey: 'top_k', settingKey: 'top_k_openai', isActive: (v) => v > 0 },
    { bodyKey: 'repetition_penalty', settingKey: 'repetition_penalty_openai', isActive: (v) => v > 0 && v !== 1 },
];

/**
 * Normalizes requests for vLLM-backed TrueOpen endpoints while preserving
 * SillyTavern open-weight sampling parameters (min_p, top_k, repetition_penalty).
 *
 * SillyTavern's Custom source does not copy top_k_openai, min_p_openai, or
 * repetition_penalty_openai onto the request object automatically, so we read
 * active slider values from chatCompletionSettings and inject them via
 * custom_include_body without overwriting explicit user overrides.
 *
 * @param {object} request The Chat Completion request SillyTavern built
 * @param {object} settings This extension's saved settings
 * @param {object} [chatSettings] SillyTavern's active chatCompletionSettings (oai_settings)
 */
function adjustRequest(request, settings, chatSettings) {
    // vLLM rejects top_p === 0 (some SillyTavern presets use 0 to mean disabled).
    if (request.top_p === 0) {
        delete request.top_p;
    }

    // Remove empty stop arrays so vLLM does not treat them as invalid constraints.
    if (Array.isArray(request.stop) && request.stop.length === 0) {
        delete request.stop;
    }

    // Forward active open-weight sampling parameters from request or chatCompletionSettings.
    for (const { bodyKey, settingKey, isActive } of PASSTHROUGH_SAMPLING_MAP) {
        let value = request[bodyKey];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            const raw = chatSettings?.[settingKey];
            const parsed = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
            if (Number.isFinite(parsed)) {
                value = parsed;
            }
        }
        if (typeof value === 'number' && Number.isFinite(value)) {
            if (!isActive(value)) {
                if (bodyKey === 'top_k' || bodyKey === 'min_p') {
                    delete request[bodyKey];
                }
                continue;
            }
            addBodyParameter(request, bodyKey, value);
        }
    }

    // Optional thinking/reasoning toggle for Qwen3.8-family models.
    if (settings.reasoningMode === 'enabled') {
        addBodyParameter(request, 'chat_template_kwargs', { enable_thinking: true });
    } else if (settings.reasoningMode === 'disabled') {
        addBodyParameter(request, 'chat_template_kwargs', { enable_thinking: false });
    }
}

// ===== Extension card settings ===============================================
const DEFAULT_SETTINGS = {
    reasoningMode: 'default',
};

const OWN_INPUTS = [
    {
        key: 'reasoningMode',
        label: 'Reasoning / Thinking Mode',
        options: [
            { value: 'default', label: 'Model default (do not override)' },
            { value: 'enabled', label: 'Enabled (enable_thinking: true)' },
            { value: 'disabled', label: 'Disabled (enable_thinking: false)' },
        ],
    },
];

// ===== Provider API lifecycle ================================================
const SETTINGS_KEY = `provider_${PROVIDER_ID}`;
const LOG_PREFIX = `[Provider: ${PROVIDER_LABEL}]`;
/** @type {Registration|null} */
let registration = null;

function getSettings() {
    const { extensionSettings } = SillyTavern.getContext();
    const existing = extensionSettings[SETTINGS_KEY];
    // Preserve the existing object reference so input handlers and callers stay bound to it.
    const saved = (existing && typeof existing === 'object' && !Array.isArray(existing))
        ? existing
        : (extensionSettings[SETTINGS_KEY] = {});
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (saved[key] === undefined) {
            saved[key] = value;
        }
    }
    return saved;
}

function isActive() {
    return Boolean(registration) && SillyTavern.getContext().customProviders.active() === registration.id;
}

/**
 * Adds a body parameter to the request's Additional Parameters for this request only.
 * A parameter the user already set wins.
 *
 * SillyTavern takes a YAML mapping or a list of mappings (JSON is YAML too) and merges the items deeply in order
 * (applyAdditionalBodyParameters in src/additional-parameters.js). It refuses the request when the text is
 * anything else (validateParameters in src/custom-auth.js). So the text is written back as a list: the user's
 * items unchanged, then ours. Appending a line of text would make a list or JSON invalid. Text that is already
 * invalid is left alone, so that the user sees SillyTavern's error about it.
 */
function addBodyParameter(request, name, value) {
    const items = parseParameters(request.custom_include_body);
    if (!items || items.some((item) => Object.hasOwn(item, name))) {
        return;
    }
    request.custom_include_body = JSON.stringify([...items, { [name]: value }]);
}

/**
 * @param {string|undefined} text Additional Parameters
 * @returns {object[]|null} The mappings in the text, or null when SillyTavern would refuse it
 */
function parseParameters(text) {
    let parsed;
    try {
        parsed = SillyTavern.libs.yaml.parse(text || '');
    } catch {
        return null;
    }
    const items = Array.isArray(parsed) ? parsed : [parsed ?? {}];
    return items.every((item) => item && typeof item === 'object' && !Array.isArray(item)) ? items : null;
}

/**
 * @param {object} request The request SillyTavern built
 * @param {{customProviderId: string|null}} [context] Identifies the target custom provider
 */
function onRequestReady(request, context) {
    if (registration && context?.customProviderId === registration.id) {
        adjustRequest(request, getSettings(), SillyTavern.getContext().chatCompletionSettings);
    }
}

function renderOwnInputs() {
    const slot = document.getElementById('custom_provider_extension_settings');
    if (!slot || !isActive() || slot.childElementCount) {
        return;
    }

    const container = document.createElement('div');
    container.className = 'trueopen-provider-settings';

    const settings = getSettings();
    for (const input of OWN_INPUTS) {
        const label = document.createElement('label');
        label.className = 'trueopen-provider-field';

        const title = document.createElement('span');
        title.className = 'trueopen-provider-label';
        title.textContent = input.label;

        const select = document.createElement('select');
        select.className = 'text_pole';
        for (const option of input.options) {
            select.add(new Option(option.label, option.value));
        }
        select.value = settings[input.key];
        select.addEventListener('change', () => {
            getSettings()[input.key] = select.value;
            SillyTavern.getContext().saveSettingsDebounced();
        });

        label.append(title, select);
        container.append(label);
    }

    slot.append(container);
}

/** Runs on "activate" and "enable". Safe to invoke multiple times. */
export function onActivate() {
    if (registration) {
        return;
    }

    const { customProviders, eventSource, eventTypes } = SillyTavern.getContext();
    if (!customProviders || customProviders.apiVersion !== 1) {
        console.warn(`${LOG_PREFIX} This SillyTavern version does not support Custom Providers (API v1). Upgrade to 1.20.0+ or use Custom (OpenAI-compatible).`);
        return;
    }

    try {
        registration = customProviders.register(PROVIDER_ID, {
            label: PROVIDER_LABEL,
            defaults: CONNECTION,
            models: MODELS,
            auth: AUTH,
            controls: CONTROLS,
            ...LINKS,
        });
    } catch (error) {
        console.error(`${LOG_PREFIX} Could not register provider:`, error);
        return;
    }

    eventSource.on(eventTypes.CHAT_COMPLETION_SETTINGS_READY, onRequestReady);
    eventSource.on(eventTypes.CUSTOM_CONNECTION_CHANGED, renderOwnInputs);
    eventSource.on(eventTypes.CHATCOMPLETION_SOURCE_CHANGED, renderOwnInputs);
    renderOwnInputs();
}

/** Runs on "disable", "delete", and "clean". Saved connections keep working without the extension. */
export function onDisable() {
    if (!registration) {
        return;
    }

    const { eventSource, eventTypes } = SillyTavern.getContext();
    eventSource.removeListener(eventTypes.CHAT_COMPLETION_SETTINGS_READY, onRequestReady);
    eventSource.removeListener(eventTypes.CUSTOM_CONNECTION_CHANGED, renderOwnInputs);
    eventSource.removeListener(eventTypes.CHATCOMPLETION_SOURCE_CHANGED, renderOwnInputs);
    registration.unregister();
    registration = null;
    document.getElementById('custom_provider_extension_settings')?.replaceChildren();
}
