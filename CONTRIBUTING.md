# 参与开发（多会话并行）

模块划分和接口见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 分支与 PR

- `main` 是可构建的主线，**不直接推送**。每个模块在自己的分支上开发，完成一个可验收的小阶段就开 PR 到 `main`。
- 分支命名：`<模块>/<主题>`，如 `system/hotkey-settings`、`content/delete-copy`、`search/keyparse`、`ui/formula-matrix`。
- 只改自己模块拥有的目录；需要改共享文件（`src/content/schema.ts`、`src/content/types.ts`、`scripts/build-content.ts`、`package.json`）或别的模块的接口时，在 PR 描述里单独写一节「接口变更」。
- PR 合并前必须通过下面的检查。

## 提交前检查

```bash
npm run content        # 内容校验（失败即退出码 1）
npm run check          # svelte-check 类型检查
npm test               # Vitest：搜索、解析、内容包
cd src-tauri && cargo check && cargo test   # Rust
```

每个 PR 也会在 GitHub Actions 上自动跑同样的检查（`.github/workflows/ci.yml`）。

在 Linux 上做 `cargo check` 需要先装 WebKitGTK 等依赖（见 Tauri 文档的 Linux 前置条件）；只改前端或内容的模块可以跳过 Rust 检查。

## 内容编写约定（模块 B）

- 一个分类一个文件：`content/entries/<分类>.yaml` + `content/locales/{zh-CN,en}/<分类>.yaml`。条目可以属于多个分类，但只写在一个文件里。
- 条目 id 形如 `分类.名称`，全局唯一，用小写字母和连字符。
- 中英文文字都要写 `title` 和 `summary`；`keywords` 写用户可能搜的说法（「删除多行」「删一行」）。
- 字母由来分清 `etymology`（有据可查的词源）和 `mnemonic`（帮助记忆的联想），查不到可靠来源的一律标 `mnemonic`。
- 文字原创，教程网站只作核对参考，不复制其文字；每条内容在 Vim 9 默认配置下实测。

## 验收

验收会话按方案文档「里程碑与验收标准」逐条核对：跑上面的检查、读 diff、在 Windows / macOS 上按清单手测（需要用户本机），结果写在 PR 评论里。
