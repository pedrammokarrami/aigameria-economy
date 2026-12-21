/**
 * Provider adapter for any OpenAI-compatible chat-completions endpoint.
 *
 * The economy service only rewrites a deterministic ledger answer when a model
 * provider is configured with `ECONOMY_MODEL_BASE_URL` and `ECONOMY_MODEL`.
 * Without them the Frontier Guide answers from the ledger, deterministically.
 */

export function hasProvider(provider) {
  return Boolean(provider && provider.model && provider.baseUrl);
}

function endpoint(baseUrl) {
  const trimmed = String(baseUrl).replace(/\/+$/, '');
  return trimmed.endsWith('/chat/completions') ? trimmed : `${trimmed}/chat/completions`;
}

export class ProviderError extends Error {
  constructor(message, { retryable = true, status = 0 } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.retryable = retryable;
    this.status = status;
  }
}

export async function complete({ provider, system, user, maxTokens = 400, timeoutMs = 60000 }) {
  if (!hasProvider(provider)) throw new ProviderError('No model provider is configured.', { retryable: false });
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`;
  let answer;
  try {
    answer = await fetch(endpoint(provider.baseUrl), {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model: provider.model,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: String(system || '') },
          { role: 'user', content: String(user || '') },
        ],
      }),
    });
  } catch (error) {
    const timedOut = error && error.name === 'TimeoutError';
    throw new ProviderError(timedOut ? 'The model provider did not answer in time.' : String((error && error.message) || 'The model provider could not be reached.'), { retryable: true });
  }
  if (!answer.ok) {
    throw new ProviderError(`The model provider answered ${answer.status}.`, { retryable: answer.status === 429 || answer.status >= 500, status: answer.status });
  }
  let body;
  try {
    body = await answer.json();
  } catch (error) {
    throw new ProviderError(`Provider JSON did not parse: ${error.message}`, { retryable: false });
  }
  const choice = body && Array.isArray(body.choices) ? body.choices[0] : null;
  const text = String((choice && choice.message && choice.message.content) || '').trim();
  if (!text) throw new ProviderError('The model answered with no text.', { retryable: false });
  return { text, usage: body && body.usage ? body.usage : null };
}
