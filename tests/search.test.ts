import { describe, expect, it } from 'vitest';
import { search } from '../src/search';
import { ctx, enBundle, zhBundle } from './helpers';

describe('search 入口', () => {
  it('中文关键词', () => expect(search('删除多行', ctx()).results[0]?.entry.id).toBe('delete.line'));
  it('中文界面输入英文也能搜到', () => expect(search('yank', ctx(zhBundle)).results.map((r) => r.entry.id)).toContain('copy.line'));
  it('英文界面', () => expect(search('delete line', ctx(enBundle)).results[0]?.entry.id).toBe('delete.line'));
  it('dG 两种都做，精确匹配排第一', () => {
    const out = search('dG', ctx());
    expect(out.mode).toBe('both');
    expect(out.results[0].entry.id).toBe('delete.to-file-end');
  });
  it('<C-v> 精确匹配可视块', () => expect(search('Ctrl+v', ctx()).results[0]?.entry.id).toBe('modes.visual-block'));
});

// 方案文档 M2 验收：目标条目在前 3 名。内容补齐后由「搜索与反查」模块打开。
describe.todo('M2 验收：删除多行 / 删除3行 / 复制全部 / 多行插入 / 跳到最后一行 / 保存退出 / 分屏 / 宏 都在前 3 名');
