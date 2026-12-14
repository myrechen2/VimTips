// 前后端接口（Tauri command / event）。前端只通过这个文件和 Rust 通信。
// 完整清单见 docs/ARCHITECTURE.md「IPC 接口」。
// 在普通浏览器里（npm run dev 不带 Tauri）自动使用 mock，方便调界面。
import type { Locale } from '../content/types';

export interface Bounds { x: number; y: number; width: number; height: number }

/** 与 src-tauri/src/settings.rs 的 Settings 一致（camelCase） */
export interface Settings {
  hotkey: string | null;
  language: Locale | null;
  autostartAsked: boolean;
  popupPosition: 'center' | 'last';
  popupWidth: number;
  popupHeight: number;
  lastPopup: Bounds | null;
  pinnedBounds: Bounds | null;
  compact: boolean;
  /** 列表视图收起主区域（分类、列表、预览），只留搜索框和底栏 */
  collapsed: boolean;
  pinnedOpacity: number;
  theme: 'system' | 'light' | 'dark';
  fontSize: number;
  showAdvanced: boolean;
  recentEnabled: boolean;
}

export interface HotkeyError { kind: 'invalid' | 'already' | 'failed'; message: string }
export interface HotkeyAttempt { accelerator: string; source: 'custom' | 'default' | 'fallback'; error: HotkeyError | null }
export interface HotkeyStatus { active: string | null; attempts: HotkeyAttempt[]; default: string; fallback: string }
export interface HotkeyCheck { valid: boolean; knownConflict: string | null; error: HotkeyError | null }

export interface Bootstrap {
  settings: Settings;
  locale: Locale;
  platform: 'windows' | 'macos' | 'linux' | string;
  hotkey: HotkeyStatus;
  pinned: boolean;
  firstRun: boolean;
  autostart: boolean;
  dataDir: string;
  version: string;
}

export interface UserEntriesFile { path: string; content: string | null }

/** Rust → 前端的事件 */
export interface BackendEvents {
  'panel-shown': { pinned: boolean; firstRun: boolean };
  'hotkey-test-hit': null;
  'open-view': 'settings' | 'about';
  'pinned-changed': boolean;
  'language-changed': Locale;
  'autostart-changed': boolean;
  /** 弹出状态下拖边缘改了面板大小（逻辑像素） */
  'popup-size-changed': { width: number; height: number };
}

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(cmd, args);
  }
  return mock(cmd, args) as T;
}

export async function on<K extends keyof BackendEvents>(event: K, handler: (payload: BackendEvents[K]) => void): Promise<() => void> {
  if (isTauri) {
    const { listen } = await import('@tauri-apps/api/event');
    return listen<BackendEvents[K]>(event, (e) => handler(e.payload));
  }
  const fn = (e: Event) => handler((e as CustomEvent).detail);
  window.addEventListener(`mock:${event}`, fn);
  return () => window.removeEventListener(`mock:${event}`, fn);
}

export const backend = {
  getSettings: () => call<Bootstrap>('get_settings'),
  saveSettings: (settings: Settings) => call<Settings>('save_settings', { settings }),
  finishFirstRun: () => call<void>('finish_first_run'),
  /** accelerator 为 null 表示恢复平台默认；失败时 reject 一个 HotkeyError（已自动回滚） */
  setHotkey: (accelerator: string | null) => call<HotkeyStatus>('set_hotkey', { accelerator }),
  checkHotkey: (accelerator: string) => call<HotkeyCheck>('check_hotkey', { accelerator }),
  /** 开始实测，返回秒数；期间按下快捷键会收到 hotkey-test-hit */
  testHotkey: () => call<number>('test_hotkey'),
  getHotkeyStatus: () => call<HotkeyStatus>('get_hotkey_status'),
  setPinned: (pinned: boolean) => call<void>('set_pinned', { pinned }),
  setCompact: (compact: boolean) => call<void>('set_compact', { compact }),
  /** 收起时按内容设置窗口高度（逻辑像素）；null 恢复正常高度 */
  fitHeight: (height: number | null) => call<void>('fit_height', { height }),
  restorePreviousFocus: () => call<void>('restore_previous_focus'),
  hidePanel: () => call<void>('hide_panel'),
  setLanguage: (locale: Locale) => call<void>('set_language', { locale }),
  setAutostart: (enabled: boolean) => call<boolean>('set_autostart', { enabled }),
  loadData: <T>(name: 'favorites' | 'recent') => call<T | null>('load_data', { name }),
  saveData: (name: 'favorites' | 'recent', value: unknown) => call<void>('save_data', { name, value }),
  openUserEntriesFile: () => call<string>('open_user_entries_file'),
  loadUserEntries: () => call<UserEntriesFile>('load_user_entries'),
  quit: () => call<void>('quit_app'),
};

