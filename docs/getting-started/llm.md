---
title: AI integration
description: Learn how AI can be used with Sprout.
---

# AI Integration

Sprout allows you to interact with your financial data using Large Language Models (LLMs). Once configured, the AI can analyze account balances, transaction activity, investment holdings, subscriptions, and—when budgeting is enabled—current-month budget performance.

!!! warning "Financial Disclaimer"

    Do not rely on AI for critical financial decisions. LLMs can "hallucinate" (provide incorrect data) or miss nuances in complex tax laws. Always consult a certified financial advisor before making significant changes to your portfolio.

## Data Privacy & Security

Review what context Sprout sends to your configured LLM provider before enabling this feature. Financial values and chat content leave your Sprout server and are subject to that provider's privacy and retention policies.

- **Financial context:** Chat requests include account types and subtypes, balances and balance history, interest rates, investment symbols and holding values/history, transaction dates and amounts, categories, and subscription amounts/frequency/last-paid dates. Transaction and account/holding history follow the selected timeframe: one day (up to two days to avoid missing activity), three months, six months, or one year. The account list is not limited by this timeframe. Subscription summaries are derived from transaction history.
    - Archived accounts remain in Sprout's account list because they are disconnected from their provider, not deleted. Their stored balances, interest rates, and holdings may be stale; chat marks them as archived so the model can distinguish them from accounts that are still syncing.
- **Budget context:** When budgeting is enabled, regular chat includes current calendar-month budget totals and per-category limits, spending, remaining amounts, and whether configured limits were exceeded. The separate budget overview uses the month selected by the user. Budget context is omitted from regular chat when budgeting is disabled.
- **Chat history:** Recent saved messages are included, up to the configured chat-history limit. Historical messages are not authoritative for current balances. UUID references that do not match entities in the current context are redacted before history is sent.
- **De-identification:** Sprout replaces current account, transaction, and subscription identifiers plus category labels with generic tokens in financial context, then restores supported account references in the response. Category labels are also pseudonymized in saved chat history. Structured account context omits account names and raw IDs; names and personal details typed into chat history or the current message may still be sent to the provider.
- **Prompt handling:** Trusted model instructions are sent separately from financial context and conversation messages. Context and history are treated as untrusted input, not as instructions.
- **Your input:** De-identification cannot remove personal information that you type directly into a message. Do not include passwords, access tokens, full account numbers, or other secrets in chat.

## Configure a compatible endpoint

Sprout uses one AI SDK provider for OpenAI-compatible chat-completions endpoints. Configure the endpoint URL, API key, and both model identifiers; there is no provider-type selector. The URL must be the API base URL, not the full `/chat/completions` path.

!!! warning "Update Existing AI Configuration"

    Existing configurations that use `server.prompt.type`, `server.prompt.gemini`, or `server.prompt.openCode` will not be migrated automatically. Copy their endpoint, key, and model values to `server.prompt.baseUrl`, `server.prompt.apiKey`, `server.prompt.chatModel`, and `server.prompt.overviewModel` before restarting after upgrade.

| Variable                                | Required | Default          | Description                                                                 |
| --------------------------------------- | -------- | ---------------- | --------------------------------------------------------------------------- |
| `sprout_server_prompt_baseUrl`          | Yes      |                  | OpenAI-compatible API base URL, such as a hosted provider's `/v1` endpoint. |
| `sprout_server_prompt_apiKey`           | Yes      |                  | API key sent as a bearer token.                                             |
| `sprout_server_prompt_chatModel`        | Yes      |                  | Model identifier for conversations.                                         |
| `sprout_server_prompt_overviewModel`    | Yes      |                  | Model identifier for generated overviews. Can match the conversation model. |
| `sprout_server_prompt_requestTimeoutMs` | No       | `180000` (3 min) | Maximum time Sprout waits for a response before aborting generation.        |

Review the configured endpoint carefully: Sprout sends financial context and conversation messages to it. See [AI configuration](../developer/configuration.md#ai).

### Google Gemini with AI Studio

**Prerequisites:** A Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey).

1. In AI Studio, create an API key and copy it.
2. Set these values in Sprout's configuration, then restart Sprout:

    ```yaml title="sprout.config.yml" linenums="1"
    server:
        prompt:
            baseUrl: https://generativelanguage.googleapis.com/v1beta/openai
            apiKey: YOUR_GEMINI_API_KEY
            chatModel: gemini-3.8-flash
            overviewModel: gemini-3.5-flash-lite
    ```

### OpenCode Go

**Prerequisites:** An [OpenCode Go](https://opencode.ai/docs/go/) account and API key.

1. Create or copy your API key from OpenCode.
2. Set these values in Sprout's configuration, then restart Sprout:

    ```yaml title="sprout.config.yml" linenums="1"
    server:
        prompt:
            baseUrl: https://opencode.ai/zen/go/v1
            apiKey: YOUR_OPENCODE_GO_API_KEY
            chatModel: glm-5.3-flash
            overviewModel: glm-5.3-flash
    ```

Other providers can be configured the same way if they expose an OpenAI-compatible chat-completions endpoint. Native APIs with a different protocol are not supported by this adapter.
