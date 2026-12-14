# VimTips 架构与模块划分

完整需求与设计见方案文档 [SPEC.md](SPEC.md)，开发过程见 [DEVLOG.md](DEVLOG.md)。本文说明代码怎么分模块、每个模块拥有哪些目录、模块之间靠什么接口连接，方便多人（多个会话）并行开发。

## 总体

- **Rust（`src-tauri/`）只管系统层**：全局快捷键、托盘、窗口弹出 / 隐藏 / 钉住、焦点归还、开机自启、配置读写。
- **搜索、解析、渲染全部在前端（`src/`）**，用 Svelte 5 + TypeScript。
- **内容数据（`content/`）用 YAML 编写**，构建时由 `scripts/build-content.ts` 校验并合并成 `src/generated/content-<语言>.json`，随前端打包。

```
content/*.yaml ──build-content.ts──▶ src/generated/content-<语言>.json
                                          │
                                          ▼
        src/search/ (search())  ◀── src/stores/app.svelte.ts ──▶ src/views/*
                                          │
                                   src/lib/backend.ts（IPC）
                                          │
                                          ▼
                                   src-tauri/src/*（系统层）
```

## 模块与目录归属

| 模块 | 负责目录 / 文件 | 对外接口（改动需同步其他模块） | 对应里程碑 |
|---|---|---|---|
| **A. 系统层（Rust）** | `src-tauri/**`、`src/lib/backend.ts`、`src/lib/hotkey.ts`、`src/components/HotkeyRecorder.svelte` | IPC 命令和事件（见下表），`Settings` 结构 | M1、M3 的快捷键设置 / 开机自启、M4 安装包 |
| **B. 内容数据** | `content/**`（条目、文字、语法词典的文字、同义词、组合公式文字） | 数据结构 `src/content/schema.ts`（与 C、D 共同维护） | M2 内容（约 150 条）→ 最终约 250 条 |
| **C. 搜索与反查** | `src/search/**`、`content/grammar.yaml` 的结构、`tests/keyparse.test.ts`、`tests/exparse.test.ts`、`tests/keyword.test.ts`、`tests/search.test.ts`、`tests/detect.test.ts`、`tests/normalize.test.ts` | `search(query, ctx): SearchOutput`（`src/search/index.ts`）、类型 `src/search/types.ts` | M2 关键词搜索、M3 按键反查与命令行解析 |
| **D. 前端界面** | `src/App.svelte`、`src/views/**`、`src/components/**`（HotkeyRecorder 除外）、`src/keyboard/**`、`src/stores/**`、`src/lib/i18n.svelte.ts`、`src/lib/markdown.ts`、`src/locales/**`、`src/styles.css`、`src/content/load.ts`、`tests/ui.test.ts`、`tests/keymap.test.ts` | `app` store（`src/stores/app.svelte.ts`）、`ui.json` 的键名 | M2 列表 / 详情 / 国际化 / 输入法、M3 组合公式矩阵与设置页、M4 收藏 / 最近 / 自定义条目 |
| **共享（改动需在 PR 里说明）** | `src/content/schema.ts`、`src/content/types.ts`、`scripts/build-content.ts`、`package.json`、`docs/**` | — | — |

说明：
- 键盘图（`KeymapView.svelte`）的数据分两处：`src/stores/keymap.ts` 是与语言无关的部分（键盘布局、每个键的分类、后接参数、例子按键、相关条目 id），`src/locales/<语言>/keymap.json` 是文字（键上的短标签、说明、记忆法、例子说明），键名就是按键字符。`tests/keymap.test.ts` 检查两边一致、相关条目存在。
- `src/locales/<语言>/ui.json` 由 D 维护，但 Rust 托盘菜单也读取其中 `tray.*`、`notify.*`、`language.name` 这几组键（构建时 `include_str!` 嵌入），改这几组键名要通知 A。
- `content/grammar.yaml` 的**结构**由 C 决定（解析器要用），**含义文字**（`content/locales/*/grammar.yaml`）由 B 和 C 一起补。
- 验收（检查）会话只读代码、跑检查、按方案文档的验收清单逐条核对，不直接改代码，问题以 PR 评论或 issue 形式反馈。

## 模块之间的接口

### 内容包（B → C、D）

`src/content/types.ts` 中的 `ContentBundle`：`categories`、`entries`、`grammar`、`synonyms`、`formula`。条目结构：

- 语言无关部分：`content/entries/<分类>.yaml`，字段见 `entrySchema`（id、categories、mode、level、keys、variants、related、grammar）。
- 文字：`content/locales/<语言>/<分类>.yaml`，按条目 id 组织，字段见 `entryTextSchema`（title、summary、keywords、variants、examples、origin、details、pitfalls）。
- 按键模板占位符：`{n}` 次数、`{char}` 单个字符、`{reg}` 寄存器、`{mark}` 标记、`{pattern}` `{text}` `{file}` `{cmd}` `{motion}` 任意文本、`{a}` `{b}` `{c}` 行号、`{option}` 选项名。
- 构建校验（`npm run content`）失败即构建失败：id 重复、related / ref 不存在、缺 title / summary、变体缺文字、示例按键与条目不符、语法词典缺文字。

### 搜索（C → D）

