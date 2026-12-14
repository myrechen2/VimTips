// 应用状态（Svelte 5 runes）。各视图只读写这里，不直接调用搜索或后端。
import { backend, on, type Bootstrap, type Settings } from '../lib/backend';
import { i18n, t } from '../lib/i18n.svelte';
import { loadBundle, mergeUserEntries, parseUserEntries, type UserEntriesResult } from '../content/load';
import type { ContentBundle, Entry, Locale } from '../content/types';
import { search } from '../search';
import type { SearchOutput, SearchResult } from '../search/types';
import { fill } from '../lib/format';
import { buildMatrix, type FormulaCell } from './formula';
import { favorites, recent } from './userdata.svelte';
import { keyAt, type KeymapPos } from './keymap';

export type View = 'list' | 'detail' | 'origin' | 'origins' | 'formula' | 'keymap' | 'settings' | 'help' | 'welcome';
/** 左栏顶部固定的三项 + 组合公式 + 键盘图（后两项打开单独的页面）；之后是内容分类 id；有自定义条目时最后加一项「自定义」 */
export const FIXED_CATEGORIES = ['all', 'favorites', 'recent', 'formula', 'keymap'] as const;
/** 左栏里点了会打开单独页面、而不是筛选列表的项 */
const PAGE_CATEGORIES: Partial<Record<string, View>> = { formula: 'formula', keymap: 'keymap' };
export const CUSTOM_CATEGORY = 'custom';

class AppStore {
  ready = $state(false);
  boot = $state<Bootstrap | null>(null);
  settings = $state<Settings | null>(null);
  /** 内置内容包（当前语言） */
  baseBundle = $state<ContentBundle | null>(null);
  view = $state<View>('list');
  /** 视图栈：Esc / h 逐层返回 */
  history = $state<View[]>([]);
  query = $state('');
  category = $state<string>('all');
  /** 主区域（分类下的列表）的选中项 */
  selected = $state(0);
  /** 搜索下拉的选中项 */
  suggestIndex = $state(0);
  /** 用户点了下拉以外的地方，暂时收起下拉；再打字、点搜索框或按 ↑↓ 时重新展开 */
  suggestDismissed = $state(false);
  pinned = $state(false);
  forcedMode = $state<'keyword' | 'keys' | undefined>(undefined);
  /** 输入法组字中：Enter / ↑↓ / Esc 交给输入法 */
  composing = $state(false);
  toast = $state<{ text: string; tone: 'ok' | 'warn' | 'error' } | null>(null);
  /** 详情页正在看的条目 */
  detailId = $state<string | null>(null);
  /** 从列表打开详情时的结果顺序快照，n / p 按它走 */
  detailList = $state<string[]>([]);
  /** 详情页里 Tab 选中的相关条目序号（-1 表示没有） */
  relatedFocus = $state(-1);
  /** 组合公式矩阵的光标 */
  formulaRow = $state(0);
  formulaCol = $state(0);
  /** 字母由来索引里的选中项 */
  originsSelected = $state(0);
  /** 键盘图：光标所在的键（默认在 d 上），以及气泡是否打开 */
  keymapPos = $state<KeymapPos>({ row: 2, col: 2, upper: false });
  keymapOpen = $state(false);
  /** user-entries.yaml 原文与路径 */
  userText = $state<string | null>(null);
  userPath = $state<string>('');
  /**
   * 「全部」顶部显示的最近使用：只在切换分类、清空搜索框、面板弹出时刷新，
   * 避免打开详情 / 复制按键后列表在光标下重新排序（n / p 也依赖稳定的顺序）
   */
  recentTop = $state<string[]>([]);

  get platform() {
    return this.boot?.platform ?? 'windows';
  }
  get isMac() {
    return this.platform === 'macos';
  }
  get locale(): Locale {
    return i18n.locale;
  }

  /** 自定义条目解析结果（随语言重新取文字） */
  userResult = $derived.by<UserEntriesResult>(() =>
    parseUserEntries(this.userText, i18n.locale, this.baseBundle?.entries.map((e) => e.id) ?? []),
  );

