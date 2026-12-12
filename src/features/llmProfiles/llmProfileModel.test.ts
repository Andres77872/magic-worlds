import { expect, it } from 'vitest'
import { parseProviderOptions } from './llmProfileModel'

// Every field magic-worlds-api refuses in a profile's provider props
// (RESERVED_PROVIDER_OPTIONS in src/models/llm_execution.py): the graph, the
// profile's own settings or the transport owns them.
const SERVER_RESERVED = ['model', 'messages', 'stream', 'stream_options', 'tools', 'tool_choice', 'functions',
    'function_call', 'top_k', 'thinking', 'output_config', 'max_output_tokens', 'parallel_tool_calls', 'response_format',
    'json_mode', 'json_output', 'max_tokens', 'max_completion_tokens', 'temperature', 'top_p', 'reasoning_effort',
    'reasoning', 'n', 'user', 'engine', 'endpoint', 'api_key', 'private_key', 'base_url', 'headers', 'extra_headers',
    'extra_body', 'callback', 'fallback', 'timeout', 'organization', 'project', 'private_transport', 'private_limits',
    'custom_provider', 'openai_adapter', 'input', 'instructions', 'previous_response_id', 'conversation', 'include',
    'text', 'stream_usage', 'retries', 'credential_binding', 'request_credentials', 'credentials', 'config', 'extra_data']

it.each(SERVER_RESERVED)('refuses the server-reserved provider prop %s before it is sent', key => {
    expect(parseProviderOptions(JSON.stringify({ [key]: 1 }))).toEqual({ ok: false, issue: { code: 'reserved', key } })
})

it('keeps a provider prop the server accepts', () => {
    expect(parseProviderOptions('{"seed": 7}')).toEqual({ ok: true, value: { seed: 7 } })
})
