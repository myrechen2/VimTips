import { describe, expect, it } from 'vitest';
import { findExCommand, parseEx, parsePattern, parseSearch } from '../src/search/exparse';
import type { ParseUnit } from '../src/search/types';
import { enBundle, zhBundle } from './helpers';

const g = zhBundle.grammar;
const ex = (q: string) => parseEx(g, q);
const chips = (u: ParseUnit) => u.chips.map((c) => `${c.text}:${c.kind}`);
const labels = (u: ParseUnit) => u.chips.map((c) => c.label);

describe('最短缩写', () => {
  it.each([
    ['s', 'substitute'],
    ['su', 'substitute'],
    ['se', 'set'],
    ['sp', 'split'],
    ['vs', 'vsplit'],
    ['v', 'vglobal'],
    ['norm', 'normal'],
    ['tabe', 'tabedit'],
    ['tabnew', 'tabnew'],
    ['wq', 'wq'],
    ['wqa', 'wqall'],
    ['x', 'xit'],
    ['b', 'buffer'],
    ['bd', 'bdelete'],
  ])(':%s → %s', (typed, name) => expect(findExCommand(g, typed)?.name).toBe(name));
  it.each(['no', 'sa', 'n', 'ex'])(':%s 不猜测', (typed) => expect(findExCommand(g, typed)).toBeUndefined());
});

describe('范围', () => {
  it.each([
    [':%d', '全文所有行'],
    [':5d', '第 5 行'],
    [':1,10d', '第 1 行到第 10 行'],
    [':.,$d', '当前行到最后一行'],
    [":'<,'>d", '可视模式选中的行'],
    [':.,+3d', '当前行到下面第 3 行'],
    [':$-2,$d', '最后一行往上 2 行到最后一行'],
    [":'a,'bd", '标记 a 所在行到标记 b 所在行'],
    [':/foo/d', '下面第一个匹配 foo 的行'],
  ])('%s → %s', (q, label) => {
    const u = ex(q);
    expect(u.chips[0].kind).toBe('range');
    expect(u.chips[0].label).toBe(label);
    expect(u.ok).toBe(true);
  });
  it(':10 → 跳到第 10 行', () => expect(ex(':10').sentence).toBe('跳到第 10 行'));
});

describe('方案文档示例与 M3 用例', () => {
  it(':%s/foo/bar/gc', () => {
    const u = ex(':%s/foo/bar/gc');
    expect(chips(u)).toEqual([':%:range', 's:command', 'foo:pattern', 'bar:arg', 'g:flag', 'c:flag']);
    expect(labels(u)[0]).toBe('全文所有行');
    expect(u.sentence).toBe('在全文所有行里把 foo 替换为 bar（每行所有匹配，逐个确认）');
  });
  it(':1,10d', () => expect(ex(':1,10d').sentence).toBe('删除第 1 行到第 10 行'));
  it(":'<,'>normal A;", () => {
    const u = ex(":'<,'>normal A;");
    expect(u.ok).toBe(true);
    expect(u.sentence).toBe('对可视模式选中的行的每一行执行普通模式按键 A;');
    expect(u.chips.at(-1)!.label).toBe('在行尾追加 ;');
  });
  it(':vs', () => expect(ex(':vs').chips[0].label).toBe('左右分屏'));
  it(':set nu', () => {
    const u = ex(':set nu');
    expect(chips(u)).toEqual([':set:command', 'nu:option']);
    expect(u.sentence).toBe('显示行号');
  });
});

describe(':s 细节', () => {
  it('替换为空', () => expect(ex(':%s/\\s\\+$//e').sentence).toBe('在全文所有行里删除匹配 \\s\\+$ 的内容（没有匹配也不报错）'));
  it('模式里的正则逐项解释', () => {
    const u = ex(':%s/\\<foo\\>/bar/g');
    expect(chips(u).slice(2, 5)).toEqual(['\\<:pattern', 'foo:pattern', '\\>:pattern']);
  });
  it('其他分隔符', () => expect(ex(':s#a/b#c#g').sentence).toBe('在当前行里把 a/b 替换为 c（每行所有匹配）'));
  it('不带模式：重复上一次替换', () => expect(ex(':s').sentence).toBe('在当前行里重复上一次替换'));
  it('未知标志位标成未识别', () => {
    const u = ex(':s/a/b/z');
    expect(u.ok).toBe(false);
    expect(u.chips.at(-1)).toMatchObject({ text: 'z', kind: 'unknown' });
  });
});