  /** 内置 + 自定义条目 */
  bundle = $derived.by<ContentBundle | null>(() => (this.baseBundle ? mergeUserEntries(this.baseBundle, this.userResult.entries) : null));

  entryMap = $derived.by(() => new Map((this.bundle?.entries ?? []).map((e) => [e.id, e])));

  /** 钉住且开启紧凑模式时只显示搜索框和结果列表 */
  compact = $derived(this.pinned && !!this.settings?.compact);

  /** 列表视图收起主区域，只留搜索框（和下拉）、底栏 */
  collapsed = $derived(!!this.settings?.collapsed);

  hideAdvanced = $derived(this.settings ? !this.settings.showAdvanced : false);

  /** 左栏分类 id 列表（含固定项） */
  categoryIds = $derived.by(() => [
    ...FIXED_CATEGORIES,
    ...(this.bundle?.categories.map((c) => c.id) ?? []),
    ...(this.userResult.entries.length ? [CUSTOM_CATEGORY] : []),
  ]);

  output = $derived.by<SearchOutput>(() => {
    if (!this.bundle) return { mode: 'keyword', results: [] };
    return search(this.query, {
      bundle: this.bundle,
      favorites: new Set(favorites.ids),
      recent: recent.ids,
      forcedMode: this.forcedMode,
      hideAdvanced: this.hideAdvanced,
    });
  });

  /** 搜索下拉：搜索框有字时显示，与主区域的分类无关（收起、展开时行为一致） */
  suggestOpen = $derived(this.view === 'list' && !!this.query.trim() && !this.suggestDismissed);

  /** 下拉里的结果：全部分类，最多 50 条 */
  suggestions = $derived.by<SearchResult[]>(() => (this.query.trim() ? this.output.results.slice(0, 50) : []));

  currentSuggestion = $derived.by<SearchResult | undefined>(() =>
    this.suggestions.length ? this.suggestions[Math.max(0, Math.min(this.suggestIndex, this.suggestions.length - 1))] : undefined,
  );

  /** 主区域中栏：当前分类下的条目，不受搜索框影响（搜索结果在下拉里） */
  results = $derived.by<SearchResult[]>(() => {
    const b = this.bundle;
    if (!b) return [];
    const inCategory = (e: Entry) => {
      switch (this.category) {
        case 'all':
        case 'formula':
        case 'keymap':
          return true;
        case 'favorites':
          return favorites.ids.includes(e.id);
        case 'recent':
          return recent.ids.includes(e.id);
        case CUSTOM_CATEGORY:
          return !!e.user;
        default:
          return e.categories.includes(this.category);
      }
    };
    const byId = this.entryMap;
    const visible = (e: Entry | undefined): e is Entry => !!e && !(this.hideAdvanced && e.level === 'advanced');
    const wrap = (e: Entry): SearchResult => ({ entry: e, score: 0, via: 'keyword' });
    if (this.category === 'favorites') return favorites.ids.map((id) => byId.get(id)).filter(visible).map(wrap);
    if (this.category === 'recent') return recent.ids.map((id) => byId.get(id)).filter(visible).map(wrap);
    const list = b.entries.filter((e) => visible(e) && inCategory(e));
    if (this.category === 'all' && this.settings?.recentEnabled !== false) {
      // 搜索框为空时，「全部」先显示最近使用的 5 条
      const top = this.recentTop.map((id) => byId.get(id)).filter(visible);
      const topIds = new Set(top.map((e) => e.id));
      return [...top, ...list.filter((e) => !topIds.has(e.id))].map(wrap);
    }
    return list.map(wrap);
  });

  current = $derived.by<SearchResult | undefined>(() =>
    this.results.length ? this.results[Math.max(0, Math.min(this.selected, this.results.length - 1))] : undefined,
  );

  /** 列表视图里键盘操作的对象：下拉展开时是下拉的选中项，否则是主区域的选中项 */
  active = $derived.by<SearchResult | undefined>(() => (this.suggestOpen ? this.currentSuggestion : this.current));

