# WhatsApp CC Bridge

[中文说明](README.zh-CN.md) · MIT · Node.js 22+ · Linux / macOS

Connect one WhatsApp group to a shared Claude Code conversation. Anyone in that group can ask `/cc What did we decide?`. Change the watch rule from your terminal or an MCP client such as Codex. No browser or public HTTP endpoint is required.

**Before pairing** — [Baileys](https://github.com/WhiskeySockets/Baileys) is an unofficial client. Account restrictions are possible. Pairing grants linked-device access to your account. The single-group filter runs in this app. Get participants' consent before sending messages to a model. Replies are public in the group and appear under your account.

```mermaid
flowchart LR
  G[Bound group] <-->|Baileys| B[Filter and watch rule]
  B -->|default| C[Shared Claude session]
  C --> B
  B -->|optional push| H[Claude Channel]
  H -->|send_message| B
  M[Codex or Claude MCP] <-->|Unix socket| B
```

## Start

Install Node 22+, npm, Bash and a signed-in Claude Code CLI supporting `--restricted` for automatic replies. For MCP-only operation use manual mode below. Keep the checkout in place. The installer writes a launcher in ~/.local/bin.

```sh
git clone https://github.com/lfkdsk/whatsapp-cc-bridge.git
cd whatsapp-cc-bridge
./install.sh
export PATH="$HOME/.local/bin:$PATH"
wa-cc-bridge pair
wa-cc-bridge serve
```

In a private terminal scan the QR using WhatsApp → Linked devices. From your own phone send the exact temporary `/cc bind …` line in the intended group. Pairing exits after success. Start only one server per OS user. Run the following in a second terminal.

```sh
~/.local/bin/wa-cc-bridge status
~/.local/bin/wa-cc-bridge 'Reply to mentions for the next 30 minutes'
~/.local/bin/wa-cc-bridge pause
~/.local/bin/wa-cc-bridge 'Only answer /cc questions'
```

Rules replace the previous rule. Check the returned mode. Except when paused, explicit `/cc` questions always match. Mentions refer to your personal account. Natural-language rule parsing uses a separate Claude invocation.

## Choose one delivery mode

| WA_ENGINE | Incoming matches | Requirements |
| --- | --- | --- |
| claude (default) | Serialized turns in one shared session with built-in tools disabled | Claude Code in PATH |
| manual | Read recent matches and reply through MCP on demand | Any MCP client |
| channel | Push live events to one attached Claude session | Experimental Claude Channels |

Set the variable on the server, e.g. `WA_ENGINE=manual wa-cc-bridge serve`. Manual mode has no automatic replies or summaries. It works without Claude if you use structured rules.

### MCP for Codex or Claude Code

Register only with trusted clients. Codex registration is user-wide. The Claude example is scoped to the current project.

```sh
codex mcp add wa-cc -- "$HOME/.local/bin/wa-cc-bridge" mcp
claude mcp add --scope local wa-cc -- "$HOME/.local/bin/wa-cc-bridge" mcp
```

Restart the client. Ask it to call `list_groups` for the bound alias and current rule, `watch` to replace the rule, `unwatch` to pause, `get_messages` to read recent matches or `send_message` to publish text. Example arguments for `watch`:

```json
{"rule":{"mode":"keywords","keywords":["release","blocker"],"minutes":60}}
```

Modes include prefix, mention, keywords, all, observe, smart and off. Observe collects matches for summaries. Smart sends all eligible text to the model for selection. Optional fields include instruction, minutes (0 means indefinite) and daily (HH:MM Asia/Shanghai). Expiry pauses handling. See [Codex MCP](https://developers.openai.com/codex/mcp/).

### Experimental Claude Channel

Start the server with `WA_ENGINE=channel`. In a separate empty project with no sensitive files or other MCP integrations, register only the channel. Use a dedicated low-privilege environment. Untrusted group text enters the interactive session. The bridge exposes only send_message here and never relays permission requests. Other tools enabled in the client remain a risk.

```sh
claude mcp add --scope local wa-live -- "$HOME/.local/bin/wa-cc-bridge" channel
claude --tools "" --dangerously-load-development-channels server:wa-live
```

Review the [custom channel preview requirements](https://code.claude.com/docs/en/channels-reference) and startup prompts. Only the first connected subscriber gets events. Disconnected events are not replayed. Push was tested using a simulated MCP client. Verify delivery in a consenting test group before relying on it.

## Operations

On Linux run `./install.sh --systemd`, pair if needed, then `systemctl --user enable --now wa-cc-bridge` instead of running serve in the foreground. Set WA_ENGINE or a custom PATH in ~/.config/wa-cc-bridge.env and restart the unit. Check `systemctl --user status wa-cc-bridge`. For operation after logout, user services must stay running.

- Only plain text and extended text are routed. Group turns share context across members. Automatic handling is capped at 8 turns/minute and 6 queued jobs. Messages may be dropped during outages or bursts.
- Up to 120 matching messages are cached in memory for up to 24 hours. MCP returns the last 30. Pause clears this cache. Model transcripts and provider retention are separate.
- Keep ~/.local/state/whatsapp-cc-bridge private. It contains device keys, binding and session state. Any process under the same OS user can control the socket. Never share QR codes, state or private logs.
- To disconnect, stop the foreground server or run `systemctl --user disable --now wa-cc-bridge` and unlink the device on your phone. For a fresh pairing, move the stopped service's state directory to a private backup first.
- Run `npm ci --ignore-scripts && npm test` for offline router and MCP tests after dependency installation. No WhatsApp account is required for tests.
