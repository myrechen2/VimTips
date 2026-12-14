// 键盘分发：所有快捷键在这里集中处理（方案文档「快捷键表」）。
// Mod 在 Windows 上是 Ctrl，在 macOS 上是 ⌘。
import { app } from '../stores/app.svelte';
import { favorites } from '../stores/userdata.svelte';
import { t } from '../lib/i18n.svelte';
import { isComposing } from './ime';

export function modKey(e: KeyboardEvent): boolean {
  return app.isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

function stop(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
}

/** 全局键（所有视图）。返回 true 表示已处理 */
function handleGlobal(e: KeyboardEvent): boolean {
  const mod = modKey(e);
  if (e.key === 'F1') {
    app.view = app.view === 'help' ? 'list' : 'help';
    return true;
  }
  if (mod && !e.shiftKey && !e.altKey) {
    switch (e.key.toLowerCase()) {
      case 't':
        app.togglePinned();
        return true;
      case 'l':
        app.toggleLocale();
        return true;
      case ',':
        app.view = 'settings';
        return true;
      case 'd': {
        const id = app.view === 'detail' ? app.detailId : app.current?.entry.id;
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

function handleList(e: KeyboardEvent): boolean {
  const mod = modKey(e);
  const ctrl = e.ctrlKey && !e.metaKey;
  const key = e.key;
  if (key === 'ArrowDown' || (ctrl && (key === 'n' || key === 'j'))) return app.move(1), true;
  if (key === 'ArrowUp' || (ctrl && (key === 'p' || key === 'k'))) return app.move(-1), true;
  if (key === 'PageDown') return app.move(10), true;
  if (key === 'PageUp') return app.move(-10), true;
  if (key === 'Tab') return app.moveCategory(e.shiftKey ? -1 : 1), true;
  if (key === 'Enter' && mod) {
    app.copyKeys().then((k) => k && app.showToast(t('status.copied', { keys: k })));
    return true;
  }
  if (key === 'Enter') return app.openDetail(), true;
  if (mod && /^[0-9]$/.test(key)) {
    const id = app.categoryIds[Number(key)];
    if (id) app.setCategory(id);
    return true;
  }
  if (mod && key.toLowerCase() === 'g') return (app.view = 'formula'), true;
  if (mod && key.toLowerCase() === 'm') {
    const cur = app.forcedMode ?? (app.output.mode === 'keys' ? 'keys' : 'keyword');
    app.forcedMode = cur === 'keys' ? 'keyword' : 'keys';
    return true;
  }
  return false;
}

function handleDetail(e: KeyboardEvent): boolean {
  const key = e.key;
  const scroller = document.querySelector<HTMLElement>('[data-detail-scroll]');
  if (key === 'j' || key === 'ArrowDown') return scroller?.scrollBy({ top: 60 }), true;
  if (key === 'k' || key === 'ArrowUp') return scroller?.scrollBy({ top: -60 }), true;
  if (key === 'h' || key === 'Backspace') return (app.view = 'list'), true;
  if (key === 'n' || key === 'p') {
    app.move(key === 'n' ? 1 : -1);
    if (app.current) app.openDetail(app.current.entry.id);
    return true;
  }
  if (key === 'y' || (modKey(e) && key.toLowerCase() === 'c')) {
    const entry = app.entry(app.detailId);
    if (entry) app.copyKeys({ entry, score: 0, via: 'keyword' }).then((k) => k && app.showToast(t('status.copied', { keys: k })));
    return true;
  }
  // Tab / Enter 在相关条目间切换并打开：交给按钮的默认焦点行为
  return false;
}

export function onKeydown(e: KeyboardEvent) {
  if (isComposing(e)) return;
  // 设置页里的快捷键录入框自己处理按键
  if ((e.target as HTMLElement | null)?.closest?.('[data-hotkey-recorder]')) return;
  let handled = handleGlobal(e);
  if (!handled && app.view === 'list') handled = handleList(e);
  else if (!handled && app.view === 'detail') handled = handleDetail(e);
  if (handled) stop(e);
}