  /** 详情页正在看的条目 */
  detail = $derived.by<Entry | undefined>(() => (this.detailId ? this.entryMap.get(this.detailId) : undefined));

  /** 详情页可用 Tab 切换的目标：相关条目 + 变体指向的条目（去重，只保留存在的） */
  detailTargets = $derived.by<Entry[]>(() => {
    const e = this.detail;
    if (!e) return [];
    const ids = [...e.related, ...e.variants.map((v) => v.ref).filter((x): x is string => !!x)];
    return [...new Set(ids)].filter((id) => id !== e.id).map((id) => this.entryMap.get(id)).filter((x): x is Entry => !!x);
  });

  /** 组合公式矩阵（行：操作符，列：范围） */
  matrix = $derived.by<FormulaCell[][]>(() => (this.bundle ? buildMatrix(this.bundle) : []));

  formulaCell = $derived.by<FormulaCell | undefined>(() => this.matrix[this.formulaRow]?.[this.formulaCol]);

  async init() {
    const boot = await backend.getSettings();
    this.boot = boot;
    this.settings = boot.settings;
    this.pinned = boot.pinned;
    await this.setLocale(boot.locale, false);
    await Promise.all([favorites.load(), recent.load(), this.reloadUserEntries(false)]);
    if (boot.firstRun) this.view = 'welcome';
    this.refreshRecentTop();

    on('panel-shown', (p) => {
      this.pinned = p.pinned;
      this.refreshRecentTop();
      window.dispatchEvent(new CustomEvent('vimtips:focus-search'));
    });
    on('pinned-changed', (p) => (this.pinned = p));
    on('language-changed', (l) => {
      if (l !== i18n.locale) this.setLocale(l, false);
    });
    on('autostart-changed', (v) => {
      if (this.boot) this.boot.autostart = v;
    });
    on('popup-size-changed', ({ width, height }) => {
      // 拖边缘改了大小：只更新本地副本（后端已记下），设置页滑块跟着变
      if (this.settings) this.settings = { ...this.settings, popupWidth: width, popupHeight: height };
    });
    on('open-view', (v) => this.open(v === 'about' ? 'help' : 'settings'));
    this.ready = true;
  }

  // ---------- 视图 ----------

  /** 打开一个视图，记住来处，Esc 时回到来处 */
  open(view: View) {
    if (view === this.view) return;
    if (view === 'list') return this.toList();
    // 同一个视图不重复入栈（如 设置 → 帮助 → 设置）
    const i = this.history.indexOf(view);
    this.history = i >= 0 ? this.history.slice(0, i) : [...this.history, this.view];
    this.view = view;
  }

  /** 返回上一层；没有上一层就回列表 */
  back() {
    if (this.view === 'welcome') backend.finishFirstRun();
    const prev = this.history[this.history.length - 1];
    this.history = this.history.slice(0, -1);
    this.view = prev ?? 'list';
    if (this.view === 'list') {
      this.history = [];
      this.syncSelection();
    }
  }

  toList() {
    if (this.view === 'welcome') backend.finishFirstRun();
    if (this.view !== 'list') this.syncSelection();
    this.view = 'list';
    this.history = [];
  }

  toggleView(view: View) {
    if (this.view === view) this.back();
    else this.open(view);
  }

  // ---------- 语言与设置 ----------

  /** 切换语言：界面文字和内容包一起换，搜索索引随之重建 */
  async setLocale(locale: Locale, persist = true) {
    this.baseBundle = await loadBundle(locale);
    i18n.set(locale);
    if (persist) await backend.setLanguage(locale);
  }

  async toggleLocale() {
    await this.setLocale(i18n.locale === 'zh-CN' ? 'en' : 'zh-CN');
  }

  async saveSettings(patch: Partial<Settings>) {
    if (!this.settings) return;
    // 先乐观更新，界面立即响应；以后端返回为准
    this.settings = { ...this.settings, ...patch };
    this.settings = await backend.saveSettings($state.snapshot(this.settings) as Settings);
  }

