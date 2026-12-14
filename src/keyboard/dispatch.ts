// 键盘分发：所有快捷键在这里集中处理（方案文档「快捷键表」）。
// Mod 在 Windows 上是 Ctrl，在 macOS 上是 ⌘。
// 顺序：输入法组字 → 已被控件处理（defaultPrevented）→ 全局键 → 当前视图的键。
import { app } from '../stores/app.svelte';
import { favorites } from '../stores/userdata.svelte';
import { t } from '../lib/i18n.svelte';
import { isComposing } from './ime';
import { gridMoveFromKey, moveInGrid, moveInList } from './grid';
import { originIndex } from '../stores/origins';
import { findKey, moveKeymap } from '../stores/keymap';

export function modKey(e: KeyboardEvent): boolean {
  return app.isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

/** 没有任何修饰键（Shift 除外） */
const plain = (e: KeyboardEvent) => !e.ctrlKey && !e.metaKey && !e.altKey;

function stop(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
}

function copied(k: string | undefined) {
  if (k) app.showToast(t('status.copied', { keys: k }));
}

/** 当前视图下「选中的条目」：收藏、复制等全局操作的对象 */
function focusedEntryId(): string | undefined {
  if (app.view === 'detail' || app.view === 'origin') return app.detailId ?? undefined;
  if (app.view === 'list') return app.suggestOpen || !app.collapsed ? app.active?.entry.id : undefined;
  return undefined;
}

/** 全局键（所有视图）。返回 true 表示已处理 */
function handleGlobal(e: KeyboardEvent): boolean {
  if (e.key === 'F1') return app.toggleView('help'), true;
  if (modKey(e) && !e.shiftKey && !e.altKey) {
    switch (e.key.toLowerCase()) {
      case 't':
        app.togglePinned();
        return true;
      case 'l':
        app.toggleLocale();
        return true;
      case ',':
        app.toggleView('settings');
        return true;
      case 'g':
        app.toggleView('formula');
        return true;
      case 'o':
        app.toggleView('origins');
        return true;
      case 'b':
        app.toggleView('keymap');
        return true;
      case '0': case '1': case '2': case '3': case '4':
      case '5': case '6': case '7': case '8': case '9': {
        // 直接跳到第 n 个分类（任何视图都可用，回到列表）
        const id = app.categoryIds[Number(e.key)];
        if (id) app.setCategory(id);
        return true;
      }
      case 'd': {
        const id = focusedEntryId();
        if (id) app.showToast(t(favorites.toggle(id) ? 'status.favorited' : 'status.unfavorited'));
        return true;
      }
    }
  }
  if (e.key === 'Escape') {
    app.escape();
    return true;
  }
  return false;
}

/** 列表视图。搜索框有字时键盘操作搜索下拉；没字时操作主区域（收起时主区域不可见，不响应） */
function handleList(e: KeyboardEvent): boolean {
  const mod = modKey(e);
  const ctrl = e.ctrlKey && !e.metaKey && !e.altKey;
  const key = e.key;
  if (mod && key.toLowerCase() === 'e' && !e.shiftKey && !e.altKey) return app.toggleCollapsed(), true;
  if (mod && key.toLowerCase() === 'm' && !e.shiftKey) {
    const cur = app.forcedMode ?? (app.output.mode === 'keys' ? 'keys' : 'keyword');
    app.forcedMode = cur === 'keys' ? 'keyword' : 'keys';
    const label = t(app.forcedMode === 'keys' ? 'search.modeKeys' : 'search.modeKeyword');
    app.showToast(t('search.lockedTo', { mode: label, mod: app.isMac ? '⌘' : 'Ctrl' }));
    return true;
  }

  const down = key === 'ArrowDown' || (ctrl && (key === 'n' || key === 'j'));
  const up = key === 'ArrowUp' || (ctrl && (key === 'p' || key === 'k'));
  const tab = key === 'Tab' && !mod && !e.altKey;

  if (app.suggestOpen) {
    if (down) return app.moveSuggest(1), true;
    if (up) return app.moveSuggest(-1), true;
    if (key === 'PageDown') return app.moveSuggest(pageSize('[data-suggest]')), true;
    if (key === 'PageUp') return app.moveSuggest(-pageSize('[data-suggest]')), true;
    if (tab) return app.cycleSuggest(e.shiftKey ? -1 : 1), true;
  } else if (app.query.trim() && (down || up)) {
    // 下拉被点掉了：↑↓ 重新展开（和浏览器地址栏一样）
    app.suggestDismissed = false;
    return true;
  } else if (!app.collapsed) {
    if (down) return app.move(1), true;
    if (up) return app.move(-1), true;
    if (key === 'PageDown') return app.move(pageSize('[data-results]')), true;
    if (key === 'PageUp') return app.move(-pageSize('[data-results]')), true;
    if (tab) return app.moveCategory(e.shiftKey ? -1 : 1), true;
  } else if (down || up || tab || key === 'PageDown' || key === 'PageUp') {
    return true;
  }

  // 收起且下拉没展开时，主区域看不见，Enter 不打开看不见的条目
  const actionable = app.suggestOpen || !app.collapsed;
  if (key === 'Enter' && mod) return actionable && app.copyKeys().then(copied), true;
  if (key === 'Enter' && plain(e)) return actionable && app.openDetail(), true;
  // 焦点不在搜索框时（比如点了一下结果），直接打字也回到搜索框
  const input = document.querySelector<HTMLInputElement>('[data-search-input]');
  if (input && document.activeElement !== input && plain(e) && (key.length === 1 || key === 'Backspace')) input.focus();
  return false;
}

/** 结果列表一页有几行 */
function pageSize(selector: string): number {
  const box = document.querySelector<HTMLElement>(selector);
  const row = box?.querySelector<HTMLElement>('li');
  if (!box || !row || !row.offsetHeight) return 10;
  return Math.max(1, Math.floor(box.clientHeight / row.offsetHeight) - 1);
}

/** 可滚动视图通用：j/k ↑↓ 滚动，空格 / PageDown 翻页，g / G 到顶 / 到底 */
function handleScroll(e: KeyboardEvent): boolean {
  const el = document.querySelector<HTMLElement>('[data-scroll]');
  if (!el || !plain(e)) return false;
  const line = 48;
  const page = Math.max(line, el.clientHeight - line);
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      el.scrollBy({ top: line });
      return true;
    case 'k':
    case 'ArrowUp':
      el.scrollBy({ top: -line });
      return true;
    case ' ':
    case 'PageDown':
      el.scrollBy({ top: e.shiftKey ? -page : page });
      return true;
    case 'PageUp':
      el.scrollBy({ top: -page });
      return true;
    case 'g':
    case 'Home':
      el.scrollTo({ top: 0 });
      return true;
    case 'G':
    case 'End':
      el.scrollTo({ top: el.scrollHeight });
      return true;
  }
  return false;
}

