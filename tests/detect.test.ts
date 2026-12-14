import { describe, expect, it } from 'vitest';
import { detectMode } from '../src/search/detect';

const yes = () => true;
const no = () => false;

describe('模式判断', () => {
  it.each([':%s/a/b/g', '/foo', '?bar', '"ayy', '@a', 'Ctrl+v', '<C-v>', '^V'])('%s → 按键模式', (q) => expect(detectMode(q, no)).toBe('keys'));
  it('含中文 → 关键词', () => expect(detectMode('删除多行', yes)).toBe('keyword'));
  it('ASCII 无空格且能解析 → 两种都做', () => expect(detectMode('dG', yes)).toBe('both'));
  it('ASCII 但不能解析 → 关键词', () => expect(detectMode('yank', no)).toBe('keyword'));
  it('有空格 → 关键词', () => expect(detectMode('delete line', yes)).toBe('keyword'));
});