/** 窗口被拖动（位置变化）时回调；浏览器 mock 里不会触发 */
export async function onWindowMoved(handler: () => void): Promise<() => void> {
  if (!isTauri) return () => {};
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  return getCurrentWindow().onMoved(() => handler());
}

// ---------- 浏览器 mock ----------
const mockState = {
  settings: {
    hotkey: null, language: null, autostartAsked: false, popupPosition: 'center', popupWidth: 760, popupHeight: 520,
    lastPopup: null, pinnedBounds: null, compact: false, collapsed: false, pinnedOpacity: 1, theme: 'system', fontSize: 14,
    showAdvanced: true, recentEnabled: true,
  } as Settings,
  pinned: false,
};

function emitMock<K extends keyof BackendEvents>(event: K, detail: BackendEvents[K]) {
  window.dispatchEvent(new CustomEvent(`mock:${event}`, { detail }));
}

function mock(cmd: string, args: Record<string, unknown> = {}): unknown {
  const hotkey: HotkeyStatus = { active: 'Alt+V', attempts: [], default: 'Alt+V', fallback: 'Alt+Shift+V' };
  switch (cmd) {
    case 'get_settings':
      return {
        settings: mockState.settings,
        locale: (mockState.settings.language ?? (navigator.language.startsWith('zh') ? 'zh-CN' : 'en')) as Locale,
        platform: /Mac/.test(navigator.platform) ? 'macos' : 'windows',
        hotkey, pinned: mockState.pinned, firstRun: new URLSearchParams(location.search).has('firstRun'),
        autostart: false, dataDir: '(browser mock)', version: 'dev',
      } satisfies Bootstrap;
    case 'save_settings':
      mockState.settings = { ...(args.settings as Settings) };
      return mockState.settings;
    case 'set_pinned':
      mockState.pinned = Boolean(args.pinned);
      emitMock('pinned-changed', mockState.pinned);
      return;
    case 'set_language':
      mockState.settings.language = args.locale as Locale;
      emitMock('language-changed', args.locale as Locale);
      return;
    case 'set_hotkey':
      return { ...hotkey, active: (args.accelerator as string) ?? 'Alt+V' };
    case 'check_hotkey':
      return { valid: true, knownConflict: null, error: null } satisfies HotkeyCheck;
    case 'test_hotkey':
      return 10;
    case 'get_hotkey_status':
      return hotkey;
    case 'fit_height':
      return;
    case 'set_autostart':
      return Boolean(args.enabled);
    case 'load_data': {
      const v = localStorage.getItem(`vimtips:${args.name}`);
      return v ? JSON.parse(v) : null;
    }
    case 'save_data':
      localStorage.setItem(`vimtips:${args.name}`, JSON.stringify(args.value));
      return;
    case 'load_user_entries':
      return { path: '(browser mock)', content: localStorage.getItem('vimtips:user-entries') } satisfies UserEntriesFile;
    default:
      console.info('[mock backend]', cmd, args);
      return undefined;
  }
}