describe(':g 和 :v', () => {
  it(':g/foo/d', () => expect(ex(':g/foo/d').sentence).toBe('对全文所有行里匹配 foo 的每一行执行：删除当前行'));
  it(':g!/foo/d 等于 :v', () => expect(ex(':g!/foo/d').sentence).toBe(ex(':v/foo/d').sentence));
});

describe('其他命令', () => {
  it(':q! 强制退出', () => expect(ex(':q!').sentence).toBe('不保存修改，强制退出'));
  it(':w !sudo tee %', () => expect(ex(':w !sudo tee %').sentence).toMatch(/^把文件内容交给外部命令 sudo tee %/));
  it(':r !ls', () => expect(ex(':r !ls').sentence).toBe('执行外部命令 ls，把输出插入到当前行下面'));
  it(':%!sort 过滤', () => expect(ex(':%!sort').sentence).toBe('把全文所有行交给外部命令 sort 处理，并用输出替换这些行'));
  it(':2,4t0', () => expect(ex(':2,4t0').sentence).toBe('把第 2 行到第 4 行复制到第 0 行（文件开头）下面'));
  it(':1,5m$', () => expect(ex(':1,5m$').sentence).toBe('把第 1 行到第 5 行移动到最后一行下面'));
  it(':d a 3 寄存器和次数', () => expect(ex(':d a 3').sentence).toBe('删除从当前行开始的 3 行（使用寄存器 a）'));
  it(':e ++enc=utf-8', () => expect(ex(':e ++enc=utf-8').sentence).toBe('重新载入当前文件（以 enc=utf-8 重新读取）'));
  it(':tabe foo.txt', () => expect(ex(':tabe foo.txt').sentence).toBe('在新标签页里打开文件 foo.txt'));
  it(':b3', () => expect(ex(':b3').sentence).toBe('切换到缓冲区 3'));
  it('没有 ! 含义的命令加 ! 标成未识别', () => expect(ex(':ls!').ok).toBe(false));
  it('未知命令', () => {
    const u = ex(':foo');
    expect(u.ok).toBe(false);
    expect(u.chips[0].kind).toBe('unknown');
  });
});

describe(':set', () => {
  it('多个选项', () => expect(ex(':set ts=4 sw=4 et').chips.slice(1).map((c) => c.kind)).toEqual(['option', 'option', 'option']));
  it('no 前缀', () => expect(ex(':set nonu').sentence).toBe('不显示行号'));
  it('inv 前缀和 !', () => {
    expect(ex(':set invhls').sentence).toMatch(/^切换开关/);
    expect(ex(':set hls!').sentence).toMatch(/^切换开关/);
  });
  it('查看当前值', () => expect(ex(':set ff?').sentence).toMatch(/^查看 ff/));
  it('设置值', () => expect(ex(':set ts=4').sentence).toBe('把 ts（Tab 显示宽度）设为 4'));
  it('非开关选项不能加 no', () => expect(ex(':set nots').ok).toBe(false));
  it('开关选项不能赋值', () => expect(ex(':set nu=3').ok).toBe(false));
  it('未知选项', () => expect(ex(':set foo').ok).toBe(false));
});

describe('搜索', () => {
  it('/foo', () => {
    const u = parseSearch(g, '/foo');
    expect(u.kind).toBe('search');
    expect(u.sentence).toBe('向下搜索 foo（按 n 跳到下一个匹配，N 反方向）');
  });
  it('?bar 向上', () => expect(parseSearch(g, '?bar').sentence).toMatch(/^向上搜索 bar/));
  it('\\c 忽略大小写', () => expect(parsePattern(g, '\\cfoo').map((c) => c.label)).toEqual(['忽略大小写', '普通文字']));
  it('全词匹配', () => expect(parsePattern(g, '\\<word\\>').map((c) => c.text)).toEqual(['\\<', 'word', '\\>']));
  it('字符集合与次数', () => {
    const p = parsePattern(g, '[0-9]\\{2,3}');
    expect(p.map((c) => c.label)).toEqual(['方括号里的任意一个字符 0-9', '前一项重复指定次数 2,3']);
  });
  it('^ 只在开头、$ 只在结尾有特殊含义', () => expect(parsePattern(g, 'a^b$').map((c) => c.text)).toEqual(['a^b', '$']));
  it('不认识的 \\x 标成未识别', () => expect(parsePattern(g, '\\j').map((c) => c.kind)).toEqual(['unknown']));
  it('英文', () => expect(parseSearch(enBundle.grammar, '/foo').sentence).toBe('search down for foo (press n for the next match, N to go the other way)'));
});
