# TrueOpen.AI for SillyTavern

Adds **TrueOpen.AI** to SillyTavern's Chat Completion sources under **Custom Providers**, pre-configured for `https://llm.trueopen.ai/v1` with automatic `/v1/models` discovery and preserved open-weight sampling parameters (`min_p`, `top_k`, `repetition_penalty`).

Built on SillyTavern's official Custom Providers API (v1) for SillyTavern 1.20.0+.

## Requirements

- SillyTavern **1.20.0** or newer.
- A TrueOpen.AI API key from <https://platform.trueopen.ai>.

## Install

1. Open SillyTavern and go to **Extensions -> Install Extension**.
2. Paste `https://github.com/TrueOpen/sillytavern-trueopen` and confirm.
3. Reload SillyTavern if prompted.

For local development, copy or clone this directory into SillyTavern's `public/scripts/extensions/third-party/sillytavern-trueopen/` folder.

## Connect

1. Open **API Connections** (plug icon) and set **API** to **Chat Completion**.
2. Under **Chat Completion Source**, select **TrueOpen.AI** inside the **Custom Providers** group.
3. Paste your TrueOpen.AI API key (or choose a saved key).
4. Click **Connect**. SillyTavern fetches active models from `https://llm.trueopen.ai/v1/models`.
5. Choose a model (default suggestion: `huihui-ai/huihui-qwen3.8-27b-abliterated`).

## Settings

| Setting | Behavior |
| --- | --- |
| **Reasoning / Thinking Mode** | `Model default` sends no override; `Enabled` sets `chat_template_kwargs.enable_thinking = true`; `Disabled` sets `chat_template_kwargs.enable_thinking = false`. |

## Sampling & Compatibility Notes

- **Open-weight samplers preserved**: `min_p`, `top_k`, and `repetition_penalty` are exposed in the sampler UI and forwarded cleanly through Additional Parameters when active, without overwriting parameters you add yourself, written as YAML or JSON.
- **vLLM normalization**: If a preset sets `top_p` to `0` (used by some SillyTavern presets to mean disabled) or sends an empty `stop: []` array, the extension drops those fields before sending so vLLM does not reject the request with HTTP 400.
- **Reasoning display**: Streaming `reasoning` (vLLM 0.31.0) and `reasoning_content` chunks are supported by SillyTavern's Chat Completion reasoning parser.
- **Privacy**: TrueOpen.AI runs bare-metal Zero Data Retention (ZDR) inference; prompts and completions are never logged or retained.

- **Connection Profiles**: requests that other extensions send through a Connection Profile do not pass through this extension, so the adjustments above do not apply to them.

## Cost, account and data

- TrueOpen.AI makes this extension and runs the paid service it connects to. The extension is free; requests are billed to your TrueOpen balance at the prices on <https://platform.trueopen.ai/pricing>.
- Nothing is sent until you connect with your own API key. From then on, SillyTavern sends each prompt (your messages, the character card and other context you enabled) and the sampling settings to `https://llm.trueopen.ai/v1`.
- SillyTavern stores the API key. The extension never reads it, and it has no tracking.

## Manual Fallback (SillyTavern < 1.20.0)

If you are on an older SillyTavern release without Custom Providers API v1:

1. Set **Chat Completion Source** to **Custom (OpenAI-compatible)**.
2. Set **Custom Endpoint (Base URL)** to `https://llm.trueopen.ai/v1`.
3. Enter your TrueOpen.AI API key, click **Connect**, and select `huihui-ai/huihui-qwen3.8-27b-abliterated`.
4. Ensure `top_p` is strictly greater than `0` (e.g. `0.95` or `1.0`).

## Support

- Documentation: <https://platform.trueopen.ai/guides>
- Platform & API Keys: <https://platform.trueopen.ai>
- SillyTavern core issues belong in the [SillyTavern issue tracker](https://github.com/SillyTavern/SillyTavern/issues).

## License

AGPL-3.0 (matching SillyTavern's official `Extension-ProviderExample` template).