```ts
search(query: string, ctx: SearchContext): SearchOutput
// SearchContext: { bundle, favorites, recent, forcedMode?, hideAdvanced? }
// SearchOutput:  { mode: 'keyword' | 'keys' | 'both', parse?: KeyParse, results: SearchResult[] }
```

- `KeyParse.units[].chips[]` 是解析卡片里的小块，`kind: 'unknown'` 显示为红色「未识别」。
- `SearchResult.variantId` + `values` 用于预览里高亮变体（如「删除3行」高亮 `3dd`）。
- `KeyParse.units[]` 还带 `source`（这条命令的原始按键）、`open`（进入插入模式后输入了文字但没按 Esc）、`grammar`（操作符 + 范围），供搜索内部使用，UI 可以忽略。
- 按键反查的结果分数：整体精确匹配 100、多条命令时逐条精确匹配 80、语法匹配（条目 `grammar` 字段与解析出的操作符 + 范围相同）70、精确匹配条目的相关条目 30。
- 语法词典的结构（`content/grammar.yaml` 开头有字段说明）：普通模式条目可带 `enters`（执行后进入的模式），另有 `insert` 一节放插入模式按键；命令行条目可带 `range`（默认范围）、`arg`（参数类型）、`bang`（允许 `!`）；选项条目带 `type`。

### IPC 接口（A ↔ D）

前端只通过 `src/lib/backend.ts` 调用，类型在该文件里。浏览器里（不带 Tauri）自动使用 mock。

| Command | 参数 | 返回 | 说明 |
|---|---|---|---|
| `get_settings` | — | `Bootstrap` | 设置、实际语言、平台、快捷键状态、是否钉住、是否首次启动、开机自启、数据目录、版本 |
| `save_settings` | `settings` | `Settings` | 保存可改设置（不覆盖快捷键、语言、窗口位置） |
| `finish_first_run` | — | — | 首次启动提示已看过 |
| `set_hotkey` | `accelerator \| null` | `HotkeyStatus` 或 `HotkeyError` | 先注销旧组合再注册新组合，失败自动回滚；null 恢复默认 |
| `check_hotkey` | `accelerator` | `HotkeyCheck` | 写法是否有效、是否命中已知冲突、试注册是否成功 |
| `test_hotkey` | — | 秒数 | 开始 10 秒实测，期间按下快捷键收到 `hotkey-test-hit` |
| `get_hotkey_status` | — | `HotkeyStatus` | 当前生效组合与每一步尝试的结果 |
| `set_pinned` | `pinned` | — | 钉住 / 取消钉住 |
| `set_compact` | `compact` | — | 钉住时的紧凑模式（宽 420） |
| `fit_height` | `height \| null` | — | 收起主区域时按内容设置窗口高度（逻辑像素），高度固定、只能改宽度；null 恢复正常高度 |
| `restore_previous_focus` | — | — | 焦点还给弹出前的窗口，面板保持显示 |
| `hide_panel` | — | — | 隐藏面板并归还焦点 |
| `set_language` | `locale` | — | 切换语言，重建托盘菜单 |
| `set_autostart` | `enabled` | `bool` | 开机自启（带 `--hidden` 启动） |
| `load_data` / `save_data` | `name: 'favorites' \| 'recent'`（+ `value`） | JSON | 收藏、最近使用 |
| `open_user_entries_file` | — | 路径 | 用系统默认程序打开 `user-entries.yaml`（不存在时写入模板） |
| `load_user_entries` | — | `{ path, content }` | 读取原文；解析校验在前端做（为了报行号） |
| `quit_app` | — | — | 退出 |

| 事件（Rust → 前端） | 载荷 | 说明 |
|---|---|---|
| `panel-shown` | `{ pinned, firstRun }` | 面板弹出，前端聚焦并全选搜索框 |
| `hotkey-test-hit` | — | 实测期间收到快捷键 |
| `open-view` | `'settings' \| 'about'` | 托盘菜单要求打开某个视图 |
| `pinned-changed` | `bool` | 钉住状态变化（托盘或快捷键触发） |
| `language-changed` | `locale` | 托盘切换了语言 |
| `autostart-changed` | `bool` | 托盘切换了开机自启 |
| `popup-size-changed` | `{ width, height }` | 弹出状态下拖边缘改了面板大小，前端更新设置页显示 |

窗口大小与位置（`src-tauri/src/window.rs`）：任何状态下都可拖动（顶部栏 `data-tauri-drag-region="deep"`）和拖边缘改大小，范围 480×320 到 1600×1200（`settings.rs` 的常量；钉住紧凑模式最窄 420）。弹出状态下改的大小记为 `popupWidth` / `popupHeight`，钉住状态记在 `pinnedBounds`。弹出状态下拖动过窗口，前端把「弹出位置」改为 `last`。

## 数据文件位置

Windows：`%APPDATA%\VimTips\`；macOS：`~/Library/Application Support/VimTips/`。内含 `settings.json`、`favorites.json`、`recent.json`、`user-entries.yaml`。

（实现说明：方案文档技术选型里写的是 tauri-plugin-store；为了把文件放在上面这个固定目录、并且保持纯 JSON 可手改，系统层直接用 serde_json 读写，效果相同。）
