// Minimal Anthropic Messages API client that returns structured JSON via a tool call.
// Some models reject forced tool_choice, so we use "auto", tell the model to call the tool,
// and fall back to parsing JSON from a text reply.

export const SONNET = process.env['CLAUDE_MODEL_SMART'] ?? 'claude-sonnet-5-5';
export const HAIKU = process.env['CLAUDE_MODEL_FAST'] ?? 'claude-haiku-5-5';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

interface ResponseBlock { type: string; text?: string; input?: unknown; name?: string }

function jsonFromText(blocks: ResponseBlock[]): unknown | null {
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  if (!candidate) return null;
  try { return JSON.parse(candidate); } catch { return null; }
}

export async function claudeTool<T>(opts: {
  model: string;
  system: string;
  content: ContentBlock[];
  toolName: string;
  toolDescription: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const key = process.env['ANTHROPIC_API_KEY'];
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');

  const system = `${opts.system}\n\nRespond ONLY by calling the "${opts.toolName}" tool with your complete answer. Do not reply with plain text.`;
  let content = opts.content;
  let lastErr = '';

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${(process.env['ANTHROPIC_BASE_URL'] || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`, {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: opts.model,
        max_tokens: opts.maxTokens ?? 4096,
        system,
        tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.schema }],
        tool_choice: { type: 'auto' },
        messages: [{ role: 'user', content }],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const blocks = (data.content ?? []) as ResponseBlock[];
      const tool = blocks.find((b) => b.type === 'tool_use' && b.name === opts.toolName) ?? blocks.find((b) => b.type === 'tool_use');
      if (tool) return tool.input as T;
      const parsed = jsonFromText(blocks);
      if (parsed) return parsed as T;
      lastErr = 'Claude replied without structured output';
      content = [...opts.content, { type: 'text', text: `Call the ${opts.toolName} tool now with the full result.` }];
      continue;
    }
    lastErr = `${res.status} ${await res.text()}`;
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    break;
  }
  throw new Error(`Claude API error: ${lastErr.slice(0, 500)}`);
}
