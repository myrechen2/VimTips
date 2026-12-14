// 快捷键显示与录入用的工具函数（与 src-tauri/src/hotkey.rs 的 display 保持一致）。

/** accelerator（如 Control+Alt+V）→ 给人看的写法（macOS：⌃⌥V；Windows：Ctrl+Alt+V） */
export function displayAccelerator(acc: string, mac: boolean): string {
  const parts = acc.split('+').map((p) => {
    const key = p.replace(/^Key(?=.$)/, '').replace(/^Digit(?=.$)/, '');
    const low = p.toLowerCase();
    if (mac) {
      if (low === 'control' || low === 'ctrl') return '⌃';
      if (low === 'alt' || low === 'option') return '⌥';
      if (low === 'shift') return '⇧';
      if (['super', 'cmd', 'command', 'commandorcontrol', 'cmdorctrl'].includes(low)) return '⌘';
      return key.toUpperCase();
    }
    if (['control', 'ctrl', 'commandorcontrol', 'cmdorctrl'].includes(low)) return 'Ctrl';
    if (low === 'alt' || low === 'option') return 'Alt';
    if (low === 'shift') return 'Shift';
    if (['super', 'cmd', 'command'].includes(low)) return 'Win';
    return key.length === 1 ? key.toUpperCase() : key;
  });
  return mac ? parts.join('') : parts.join('+');
}

/**
 * 键盘事件 → accelerator。只有修饰键时返回 null；没有修饰键时也返回 null（必须至少一个修饰键）。
 * 用 e.code（物理键位）而不是 e.key，避免 macOS 上 ⌥V 变成「√」。
 */
export function acceleratorFromEvent(e: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  if (!mods.length) return null;
  return [...mods, e.code].join('+');
}