  async togglePinned() {
    const next = !this.pinned;
    await backend.setPinned(next);
    this.pinned = next;
  }

  /** 收起 / 展开主区域（分类、列表、预览），记在设置里 */
  async toggleCollapsed() {
    await this.saveSettings({ collapsed: !this.collapsed });
  }

  async setCompact(compact: boolean) {
    await this.saveSettings({ compact });
    await backend.setCompact(compact);
  }

  async setAutostart(enabled: boolean) {
    const v = await backend.setAutostart(enabled);
    if (this.boot) this.boot.autostart = v;
    return v;
  }

  async setRecentEnabled(enabled: boolean) {
    if (!enabled) recent.clear();
    await this.saveSettings({ recentEnabled: enabled });
    this.refreshRecentTop();
  }

  clearRecent() {
    recent.clear();
    this.refreshRecentTop();
  }

  // ---------- 自定义条目 ----------

  async reloadUserEntries(announce = true) {
    try {
      const f = await backend.loadUserEntries();
      this.userText = f?.content ?? null;
      this.userPath = f?.path ?? '';
    } catch (e) {
      this.userText = null;
      if (announce) this.showToast(String(e), 'error');
      return;
    }
    if (!announce) return;
    const r = this.userResult;
    if (r.errors.length) this.showToast(t('settings.userEntriesFailed', { count: r.errors.length }), 'error');
    else this.showToast(t('settings.userEntriesLoaded', { count: r.entries.length }));
  }

  async openUserEntriesFile() {
    const path = await backend.openUserEntriesFile();
    if (path) this.userPath = path;
  }

  // ---------- 列表 ----------

  setQuery(q: string) {
    if (!q.trim() && this.query.trim()) this.refreshRecentTop();
    this.query = q;
    this.suggestIndex = 0;
    this.suggestDismissed = false;
  }

  /** 下拉里上下移动 */
  moveSuggest(delta: number) {
    const n = this.suggestions.length;
    if (!n) return;
    this.suggestIndex = Math.max(0, Math.min(n - 1, this.suggestIndex + delta));
  }

  /** 下拉里 Tab 循环移动 */
  cycleSuggest(delta: number) {
    const n = this.suggestions.length;
    if (!n) return;
    this.suggestIndex = (this.suggestIndex + delta + n) % n;
  }

  refreshRecentTop() {
    this.recentTop = this.settings?.recentEnabled === false ? [] : recent.ids.slice(0, 5);
  }

  setCategory(id: string) {
    const page = PAGE_CATEGORIES[id];
    if (page) {
      this.open(page);
      return;
    }
    if (this.view !== 'list') this.toList();
    this.category = id;
    this.selected = 0;
    this.refreshRecentTop();
  }

  moveCategory(delta: number) {
    const ids = this.categoryIds.filter((c) => !PAGE_CATEGORIES[c]);
    const i = Math.max(0, ids.indexOf(this.category));
    this.setCategory(ids[(i + delta + ids.length) % ids.length]);
  }

  move(delta: number) {
    const n = this.results.length;
    if (!n) return;
    this.selected = Math.max(0, Math.min(n - 1, this.selected + delta));
  }

  moveTo(index: number) {
    const n = this.results.length;
    if (!n) return;
    this.selected = index < 0 ? n - 1 : Math.min(n - 1, index);
  }

  // ---------- 详情 ----------

  openDetail(id?: string) {
    const target = id ?? this.active?.entry.id;
    if (!target || !this.entryMap.has(target)) return;
    // n / p 按打开时所在列表（下拉或主区域）的顺序走
    if (this.view === 'list') this.detailList = (this.suggestOpen ? this.suggestions : this.results).map((r) => r.entry.id);
    else if (!this.detailList.includes(target)) this.detailList = [];
    this.detailId = target;
    this.relatedFocus = -1;
    if (this.view !== 'detail') this.open('detail');
    recent.touch(target, this.settings?.recentEnabled !== false);
  }

  /** 详情页 n / p：下一条 / 上一条结果的详情 */
  stepDetail(delta: number) {
    const list = this.detailList;
    const i = list.indexOf(this.detailId ?? '');
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    this.openDetail(list[j]);
  }

