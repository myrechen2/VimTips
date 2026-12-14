// 应用状态（Svelte 5 runes）。各视图只读写这里，不直接调用搜索或后端。
import { backend, on, type Bootstrap, type Settings } from '../lib/backend';
import { i18n } from '../lib/i18n.svelte';
import { loadBundle } from '../content/load';
import type { ContentBundle, Entry, Locale } from '../content/types';
import { search } from '../search';
import type { SearchOutput, SearchResult } from '../search/types';
import { favorites, recent } from './userdata.svelte';

export type View = 'list' | 'detail' | 'formula' | 'settings' | 'help' | 'welcome';
/** 左栏顶部固定的三项 + 组合公式；之后是内容分类 id */
export const FIXED_CATEGORIES = ['all', 'favorites', 'recent', 'formula'] as const;

class AppStore {
  ready = $state(false);
  boot = $state<Bootstrap | null>(null);
  settings = $state<Settings | null>(null);
  bundle = $state<ContentBundle | null>(null);
  view = $state<View>('list');
  query = $state('');
  category = $state<string>('all');
  selected = $state(0);
  pinned = $state(false);
  forcedMode = $state<'keyword' | 'keys' | undefined>(undefined);
  /** 输入法组字中：Enter / ↑↓ / Esc 交给输入法 */
  composing = $state(false);
  toast = $state<string | null>(null);
  /** 详情页正在看的条目 */
  detailId = $state<string | null>(null);

  get platform() {
    return this.boot?.platform ?? 'windows';
  }
  get isMac() {
    return this.platform === 'macos';
  }

  /** 左栏分类 id 列表（含固定项） */
  categoryIds = $derived.by(() => [...FIXED_CATEGORIES, ...(this.bundle?.categories.map((c) => c.id) ?? [])]);

  output = $derived.by<SearchOutput>(() => {
    if (!this.bundle) return { mode: 'keyword', results: [] };
    return search(this.query, {
      bundle: this.bundle,
      favorites: new Set(favorites.ids),
      recent: recent.ids,
      forcedMode: this.forcedMode,
      hideAdvanced: this.settings ? !this.settings.showAdvanced : false,
    });
  });

  /** 中栏显示的结果：有查询时按分类过滤搜索结果；没查询时列出分类下的条目 */
  results = $derived.by<SearchResult[]>(() => {
    const b = this.bundle;
    if (!b) return [];
    const hideAdv = this.settings ? !this.settings.showAdvanced : false;
    const inCategory = (e: Entry) => {
      switch (this.category) {
        case 'all':
        case 'formula':
          return true;
        case 'favorites':
          return favorites.ids.includes(e.id);
        case 'recent':
          return recent.ids.includes(e.id);
        default:
          return e.categories.includes(this.category);
      }
    };
    if (this.query.trim()) return this.output.results.filter((r) => inCategory(r.entry));

    const byId = new Map(b.entries.map((e) => [e.id, e]));
    const visible = (e: Entry | undefined): e is Entry => !!e && !(hideAdv && e.level === 'advanced');
    const wrap = (e: Entry): SearchResult => ({ entry: e, score: 0, via: 'keyword' });
    if (this.category === 'favorites') return favorites.ids.map((id) => byId.get(id)).filter(visible).map(wrap);
    if (this.category === 'recent') return recent.ids.map((id) => byId.get(id)).filter(visible).map(wrap);
    const list = b.entries.filter((e) => visible(e) && inCategory(e));
    if (this.category === 'all' && this.settings?.recentEnabled !== false) {
      // 搜索框为空时，「全部」先显示最近使用的 5 条
      const top = recent.ids.slice(0, 5).map((id) => byId.get(id)).filter(visible);
      const topIds = new Set(top.map((e) => e.id));
      return [...top, ...list.filter((e) => !topIds.has(e.id))].map(wrap);
    }
    return list.map(wrap);
  });

  current = $derived.by<SearchResult | undefined>(() => this.results[Math.min(this.selected, this.results.length - 1)]);

  async init() {
    const boot = await backend.getSettings();
    this.boot = boot;
    this.settings = boot.settings;
    this.pinned = boot.pinned;
    await this.setLocale(boot.locale, false);
    await Promise.all([favorites.load(), recent.load()]);
    if (boot.firstRun) this.view = 'welcome';

    on('panel-shown', (p) => {
      this.pinned = p.pinned;
      window.dispatchEvent(new CustomEvent('vimtips:focus-search'));
    });
    on('pinned-changed', (p) => (this.pinned = p));
    on('language-changed', (l) => this.setLocale(l, false));
    on('open-view', (v) => (this.view = v === 'about' ? 'help' : 'settings'));
    this.ready = true;
  }

  /** 切换语言：界面文字和内容包一起换，搜索索引随之重建 */
  async setLocale(locale: Locale, persist = true) {
    this.bundle = await loadBundle(locale);
    i18n.set(locale);
    if (persist) await backend.setLanguage(locale);
  }

  async toggleLocale() {
    await this.setLocale(i18n.locale === 'zh-CN' ? 'en' : 'zh-CN');
  }

  async saveSettings(patch: Partial<Settings>) {
    if (!this.settings) return;
    this.settings = await backend.saveSettings({ ...this.settings, ...patch });
  }

  async togglePinned() {
    await backend.setPinned(!this.pinned);
    this.pinned = !this.pinned;
  }

  setQuery(q: string) {
    this.query = q;
    this.selected = 0;
  }

  setCategory(id: string) {
    if (id === 'formula') {
      this.view = 'formula';
      return;
    }
    this.category = id;
    this.selected = 0;
  }

  moveCategory(delta: number) {
    const ids = this.categoryIds.filter((c) => c !== 'formula');
    const i = ids.indexOf(this.category);
    this.setCategory(ids[(i + delta + ids.length) % ids.length]);
  }

  move(delta: number) {
    const n = this.results.length;
    if (!n) return;
    this.selected = Math.max(0, Math.min(n - 1, this.selected + delta));
  }

  openDetail(id?: string) {
    const target = id ?? this.current?.entry.id;
    if (!target) return;
    this.detailId = target;
    this.view = 'detail';
    recent.touch(target, this.settings?.recentEnabled !== false);
  }

  entry(id: string | null): Entry | undefined {
    return id ? this.bundle?.entries.find((e) => e.id === id) : undefined;
  }

  showToast(text: string) {
    this.toast = text;
    setTimeout(() => {
      if (this.toast === text) this.toast = null;
    }, 1600);
  }

  /** 复制条目的主按键（或高亮的变体写法） */
  async copyKeys(result?: SearchResult) {
    const r = result ?? this.current;
    if (!r) return;
    const keys = r.entry.keys[0];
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

  /** Esc 分层退出：详情 → 列表；有字 → 清空；为空 → 隐藏（钉住时归还焦点） */
  async escape() {
    if (this.view !== 'list') {
      if (this.view === 'welcome') backend.finishFirstRun();
      this.view = 'list';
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
