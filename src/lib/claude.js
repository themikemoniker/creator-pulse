// Headless Claude Code on the logged-in plan. No tools, MCP servers, settings or CLAUDE.md:
// the input is untrusted text, and every extra costs tokens.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

export function ask({ system, prompt, schema, model = process.env.PULSE_MODEL ?? 'haiku' }) {
  const args = ['-p', '--model', model, '--system-prompt', system, '--tools', '', '--strict-mcp-config', '--setting-sources', '',
    '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json', '--json-schema', JSON.stringify(schema)];
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY; // would bill the API instead of the plan
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd: tmpdir(), env, timeout: 300_000 });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      try {
        const r = JSON.parse(out);
        if (r.is_error || !r.structured_output) throw new Error(r.result || r.subtype);
        const u = r.usage;
        resolve({
          data: r.structured_output,
          tokens: u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens + u.output_tokens,
        });
      } catch (e) {
        reject(new Error(`claude failed (exit ${code}): ${(err || e.message).slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}