  /** 回到列表时，选中刚才看的那一条 */
  private syncSelection() {
    const s = this.suggestions.findIndex((r) => r.entry.id === this.detailId);
    if (s >= 0) this.suggestIndex = s;
    const i = this.results.findIndex((r) => r.entry.id === this.detailId);
    if (i >= 0) this.selected = i;
  }

  /** 详情页 Tab / Shift+Tab：在相关条目间切换 */
  cycleRelated(delta: number) {
    const n = this.detailTargets.length;
    if (!n) return;
    this.relatedFocus = this.relatedFocus < 0 ? (delta > 0 ? 0 : n - 1) : (this.relatedFocus + delta + n) % n;
  }

  openFocusedRelated() {
    const target = this.detailTargets[this.relatedFocus];
    if (target) this.openDetail(target.id);
  }

  /**
   * 组合公式：打开光标所在格子。有对应条目时打开详情（Esc 回到矩阵）；
   * 没有时把命令填进搜索框做按键解析，返回 'search'。
   */
  openFormulaCell(cell = this.formulaCell): 'detail' | 'search' | undefined {
    if (!cell) return;
    if (cell.entry) {
      this.openDetail(cell.entry.id);
      return 'detail';
    }
    this.toList();
    this.category = 'all';
    this.setQuery(cell.keys);
    return 'search';
  }

  /** 按键解析出的一句话（组合公式里没有条目的格子用）；解析不完整时为空 */
  parseSentence(keys: string): string {
    if (!this.bundle) return '';
    const out = search(keys, { bundle: this.bundle, favorites: new Set(), recent: [], forcedMode: 'keys' });
    const units = out.parse?.units ?? [];
    return out.parse?.complete ? units.map((u) => u.sentence).filter(Boolean).join(' · ') : '';
  }

  // ---------- 键盘图 ----------

  /** 键盘图光标所在的按键 id */
  get keymapKey(): string {
    return keyAt(this.keymapPos);
  }

  /** 选中一个键；open 为 true 时打开气泡（点同一个已打开的键则关闭） */
  selectKey(pos: KeymapPos, open: boolean | 'toggle' = true) {
    const same = keyAt(pos) === this.keymapKey;
    this.keymapPos = pos;
    this.keymapOpen = open === 'toggle' ? !(same && this.keymapOpen) : open;
  }

  entry(id: string | null): Entry | undefined {
    return id ? this.entryMap.get(id) : undefined;
  }

  // ---------- 杂项 ----------

  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  showToast(text: string, tone: 'ok' | 'warn' | 'error' = 'ok') {
    this.toast = { text, tone };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), 1800);
  }

  /** 要复制的写法：预览里高亮了变体且占位符都有值时复制变体（如 3dd），否则复制主按键 */
  keysToCopy(r: SearchResult): string {
    if (r.variantId && r.values) {
      const v = r.entry.variants.find((x) => x.id === r.variantId);
      if (v) {
        const filled = fill(v.keys, r.values);
        if (!/\{[a-zA-Z]+\}/.test(filled)) return filled;
      }
    }
    return r.entry.keys[0];
  }

  async copyKeys(result?: SearchResult): Promise<string | undefined> {
    const r = result ?? this.active;
    if (!r) return;
    const keys = this.keysToCopy(r);
    try {
      await navigator.clipboard.writeText(keys);
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: keys });
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    recent.touch(r.entry.id, this.settings?.recentEnabled !== false);
    return keys;
  }

  /** Esc 分层退出：其他视图 → 上一层；有字 → 清空；为空 → 隐藏（钉住时归还焦点） */
  async escape() {
    if (this.view === 'keymap' && this.keymapOpen) {
      this.keymapOpen = false;
      return;
    }
    if (this.view !== 'list') {
      this.back();
      return;
    }
    if (this.query) {
      this.setQuery('');
      return;
    }
    if (this.pinned) await backend.restorePreviousFocus();
    else await backend.hidePanel();
  }
}

export const app = new AppStore();
