import { describe, expect, it } from 'vitest';
import { canParseAsSingleCommand, matchExact, matchTemplate, parseKeys } from '../src/search/keyparse';
import type { KeyParse } from '../src/search/types';
import { enBundle, zhBundle } from './helpers';

const zh = (q: string) => parseKeys(zhBundle.grammar, q);
const en = (q: string) => parseKeys(enBundle.grammar, q);
/** 小块的「按键:类型」，便于断言拆分方式 */
const chips = (p: KeyParse, unit = 0) => p.units[unit].chips.map((c) => `${c.text}:${c.kind}`);
const sentences = (p: KeyParse) => p.units.map((u) => u.sentence);

describe('模板匹配', () => {
  it('{n}dd 匹配 5dd', () => expect(matchTemplate('{n}dd', '5dd')).toEqual({ n: '5' }));
  it('"{reg}yy 匹配 "ayy', () => expect(matchTemplate('"{reg}yy', '"ayy')).toEqual({ reg: 'a' }));
  it('区分大小写', () => expect(matchTemplate('dG', 'dg')).toBeNull());
  it('Ctrl 写法统一后匹配', () => expect(matchTemplate('<C-v>', 'Ctrl+v')).toEqual({}));
});

describe('精确匹配条目', () => {
  it('dG → 删除到文件末尾', () => expect(matchExact(zhBundle, 'dG')[0].entryId).toBe('delete.to-file-end'));
  it('5dd → 变体，占位符替换', () => {
    const m = matchExact(zhBundle, '5dd')[0];
    expect(m.entryId).toBe('delete.line');
    expect(m.text).toBe('从当前行开始删除 5 行');
  });
  it('3yy → 复制 3 行', () => expect(matchExact(zhBundle, '3yy')[0].variantId).toBe('count'));
});

