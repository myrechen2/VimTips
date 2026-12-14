// 中文输入法：组字期间 Enter、↑↓、Esc 交给输入法，不触发打开详情、移动选中项或隐藏面板。
import { app } from '../stores/app.svelte';

export function isComposing(e: KeyboardEvent): boolean {
  // keyCode 229 是部分浏览器在组字期间报告的值（WebView2 / WKWebView 都可能出现）
  return e.isComposing || app.composing || e.keyCode === 229;
}

/** 给搜索框挂 compositionstart / compositionend */
export function trackComposition(node: HTMLElement) {
  const start = () => (app.composing = true);
  // compositionend 之后同一轮的 keydown 仍可能带着回车，延后一帧再解除
  const end = () => requestAnimationFrame(() => (app.composing = false));
  node.addEventListener('compositionstart', start);
  node.addEventListener('compositionend', end);
  return {
    destroy() {
      node.removeEventListener('compositionstart', start);
      node.removeEventListener('compositionend', end);
    },
  };
}
