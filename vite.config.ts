import { defineConfig, loadEnv } from 'vite';

/**
 * Only the dev server uses the plugin below (`apply: 'serve'`): the built game contains none of it.
 * `/__assistant` lets the owner's developer panel ask Claude for help. The API key (ANTHROPIC_API_KEY in .env.local, which is git-ignored)
 * stays in this Node process; the page never sees it. Only the typed request and a short description of the game state are sent.
 */
const MODEL = 'claude-sonnet-5-5';
const ACT = {
  name: 'act', description: 'Answer the owner, and carry out requests in the game.',
  input_schema: {
    type: 'object', required: ['say'],
    properties: {
      say: { type: 'string', description: 'What the fire guardian says to the owner: plain words, short, friendly.' },
      mood: { type: 'string', enum: ['calm', 'happy', 'worried', 'sad', 'angry'], description: 'The guardian\'s mood while it says this.' },
      commands: { type: 'array', items: { type: 'string' }, description: 'Short plain-English commands from the vocabulary, done in order, e.g. "go to edo", "rain", "stage 3".' },
    },
  },
};

export default defineConfig(({ mode }) => {
  const key = loadEnv(mode, process.cwd(), '').ANTHROPIC_API_KEY ?? '';
  return {
    plugins: [{
      name: 'dev-assistant', apply: 'serve',
      configureServer(server) {
        server.middlewares.use('/__assistant', (req, res) => {
          const send = (code: number, body: unknown): void => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
          if (req.method === 'GET') return send(200, { enabled: !!key });
          if (req.method !== 'POST' || !key) return send(404, { error: 'not available' });
          let raw = ''; req.on('data', (c) => { raw += c; if (raw.length > 60000) req.destroy(); });
          req.on('end', async () => {
            try {
              const { system, messages } = JSON.parse(raw) as { system: string; messages: { role: 'user' | 'assistant'; content: string }[] };
              const r = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
                body: JSON.stringify({ model: MODEL, max_tokens: 700, system: String(system).slice(0, 12000), messages: messages.slice(-14), tools: [ACT], tool_choice: { type: 'tool', name: 'act' } }),
              });
              const j = await r.json() as { content?: { type: string; input?: unknown }[]; error?: { message?: string } };
              if (!r.ok) return send(502, { error: j.error?.message ?? `status ${r.status}` });
              const use = j.content?.find((b) => b.type === 'tool_use');
              send(use ? 200 : 502, use?.input ?? { error: 'no answer' });
            } catch (e) { send(500, { error: e instanceof Error ? e.message : 'failed' }); }
          });
        });
      },
    }],
    base: '/Time-Travel/',
    // the hidden /dev/ edition (claude-kit/scripts/build-site.mjs sets VITE_DEV_EDITION=1 and DEV_PASSHASH); in every other build these are false and empty
    define: { __DEV_EDITION__: JSON.stringify(process.env.VITE_DEV_EDITION === '1'), __DEV_PASSHASH__: JSON.stringify(process.env.VITE_DEV_EDITION === '1' ? (process.env.DEV_PASSHASH ?? '') : '') },
  };
});