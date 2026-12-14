// 设置页每一行的按键：←→ / h l 调整，Enter / 空格 切换或执行。
// 处理过的键会 preventDefault，全局分发看到后就不再处理（见 dispatch.ts）。
export interface SettingKeyHandlers {
  left?: () => void;
  right?: () => void;
  activate?: () => void;
}

export function settingKeys(node: HTMLElement, handlers: SettingKeyHandlers) {
  let h = handlers;
  const onkeydown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    // 只处理行本身获得焦点时的按键；行里的按钮自己处理 Enter / 空格
    if (e.target !== node && (e.key === 'Enter' || e.key === ' ')) return;
    let fn: (() => void) | undefined;
    if (e.key === 'ArrowLeft' || e.key === 'h') fn = h.left;
    else if (e.key === 'ArrowRight' || e.key === 'l') fn = h.right;
    else if (e.key === 'Enter' || e.key === ' ') fn = h.activate;
    if (!fn) return;
    e.preventDefault();
    fn();
  };
  node.addEventListener('keydown', onkeydown);
  return {
    update(next: SettingKeyHandlers) {
      h = next;
    },
    destroy() {
      node.removeEventListener('keydown', onkeydown);
    },
  };
}