describe('普通模式语法解析（方案文档「搜索设计」示例与 M3 用例）', () => {
  it('dG → d 删除 + G 文件最后一行', () => {
    const p = zh('dG');
    expect(p.complete).toBe(true);
    expect(chips(p)).toEqual(['d:operator', 'G:motion']);
    expect(p.units[0].chips[0].label).toBe('删除');
    expect(p.units[0].sentence).toBe('删除当前行到文件最后一行');
    expect(p.units[0].grammar).toEqual({ operator: 'd', range: 'G' });
  });

  it('d3w → d 删除 + 3w 向后 3 个单词', () => {
    const p = zh('d3w');
    expect(chips(p)).toEqual(['d:operator', '3w:motion']);
    expect(p.units[0].chips[1].label).toBe('光标后的 3 个单词');
    expect(p.units[0].sentence).toBe('删除光标后的 3 个单词');
  });

  it('2d3w 次数相乘', () => expect(zh('2d3w').units[0].sentence).toBe('删除光标后的 6 个单词'));

  it('ci" → 删除双引号里的内容并进入插入模式', () => {
    const p = zh('ci"');
    expect(chips(p)).toEqual(['c:operator', 'i":textobj']);
    expect(p.units[0].sentence).toBe('删除双引号里的内容并进入插入模式');
  });

  it('"ayy → 把当前行复制到寄存器 a', () => {
    const p = zh('"ayy');
    expect(chips(p)).toEqual(['"a:register', 'y:operator', 'y:motion']);
    expect(p.units[0].sentence).toBe('把当前行复制到寄存器 a');
    expect(p.units[0].grammar).toEqual({ operator: 'y', range: 'line' });
  });

  it('3dd → 从当前行开始的 3 行', () => expect(zh('3dd').units[0].sentence).toBe('删除从当前行开始的 3 行'));
  it('gUiw → 把光标所在的单词转成大写', () => expect(zh('gUiw').units[0].sentence).toBe('把光标所在的单词转成大写'));
  it('gUU 与 gUgU 都是整行', () => {
    expect(zh('gUU').units[0].sentence).toBe('把当前行转成大写');
    expect(zh('gUgU').units[0].sentence).toBe('把当前行转成大写');
  });
  it('>ip → 把当前段落向右缩进', () => expect(zh('>ip').units[0].sentence).toBe('把当前段落向右缩进'));
  it('5j → 向下移动 5 行', () => {
    const p = zh('5j');
    expect(chips(p)).toEqual(['5j:motion']);
    expect(p.units[0].sentence).toBe('向下移动 5 行');
  });
  it('dt) 带字符参数', () => expect(zh('dt)').units[0].sentence).toBe('删除光标到右边的 ) 之前'));
  it("d'a 带标记参数", () => expect(zh("d'a").units[0].sentence).toBe('删除当前行到标记 a 所在行'));
  it('qa → 开始录制宏到寄存器 a', () => expect(zh('qa').units[0].sentence).toBe('开始录制宏到寄存器 a'));
  it('qaq → 录制后再按 q 是停止录制', () => expect(sentences(zh('qaq'))).toEqual(['开始录制宏到寄存器 a', '停止录制宏']));
  it('3@a → 执行宏 3 次', () => expect(zh('3@a').units[0].sentence).toBe('执行寄存器 a 里的宏 3 次'));
  it('@@ 和 q: 是独立命令，不当作寄存器', () => {
    expect(chips(zh('@@'))).toEqual(['@@:command']);
    expect(chips(zh('q:'))).toEqual(['q::command']);
  });
  it('特殊寄存器有专门的说明', () => {
    expect(zh('"+p').units[0].sentence).toBe('把系统剪贴板 + 的内容粘贴到光标后');
    expect(zh('"_dd').units[0].chips[0].label).toMatch(/黑洞/);
  });
  it('<C-w>v 多键命令', () => expect(chips(zh('Ctrl+w v'.replace(' ', '')))).toEqual(['<C-w>v:command']));

  it('ggdG 拆成两条命令', () => {
    const p = zh('ggdG');
    expect(p.units.map((u) => u.source)).toEqual(['gg', 'dG']);
    expect(p.complete).toBe(true);
  });

  it('可视块多行插入：<C-v>jjI#<Esc>', () => {
    const p = zh('<C-v>jjI#<Esc>');
    expect(p.complete).toBe(true);
    expect(p.units.map((u) => u.source)).toEqual(['<C-v>', 'j', 'j', 'I#<Esc>']);
    expect(p.units[3].sentence).toBe('在选中块的每一行前面插入相同的文字');
    expect(chips(p, 3)).toEqual(['I:command', '#:arg', '<Esc>:command']);
  });

  it('可视模式里操作符直接作用于选区', () => {
    const p = zh('Vjd');
    expect(p.units.at(-1)!.sentence).toBe('删除选中的内容');
    expect(zh('viwy').units.at(-1)!.sentence).toBe('复制选中的内容');
  });

  it('插入模式输入文字', () => {
    expect(zh('Afoo<Esc>').units[0].sentence).toBe('在行尾追加 foo');
    expect(zh('i<C-r>a<Esc>').units[0].chips[1].label).toBe('插入寄存器 a 的内容');
  });

  it('中间出现 : 交给命令行解析', () => {
    const p = zh('V:normal A;<CR>');
    expect(p.units[1].kind).toBe('ex');
    expect(p.units[1].sentence).toBe('对可视模式选中的行的每一行执行普通模式按键 A;');
  });

  it('/ 开头交给搜索解析', () => expect(zh('/foo').units[0].kind).toBe('search'));

  describe('无效输入标成未识别，不编造含义', () => {
    it('dq', () => {
      const p = zh('dq');
      expect(p.complete).toBe(false);
      expect(chips(p)).toEqual(['d:operator', 'q:unknown']);
      expect(p.units[0].sentence).toBe('');
    });
    it('缺参数：q 后面没有寄存器', () => expect(zh('q').complete).toBe(false));
    it('只有次数', () => expect(zh('3').complete).toBe(false));
    it('未收录的按键', () => expect(chips(zh('<F5>'))).toEqual(['<F5>:unknown']));
  });

  it('英文句子模板', () => {
    expect(en('d3w').units[0].sentence).toBe('delete the next 3 words');
    expect(en('"ayy').units[0].sentence).toBe('yank the current line into register a');
  });
});

describe('能否作为一条命令（模式判断用）', () => {
  it.each(['dd', 'dG', 'ciw', '3yy', 'x', 'gg', ':wq', 'qa'])('%s → 是', (q) => expect(canParseAsSingleCommand(zhBundle, q)).toBe(true));
  it.each(['delete', 'split', 'yank', 'help', 'save', 'copy'])('%s → 否（英文单词不当作按键）', (q) =>
    expect(canParseAsSingleCommand(zhBundle, q)).toBe(false),
  );
});