/** 返回上一层：h / Backspace（Esc 在全局处理） */
function isBackKey(e: KeyboardEvent) {
  return plain(e) && (e.key === 'h' || e.key === 'Backspace' || e.key === 'ArrowLeft');
}

/** `/`：回到列表并聚焦搜索框 */
function isSearchKey(e: KeyboardEvent) {
  return plain(e) && e.key === '/';
}

function gotoSearch() {
  app.toList();
  requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('vimtips:focus-search')));
}

function hasTextSelection() {
  return !!window.getSelection()?.toString();
}

/** 详情视图 */
function handleDetail(e: KeyboardEvent): boolean {
  const key = e.key;
  const entry = app.detail;
  if (key === 'Tab' && !modKey(e) && !e.altKey) return app.cycleRelated(e.shiftKey ? -1 : 1), true;
  if (key === 'Enter' && plain(e)) {
    if (app.relatedFocus >= 0) app.openFocusedRelated();
    return true;
  }
  if (isBackKey(e)) return app.back(), true;
  if (isSearchKey(e)) return gotoSearch(), true;
  if (plain(e) && (key === 'n' || key === 'p')) return app.stepDetail(key === 'n' ? 1 : -1), true;
  if (plain(e) && key === 'o') return app.open('origin'), true;
  if ((plain(e) && key === 'y') || (modKey(e) && key.toLowerCase() === 'c' && !hasTextSelection())) {
    if (entry) app.copyKeys({ entry, score: 0, via: 'keyword' }).then(copied);
    return true;
  }
  return handleScroll(e);
}

/** 单条命令的字母由来页 */
function handleOrigin(e: KeyboardEvent): boolean {
  if (isBackKey(e)) return app.back(), true;
  if (isSearchKey(e)) return gotoSearch(), true;
  if (plain(e) && e.key === 'a') return app.open('origins'), true;
  return handleScroll(e);
}

