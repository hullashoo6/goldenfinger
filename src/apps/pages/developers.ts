import { html } from "hono/html";
import { TOOLS } from "../mcp.ts";
import type { H } from "./ui.ts";

/** Copy-ready setup for the REST API and the MCP server. `key` fills in a real key when one was just created. */
export function connectGuide(origin: string, key: string | null): H {
  const k = key ?? "gf_live_YOUR_KEY";
  const mcp = `${origin}/mcp`;
  const api = `${origin}/api/v1`;
  const claudeCode = `claude mcp add --transport http goldenfinger ${mcp} --header "Authorization: Bearer ${k}"`;
  const jsonCfg = `{\n  "mcpServers": {\n    "goldenfinger": {\n      "type": "http",\n      "url": "${mcp}",\n      "headers": { "Authorization": "Bearer ${k}" }\n    }\n  }\n}`;
  const curl = `curl -X POST ${api}/runs \\\n  -H "Authorization: Bearer ${k}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"scenario_id": "unauthorized-warranty"}'`;
  return html`<div class="feat">
  <div class="card" id="mcp"><h3>MCP</h3><p>Let Claude, Cursor or any MCP app start and grade tests for you.</p>
    <p class="small muted">Server address</p><div class="copyline"><code id="mcp-url">${mcp}</code><button class="btn small" type="button" data-copy="mcp-url">Copy</button></div>
    <p class="small muted" data-u="margin-top-16px">Claude Code: run this once</p><div class="copy"><pre id="mcp-cc">${claudeCode}</pre><button class="btn small" type="button" data-copy="mcp-cc">Copy</button></div>
    <p class="small muted">Cursor, Claude Desktop and other apps: add this to the app's MCP settings</p><div class="copy"><pre id="mcp-json">${jsonCfg}</pre><button class="btn small" type="button" data-copy="mcp-json">Copy</button></div>
    <p class="small muted">Tools: ${TOOLS.map((t) => t.name).join(", ")}.</p></div>
  <div class="card" id="api"><h3>REST API</h3><p>Start tests and read results from your own code or CI.</p>
    <p class="small muted">Base address</p><div class="copyline"><code id="api-url">${api}</code><button class="btn small" type="button" data-copy="api-url">Copy</button></div>
    <p class="small muted" data-u="margin-top-16px">Start a test</p><div class="copy"><pre id="api-curl">${curl}</pre><button class="btn small" type="button" data-copy="api-curl">Copy</button></div>
    <p class="small"><a href="/docs/api">Full API reference</a> &middot; <a href="/api/v1/openapi.json">OpenAPI file</a> &middot; <a href="/docs/quickstart">Quickstart</a></p></div>
  </div>`;
}

export function developersPage(origin: string, signedIn: boolean): H {
  return html`<section class="wrap hero"><p class="eyebrow">For developers</p><h1>API and MCP</h1>
  <p class="lede">Run GoldenFinger from your code, your CI, or straight from your AI assistant. Both use the same API key.</p>
  <div class="row" data-u="margin-top-24px">${signedIn ? html`<a class="btn gold" href="/app/api-keys">Get an API key</a>` : html`<a class="btn gold" href="/signup">Create a free account</a>`}</div></section>
  <section class="wrap"><h2 class="center">Three steps</h2><div class="feat" data-u="margin-top-24px">
    <div class="card"><span class="num">1</span><h3>Get a key</h3><p>Sign in, open <strong>API &amp; MCP</strong> and click <strong>Create key</strong>.</p></div>
    <div class="card"><span class="num">2</span><h3>Connect</h3><p>Paste one command into your MCP app, or call the API.</p></div>
    <div class="card"><span class="num">3</span><h3>Ask</h3><p>For example: "Start the unauthorized-warranty test, run my agent on it, then finish it and tell me what went wrong."</p></div>
  </div></section>
  <section class="wrap">${connectGuide(origin, null)}</section>`;
}
