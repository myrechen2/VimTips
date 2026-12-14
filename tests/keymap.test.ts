// 键盘图（src/stores/keymap.ts + src/locales/*/keymap.json）的数据完整性与导航。
import { describe, expect, it } from 'vitest';
import zhKm from '../src/locales/zh-CN/keymap.json';
import enKm from '../src/locales/en/keymap.json';
import zhUi from '../src/locales/zh-CN/ui.json';
import enUi from '../src/locales/en/ui.json';
import { KEYMAP_CATEGORIES, KEYMAP_FUNCS, KEYMAP_GRID, KEYMAP_ROWS, findKey, keyAt, moveKeymap, textId } from '../src/stores/keymap';
import { zhBundle } from './helpers';

type KeyText = { label: string; desc: string; mn?: string; ex: Record<string, string> };
const locales = { 'zh-CN': zhKm as Record<string, KeyText>, en: enKm as Record<string, KeyText> };
const onBoard = KEYMAP_GRID.flatMap((r) => r.keys.flatMap((k) => (k.upper ? [k.lower, k.upper] : [k.lower])));

describe('键盘图数据', () => {
  it('每排总宽一致', () => {
    const widths = KEYMAP_ROWS.map((r) => r.reduce((s, k) => s + ('gap' in k ? k.gap : (k.w ?? 1)), 0));
    expect(new Set(widths).size).toBe(1);
  });

  it('键盘上每个键（大小写）都有功能，且没有多余的功能', () => {
    expect(new Set(onBoard).size).toBe(onBoard.length);
    for (const id of onBoard) expect(KEYMAP_FUNCS.has(id), id).toBe(true);
    for (const id of KEYMAP_FUNCS.keys()) expect(onBoard, id).toContain(id);
  });

  it('中英文说明齐全，例子与数据一致', () => {
    const used = new Set([...KEYMAP_FUNCS.values()].map(textId));
    for (const [loc, texts] of Object.entries(locales)) {
      expect(Object.keys(texts).sort(), loc).toEqual([...used].sort());
      for (const f of KEYMAP_FUNCS.values()) {
        const tx = texts[textId(f)];
        expect(tx.label, `${loc} ${f.id}`).toBeTruthy();
        expect(tx.desc, `${loc} ${f.id}`).toBeTruthy();
        expect(Object.keys(tx.ex).sort(), `${loc} ${f.id}`).toEqual([...f.ex].sort());
        for (const note of Object.values(tx.ex)) expect(note, `${loc} ${f.id}`).toBeTruthy();
      }
    }
    for (const id of used) expect('mn' in locales.en[id], id).toBe('mn' in locales['zh-CN'][id]);
  });

  it('键上的标签足够短', () => {
    for (const id of Object.keys(locales['zh-CN'])) {
      expect([...locales['zh-CN'][id].label].length, id).toBeLessThanOrEqual(5);
      expect(locales.en[id].label.length, id).toBeLessThanOrEqual(14);
    }
  });

  it('相关条目都存在', () => {
    const ids = new Set(zhBundle.entries.map((e) => e.id));
    for (const f of KEYMAP_FUNCS.values()) for (const id of f.entries ?? []) expect(ids.has(id), `${f.id} → ${id}`).toBe(true);
  });

  it('分类和参数都有中英文名称', () => {
    for (const ui of [zhUi, enUi]) {
      for (const c of KEYMAP_CATEGORIES) expect(ui.keymap.cat[c]).toBeTruthy();
      for (const f of KEYMAP_FUNCS.values()) if (f.arg) expect(ui.keymap.arg[f.arg], f.id).toBeTruthy();
    }
  });
});

describe('键盘图导航', () => {
  it('findKey / keyAt 互为反函数', () => {
    for (const id of onBoard) expect(keyAt(findKey(id)!)).toBe(id);
  });

  it('↑↓ 依次经过上半格、下半格，换排找最近的键', () => {
    let p = findKey('d')!;
    p = moveKeymap(p, 'up');
    expect(keyAt(p)).toBe('D');
    p = moveKeymap(p, 'up');
    expect(keyAt(p)).toBe('e');
    p = moveKeymap(p, 'down');
    expect(keyAt(p)).toBe('D');
    p = moveKeymap(p, 'down');
    expect(keyAt(p)).toBe('d');
    p = moveKeymap(p, 'down');
    expect(keyAt(p)).toBe('C');
  });

  it('左右保持大小写，到边停住；Esc 没有上半格', () => {
    let p = findKey('!')!;
    p = moveKeymap(p, 'left');
    expect(keyAt(p)).toBe('~');
    p = moveKeymap(p, 'left');
    expect(keyAt(p)).toBe('Esc');
    expect(keyAt(moveKeymap(p, 'left'))).toBe('Esc');
    expect(keyAt(moveKeymap(p, 'up'))).toBe('Esc');
    expect(keyAt(moveKeymap(findKey('?')!, 'right'))).toBe('?');
  });
});
