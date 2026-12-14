import { describe, expect, it } from 'vitest';
import { normalizeKeys, normalizeText, slices, tokenizeKeys } from '../src/search/normalize';

describe('normalizeKeys 写法统一', () => {
  it.each([
    ['Ctrl+v', '<C-v>'],
    ['ctrl-v', '<C-v>'],
    ['^V', '<C-v>'],
    ['C-v', '<C-v>'],
    ['<c-V>', '<C-v>'],
    ['Esc', '<Esc>'],
    ['Enter', '<CR>'],
    ['：wq', ':wq'],
    ['dG', 'dG'],
  ])('%s → %s', (input, out) => expect(normalizeKeys(input)).toBe(out));

  it('不改变 ^ 动作', () => expect(normalizeKeys('d^')).toBe('d^'));
});

describe('关键词规范化', () => {
  it('全角转半角、转小写、去掉中文之间的空格', () => expect(normalizeText('删除 多行 ＤＥＬ')).toBe('删除多行 del'));
  it('中文两字切片', () => expect(slices('删除多行')).toEqual(['删除', '除多', '多行']));
  it('英文按单词切分', () => expect(slices('Delete Line')).toEqual(['delete', 'line']));
});

it('tokenizeKeys', () => expect(tokenizeKeys('<C-v>jI#<Esc>')).toEqual(['<C-v>', 'j', 'I', '#', '<Esc>']));
