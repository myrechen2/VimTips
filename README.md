# VimTips

常驻后台的 Vim 速查面板。在终端里用 Vim 时按一下全局快捷键，面板弹出，输入「删除多行」或 `dG` 立刻看到答案，按 Esc 回到终端继续编辑。整个过程只用键盘。

- 支持 Windows 10/11、macOS 13 及以上
- 默认快捷键：Windows `Alt+V`（被占用时自动改用 `Alt+Shift+V`），macOS `⌃⌥V`（备选 `⌃⌥⇧V`）
- 界面和内容支持中文 / English，`Ctrl+L`（macOS `⌘L`）即时切换

> 当前状态：**v0.1.0 已发布，真机测试中**。需求与实现方案见 [docs/SPEC.md](docs/SPEC.md)，开发过程和已知问题见 [docs/DEVLOG.md](docs/DEVLOG.md)，模块划分见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 技术栈

Tauri 2（Rust 系统层）+ Svelte 5 + TypeScript + Vite。内容数据用 YAML 编写，构建时校验并转成 JSON。

## 从 GitHub 下载安装

到仓库的 [Releases](https://github.com/myrechen2/VimTips/releases) 页面，在最新版本的 Assets 里下载：

| 系统 | 文件 |
|---|---|
| Windows 10/11 | `VimTips_<版本>_x64-setup.exe` |
| macOS，Apple 芯片（M1 及以后） | `VimTips_<版本>_aarch64.dmg` |
| macOS，Intel 芯片 | `VimTips_<版本>_x64.dmg` |

不确定 Mac 是哪种芯片：点左上角苹果菜单 →「关于本机」，「芯片」一栏写 Apple M… 的就是 Apple 芯片，写 Intel 的就是 Intel。

安装包是在 GitHub Actions 上自动构建的，**没有签名**，第一次打开会被系统拦一下：

**macOS**

1. 打开 dmg，把 VimTips 拖进「应用程序」。
2. 双击打开，系统提示「无法验证开发者」或「已损坏」时，先点「完成」/「取消」。
3. 打开「系统设置 → 隐私与安全性」，拉到下面，在「已阻止使用 VimTips」旁边点「仍要打开」，输入密码确认。之后就能正常打开。
4. 如果提示「已损坏，无法打开」且第 3 步里没有「仍要打开」按钮，在「终端」执行下面这行去掉下载隔离标记，再双击打开：

   ```bash
   xattr -dr com.apple.quarantine /Applications/VimTips.app
   ```

**Windows**

双击安装包出现蓝色的「Windows 已保护你的电脑」（SmartScreen）时，点「更多信息」→「仍要运行」。

安装后程序只在托盘（macOS 菜单栏）显示图标。首次启动会弹出一次面板，提示快捷键并询问是否开机自启。

## 发布新版本（维护者）

`.github/workflows/release.yml` 在推送版本标签时自动构建 Windows 和 macOS（Apple 芯片、Intel 各一份）安装包并发布到 Releases：

1. 把 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 里的 `version` 改成同一个新版本号，提交并推送到 `main`。
2. 打标签并推送：`git tag v0.1.0 && git push origin v0.1.0`。
3. 在仓库的 Actions 页面等待 Release 工作流完成（约 15 到 25 分钟），Releases 页面就会出现安装包。

也可以在 Actions 页面手动运行 Release 工作流，这时生成的是草稿 Release，确认后再手动发布。

## 准备环境

两个平台都需要：

1. **Node.js 20 或以上**（自带 npm）：https://nodejs.org/
2. **Rust**（stable）：https://rustup.rs/ ，装完后终端里 `rustc --version` 能看到版本号即可。

### Windows 额外需要

- **Microsoft C++ 生成工具**：安装 [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)，勾选「使用 C++ 的桌面开发」。
- **WebView2**：Windows 10/11 一般已预装；没有的话装 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。

### macOS 额外需要

- **Xcode 命令行工具**：终端执行 `xcode-select --install`。

## 开发运行

```bash
git clone https://github.com/myrechen2/VimTips.git
cd VimTips
npm install
npm run tauri dev
```

第一次编译 Rust 依赖需要几分钟。启动后：

- 首次启动会弹出一次面板，提示当前快捷键并询问是否开机自启；之后程序只在托盘（macOS 菜单栏）显示图标。
- 在任意窗口按快捷键弹出面板，再按一次或按 Esc 隐藏。

只想调界面、不需要系统层时，可以直接 `npm run dev`，用浏览器打开 http://localhost:1420 （此时后端是 mock）。

## 打包

在哪个系统上打包就出哪个系统的安装包（Tauri 不支持从 Windows 交叉编译 Mac 版）：

```bash
npm run tauri build
```

产物位置：

| 平台 | 产物 |
|---|---|
| Windows | `src-tauri/target/release/bundle/nsis/VimTips_0.1.0_x64-setup.exe`（安装包）；也可以直接拷贝 `src-tauri/target/release/vimtips.exe` 作为免安装版 |
| macOS | `src-tauri/target/release/bundle/macos/VimTips.app`（拖进「应用程序」）和 `bundle/dmg/*.dmg` |

### 关于未签名提示

本项目只给自己用，不做代码签名（从 Releases 下载的安装包怎么打开，见上面「从 GitHub 下载安装」）：

- **macOS**：在自己的 Mac 上构建并运行，不会有安全提示（本机编译的 App 没有隔离属性）。打包时已自动做临时（ad-hoc）签名，Apple 芯片可以正常运行。只有从浏览器、AirDrop、聊天软件拿到的包才会被拦：macOS 15 起要到「系统设置 → 隐私与安全性」点「仍要打开」。
- **Windows**：本机构建运行无提示；从网上下载的安装包会出现 SmartScreen「Windows 已保护你的电脑」，点「更多信息 → 仍要运行」。

本工具的全局快捷键和焦点归还都不需要「辅助功能」或「输入监控」权限，所以每次重新构建后也不用重新授权。

## 测试与检查

```bash
npm run content   # 内容校验，失败即退出
npm run check     # 类型检查
npm test          # 单元测试（搜索、解析、内容包）
cd src-tauri && cargo test
```

## 使用

| 按键 | 作用 |
|---|---|
| 直接输入 | 搜索：中文 / 英文关键词，或按键如 `dG`、`3yy`、`:%s/a/b/g`；结果在搜索框下方弹出（像浏览器地址栏的联想） |
| ↑ ↓ / Ctrl+P Ctrl+N / Ctrl+K Ctrl+J | 上下选择（搜索框有字时在下拉里选，没字时在分类列表里选） |
| Enter | 打开详情（Esc、h 或 Backspace 返回；详情里 j/k 滚动、n/p 上一条/下一条、Tab 选相关条目、y 复制） |
| o（详情里） | 字母由来与记忆法（单独一页，区分「词源」和「记忆法」）；再按 a 看所有字母 |
| / （详情、公式里） | 回到搜索框 |
| Mod+Enter | 复制选中条目的按键 |
| Tab / Shift+Tab | 切换分类（下拉打开时为上下选择） |
| Mod+E | 收起 / 展开分类、列表和预览，只留搜索框（会记住；底栏最左边的按钮也可以） |
| Mod+0 … Mod+9 | 跳到第 n 个分类 |
| Mod+G | 组合公式（hjkl / 方向键选格子，Enter 打开对应命令） |
| Mod+B | Vim 键盘图：每个键的小写 / 大写功能按分类着色；点一下或直接按那个键弹出说明和常用例子（方向键移动，Enter 开关气泡，Esc 关闭） |
| Mod+O | 字母由来索引 |
| Mod+M | 锁定搜索模式（关键词 / 按键） |
| Mod+D | 收藏 / 取消收藏 |
| Mod+T | 钉住 / 取消钉住（钉住后切走不隐藏；顶部栏右侧的图钉按钮也可以） |
| Mod+L | 中英文切换 |
| Mod+, | 设置 |
| F1 | 快捷键帮助 |
| Esc | 分层退出：详情 → 列表 → 清空搜索框 → 隐藏面板 |

Mod 在 Windows 上是 Ctrl，在 macOS 上是 ⌘。

鼠标也能用：按住顶部栏空白处拖动窗口（弹出状态下拖过之后，下次就在拖到的位置弹出），拖窗口边缘调整大小（会记住）；详情、组合公式、键盘图等页面左上角有「返回」按钮；左栏「组合公式」「键盘图」两项点了会打开对应页面。

## 数据位置

Windows：`%APPDATA%\VimTips\`；macOS：`~/Library/Application Support/VimTips/`。里面有 `settings.json`（设置）、`favorites.json`（收藏）、`recent.json`（最近使用）、`user-entries.yaml`（自定义条目）。

## 文档

- [docs/SPEC.md](docs/SPEC.md)：需求与实现方案
- [docs/DEVLOG.md](docs/DEVLOG.md)：开发记录（需求确认、模块并行开发、合并问题、验收结果、已知问题）
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：架构与模块划分
- [CONTRIBUTING.md](CONTRIBUTING.md)：参与开发（分支、PR、提交前检查）