/** 字母由来索引：所有命令的字母由来，j/k 选择，Enter 打开对应命令 */
function handleOrigins(e: KeyboardEvent): boolean {
  if (!app.bundle) return false;
  const list = originIndex(app.bundle);
  const n = list.length;
  if (isBackKey(e)) return app.back(), true;
  if (isSearchKey(e)) return gotoSearch(), true;
  if (!plain(e)) return false;
  const k = e.key;
  if (k === 'j' || k === 'ArrowDown') return (app.originsSelected = moveInList(app.originsSelected, 1, n)), true;
  if (k === 'k' || k === 'ArrowUp') return (app.originsSelected = moveInList(app.originsSelected, -1, n)), true;
  if (k === 'PageDown' || k === ' ') return (app.originsSelected = moveInList(app.originsSelected, 10, n)), true;
  if (k === 'PageUp') return (app.originsSelected = moveInList(app.originsSelected, -10, n)), true;
  if (k === 'g' || k === 'Home') return (app.originsSelected = 0), true;
  if (k === 'G' || k === 'End') return (app.originsSelected = Math.max(0, n - 1)), true;
  if (k === 'Enter') {
    const item = list[app.originsSelected];
    if (item) app.openDetail(item.entryId);
    return true;
  }
  return false;
}

/** 组合公式矩阵：方向键 / hjkl 移动，Enter 打开对应条目 */
function handleFormula(e: KeyboardEvent, cols: number, rows: number): boolean {
  if (isSearchKey(e)) return gotoSearch(), true;
  if (plain(e) && e.key === 'Backspace') return app.back(), true;
  const mv = gridMoveFromKey(e);
  if (mv) {
    const p = moveInGrid({ row: app.formulaRow, col: app.formulaCol }, mv, rows, cols);
    app.formulaRow = p.row;
    app.formulaCol = p.col;
    return true;
  }
  if (e.key === 'Enter' && plain(e)) {
    if (app.openFormulaCell() === 'search') gotoSearch();
    return true;
  }
  return false;
}

/**
 * 键盘图：方向键移动（↑↓ 依次经过上半格、下半格），Enter / 空格 打开或关闭气泡，
 * 直接按某个键（含 Shift）跳到那个键并打开气泡。hjkl 也是要查的键，所以这里不用作移动。
 */
function handleKeymap(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const dirs: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const dir = dirs[e.key] ?? (e.key === 'Tab' ? (e.shiftKey ? 'left' : 'right') : undefined);
  if (dir) {
    app.selectKey(moveKeymap(app.keymapPos, dir), app.keymapOpen);
    return true;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    app.keymapOpen = !app.keymapOpen;
    return true;
  }
  if (e.key === 'Backspace') return app.back(), true;
  if (e.key.length === 1) {
    const pos = findKey(e.key);
    if (pos) app.selectKey(pos, true);
    return true;
  }
  return false;
}

/** 设置页：↑↓ / j k 在设置项之间移动；←→、Enter、空格由每一行自己处理 */
function handleSettings(e: KeyboardEvent): boolean {
  if (!plain(e)) return false;
  const rows = [...document.querySelectorAll<HTMLElement>('[data-setting-row]')];
  if (!rows.length) return false;
  const cur = rows.findIndex((r) => r.contains(document.activeElement));
  const go = (i: number) => {
    const row = rows[Math.max(0, Math.min(rows.length - 1, i))];
    const target = row.hasAttribute('data-focus-inner') ? (row.querySelector<HTMLElement>('button, input, [tabindex]') ?? row) : row;
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
  };
  switch (e.key) {
    case 'ArrowDown':
    case 'j':
      go(cur + 1);
      return true;
    case 'ArrowUp':
    case 'k':
      go(cur < 0 ? 0 : cur - 1);
      return true;
    case 'Home':
    case 'g':
      go(0);
      return true;
    case 'End':
    case 'G':
      go(rows.length - 1);
      return true;
    case 'Backspace':
      app.back();
      return true;
  }
  return false;
}

/** 帮助页 */
function handleHelp(e: KeyboardEvent): boolean {
  if (isBackKey(e)) return app.back(), true;
  return handleScroll(e);
}

export function onKeydown(e: KeyboardEvent) {
  if (isComposing(e)) return;
  // 控件已经处理过的键（设置项的 ←→ / Enter、快捷键录入框）
  if (e.defaultPrevented) return;
  // 快捷键录入中：所有按键交给录入框
  if ((e.target as HTMLElement | null)?.closest?.('[data-hotkey-recorder].recording')) return;
  let handled = handleGlobal(e);
  if (!handled) {
    switch (app.view) {
      case 'list':
        handled = handleList(e);
        break;
      case 'detail':
        handled = handleDetail(e);
        break;
      case 'origin':
        handled = handleOrigin(e);
        break;
      case 'origins':
        handled = handleOrigins(e);
        break;
      case 'formula': {
        const m = app.bundle?.formula.matrix;
        handled = m ? handleFormula(e, m.ranges.length, m.operators.length) : false;
        break;
      }
      case 'keymap':
        handled = handleKeymap(e);
        break;
      case 'settings':
        handled = handleSettings(e);
        break;
      case 'help':
        handled = handleHelp(e);
        break;
    }
  }
  if (handled) stop(e);
}
