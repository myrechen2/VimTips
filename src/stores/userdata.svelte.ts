// 收藏与最近使用：存成 favorites.json / recent.json（应用数据目录）。
import { backend } from '../lib/backend';

export const RECENT_LIMIT = 30;

class IdList {
  ids = $state<string[]>([]);
  constructor(private readonly name: 'favorites' | 'recent') {}

  async load() {
    const v = await backend.loadData<string[]>(this.name);
    this.ids = Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  }
  protected save() {
    return backend.saveData(this.name, $state.snapshot(this.ids));
  }
}

class Favorites extends IdList {
  constructor() {
    super('favorites');
  }
  has(id: string) {
    return this.ids.includes(id);
  }
  /** 返回切换后是否已收藏 */
  toggle(id: string): boolean {
    const on = !this.has(id);
    this.ids = on ? [...this.ids, id] : this.ids.filter((x) => x !== id);
    this.save();
    return on;
  }
}

class Recent extends IdList {
  constructor() {
    super('recent');
  }
  /** 打开详情或复制按键算一次使用：去重，新的在前，保留 30 条 */
  touch(id: string, enabled = true) {
    if (!enabled) return;
    this.ids = [id, ...this.ids.filter((x) => x !== id)].slice(0, RECENT_LIMIT);
    this.save();
  }
  clear() {
    this.ids = [];
    this.save();
  }
}

export const favorites = new Favorites();
export const recent = new Recent();
