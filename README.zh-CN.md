# WhatsApp CC Bridge

[English](README.md) · MIT · Node.js 22+ · Linux / macOS

把一个 WhatsApp 群接到共享的 Claude Code 会话。群友发 `/cc 今天讨论了什么？` 就能提问。默认只把匹配的提问交给 Claude，它看不到之前的普通聊天。你可以随时从终端或 Codex 调整监听规则。

**绑定前请先告知群成员并取得同意。** [Baileys](https://github.com/WhiskeySockets/Baileys) 是非官方客户端，个人号可能受限。扫码会授予设备账号访问权，单群过滤由本程序执行。匹配内容可能发给模型提供方，群内回复使用你的个人账号，所有成员可见。

## 安装

准备 Node.js 22+、npm、Bash。自动回复需要已登录且支持 `--restricted` 的 Claude Code。保留安装目录，启动器会引用它。

```sh
git clone https://github.com/lfkdsk/whatsapp-cc-bridge.git
cd whatsapp-cc-bridge
./install.sh
export PATH="$HOME/.local/bin:$PATH"
wa-cc-bridge pair
wa-cc-bridge serve
```

在私人终端用 WhatsApp「已关联设备」扫码。用本人手机在唯一目标群发送终端显示的完整绑定指令。成功后启动服务，每个系统用户只运行一个实例。另开终端设置规则。

```sh
~/.local/bin/wa-cc-bridge '接下来两小时只在有人 @ 我时回答'
~/.local/bin/wa-cc-bridge '平时只观察，每晚八点把摘要发到群里'
~/.local/bin/wa-cc-bridge status
~/.local/bin/wa-cc-bridge pause
~/.local/bin/wa-cc-bridge '只回应 /cc'
```

每次设置会替换整条规则，请检查返回结果。到期后自动暂停。除暂停外，`/cc` 始终能触发。@ 指你的个人账号。智能判断模式会把符合基本条件的群文字发给模型筛选。自然语言规则由独立的 Claude 调用解析。

## 三种模式

| 启动命令 | 行为 |
| --- | --- |
| `wa-cc-bridge serve` | 群成员共享一个 Claude 会话，串行回复，禁用内置工具 |
| `WA_ENGINE=manual wa-cc-bridge serve` | 通过 MCP 主动读取和回复，无自动回复和摘要 |
| `WA_ENGINE=channel wa-cc-bridge serve` | 实验性推送给接入的 Claude Code 会话 |

按需为可信客户端注册 MCP，重启客户端后使用。Codex 命令按用户注册，Claude 命令只注册到当前项目。

```sh
codex mcp add wa-cc -- "$HOME/.local/bin/wa-cc-bridge" mcp
claude mcp add --scope local wa-cc -- "$HOME/.local/bin/wa-cc-bridge" mcp
```

可以让客户端调用 list_groups 查看绑定别名和规则，watch 设置规则，unwatch 暂停，get_messages 读取最近匹配消息，send_message 公开发言。只使用 Codex 时选择 manual，让它给 watch 传结构化参数，例如 `{"rule":{"mode":"keywords","keywords":["发布"],"minutes":60}}`，无需 Claude。

### Claude Channels 实验接入

服务选择 channel 模式。在独立的低权限空项目中只注册以下入口。群消息会直接进入交互会话，请勿接入含敏感文件或其他高权限工具的项目。

```sh
claude mcp add --scope local wa-live -- "$HOME/.local/bin/wa-cc-bridge" channel
claude --tools "" --dangerously-load-development-channels server:wa-live
```

先阅读 [Claude 自定义频道预览说明](https://code.claude.com/docs/en/channels-reference) 和启动提示。频道只提供群回复工具，不转发权限审批。只有首个订阅者收到推送，离线不补发。当前已用模拟客户端验证协议，请先在测试群确认真实投递。

## 运维与隐私

Linux 可执行 `./install.sh --systemd`，绑定后执行 `systemctl --user enable --now wa-cc-bridge`，无需同时前台启动。可在 ~/.config/wa-cc-bridge.env 设置 WA_ENGINE 和 PATH，改完重启服务。退出登录后需保证用户服务继续运行。

- 只处理文字。群成员共享上下文，自动处理每分钟最多 8 次，队列上限 6。断线或超限可能漏消息。
- 上海时间定时总结。内存最多缓存 24 小时内的 120 条匹配消息，MCP 可取最近 30 条。暂停会清空缓存，模型会话记录另行保留。
- 同一系统用户下的进程可以操作本地套接字。不要公开二维码或 ~/.local/state/whatsapp-cc-bridge，其中包含设备密钥、绑定与运行状态。
- 停用时关闭前台进程或执行 `systemctl --user disable --now wa-cc-bridge`，并从手机解除设备关联。重新绑定前先停服，把状态目录移到私密备份位置。
- `npm test` 可离线运行模拟测试。[架构图和完整参数](README.md)。
