// Vim 键盘图：键盘布局、每个键（小写 / 大写分开）的功能分类、后接参数、例子和相关条目。
// 这里只放与语言无关的数据；按键说明文字在 src/locales/<语言>/keymap.json（键名是按键字符本身）。
// 纯数据 + 纯函数，便于测试（tests/keymap.test.ts）。

/** 功能分类。同一类的键用同一种颜色；同一个键的大小写可能属于不同的类 */
export const KEYMAP_CATEGORIES = [
  'motion',
  'find',
  'insert',
  'change',
  'delete',
  'yank',
  'undo',
  'mode',
  'register',
  'prefix',
  'other',
] as const;
export type KeymapCategory = (typeof KEYMAP_CATEGORIES)[number];

/**
 * 按下后还要再输入什么：
 * motion 范围（动作或文本对象，如 w、$、iw），char 一个字符，reg 寄存器名，mark 标记名，
 * next 下一个键（前缀键），pattern 搜索内容，cmd 命令
 */
export type KeymapArg = 'motion' | 'char' | 'reg' | 'mark' | 'next' | 'pattern' | 'cmd';

export interface KeyFunc {
  /** 按键字符，也是 keymap.json 里的键名（数字 1–9 共用 text 指向的文字） */
  id: string;
  cat: KeymapCategory;
  arg?: KeymapArg;
  /** 按下后进入插入模式 */
  insert?: boolean;
  /** 常用例子（按键写法与条目相同，如 <C-r>），说明文字在 keymap.json 的 ex 里 */
  ex: string[];
  /** 相关条目 id（详情页可打开） */
  entries?: string[];
  /** 共用另一个键的文字（数字 1–9 都用 count） */
  text?: string;
}

/** 键盘上的一个键：可交互的键有小写（不按 Shift）和大写（按住 Shift）；gap 是 Tab、Shift 等位置的空白（只为错位，不画出来） */
export type KeyCap = { lower: string; upper?: string; w?: number } | { gap: number };

/** 每行总宽 14 个单位，按标准键盘错位；省掉 Tab、Shift 等键，把宽度留给说明文字 */
export const KEYMAP_ROWS: KeyCap[][] = [
  [
    { lower: 'Esc' },
    { lower: '`', upper: '~' },
    { lower: '1', upper: '!' },
    { lower: '2', upper: '@' },
    { lower: '3', upper: '#' },
    { lower: '4', upper: '$' },
    { lower: '5', upper: '%' },
    { lower: '6', upper: '^' },
    { lower: '7', upper: '&' },
    { lower: '8', upper: '*' },
    { lower: '9', upper: '(' },
    { lower: '0', upper: ')' },
    { lower: '-', upper: '_' },
    { lower: '=', upper: '+' },
  ],
  [
    { gap: 0.5 },
    ...pairs('qwertyuiop'),
    { lower: '[', upper: '{' },
    { lower: ']', upper: '}' },
    { lower: '\\', upper: '|', w: 1.5 },
  ],
  [
    { gap: 0.75 },
    ...pairs('asdfghjkl'),
    { lower: ';', upper: ':' },
    { lower: "'", upper: '"' },
    { gap: 2.25 },
  ],
  [
    { gap: 1.25 },
    ...pairs('zxcvbnm'),
    { lower: ',', upper: '<' },
    { lower: '.', upper: '>' },
    { lower: '/', upper: '?' },
    { gap: 2.75 },
  ],
];

function pairs(s: string): KeyCap[] {
  return [...s].map((c) => ({ lower: c, upper: c.toUpperCase() }));
}

const count = (d: string): KeyFunc => ({ id: d, cat: 'other', text: 'count', ex: ['3j', '5dd', '2w'], entries: ['jump.line'] });

const FUNCS: KeyFunc[] = [
  // ---------- 数字行 ----------
  { id: 'Esc', cat: 'mode', ex: ['<Esc>', '<C-[>'], entries: ['modes.normal'] },
  { id: '`', cat: 'register', arg: 'mark', ex: ['`a', '``', '`.'], entries: ['jump.to-mark', 'jump.last-position', 'jump.last-change'] },
  { id: '~', cat: 'change', ex: ['~', '5~', 'g~iw'], entries: ['change.toggle-case', 'visual.case'] },
  ...'123456789'.split('').map(count),
  { id: '!', cat: 'prefix', arg: 'motion', ex: ['!ip', '!!', ':%!sort'], entries: ['file.shell'] },
  { id: '@', cat: 'register', arg: 'reg', ex: ['@a', '@@', '10@a'], entries: ['macro.play', 'macro.repeat-last', 'macro.range'] },
  { id: '#', cat: 'find', ex: ['#', '#n'], entries: ['search.word-under-cursor'] },
  { id: '$', cat: 'motion', ex: ['$', 'd$', 'y$'], entries: ['move.line-end', 'delete.to-line-end', 'copy.to-line-end'] },
  { id: '%', cat: 'motion', ex: ['%', 'd%', '50%'], entries: ['jump.match-pair', 'jump.percent-of-file'] },
  { id: '^', cat: 'motion', ex: ['^', 'd^'], entries: ['move.line-start', 'delete.to-line-start'] },
  { id: '&', cat: 'undo', ex: ['&', 'g&'], entries: ['search.repeat-substitute'] },
  { id: '*', cat: 'find', ex: ['*', '*N'], entries: ['search.word-under-cursor'] },
  { id: '(', cat: 'motion', ex: ['(', 'd('], entries: ['textobj.sentence'] },
  { id: '0', cat: 'motion', ex: ['0', 'd0'], entries: ['move.line-start', 'delete.to-line-start'] },
  { id: ')', cat: 'motion', ex: [')', 'd)'], entries: ['textobj.sentence'] },
  { id: '-', cat: 'motion', ex: ['-', '3-'] },
  { id: '_', cat: 'motion', ex: ['_', 'd_'], entries: ['move.line-start'] },
  { id: '=', cat: 'change', arg: 'motion', ex: ['==', 'gg=G', '=ip'], entries: ['change.auto-indent'] },
  { id: '+', cat: 'motion', ex: ['+', '3+'] },

  // ---------- 第一排字母 ----------
  { id: 'q', cat: 'register', arg: 'reg', ex: ['qa', 'q', 'qA'], entries: ['macro.record', 'macro.append', 'rescue.recording', 'rescue.cmd-window'] },
  { id: 'Q', cat: 'mode', ex: ['Q', ':vi'], entries: ['rescue.ex-mode'] },
  { id: 'w', cat: 'motion', ex: ['w', '3w', 'dw', 'cw'], entries: ['move.word', 'delete.word', 'change.word'] },
  { id: 'W', cat: 'motion', ex: ['W', 'dW'], entries: ['move.word'] },
  { id: 'e', cat: 'motion', ex: ['e', 'de', 'ge'], entries: ['move.word-end'] },
  { id: 'E', cat: 'motion', ex: ['E', 'dE'], entries: ['move.word-end'] },
  { id: 'r', cat: 'change', arg: 'char', ex: ['rx', '5rx', 'r<CR>'], entries: ['change.replace-char'] },
  { id: 'R', cat: 'insert', ex: ['R', 'Rabc<Esc>'], entries: ['modes.replace'] },
  { id: 't', cat: 'find', arg: 'char', ex: ['t)', 'dt)', 'ct"'], entries: ['move.till-char', 'delete.to-char', 'change.to-char'] },
  { id: 'T', cat: 'find', arg: 'char', ex: ['T(', 'dT('], entries: ['move.till-char'] },
  { id: 'y', cat: 'yank', arg: 'motion', ex: ['yy', 'yw', 'yiw', 'y$'], entries: ['copy.line', 'copy.word', 'copy.to-line-end', 'register.clipboard'] },
  { id: 'Y', cat: 'yank', ex: ['Y', '3Y'], entries: ['copy.line'] },
  { id: 'u', cat: 'undo', ex: ['u', '3u', '<C-r>'], entries: ['undo.undo', 'undo.redo', 'undo.time'] },
  { id: 'U', cat: 'undo', ex: ['U'], entries: ['undo.line', 'visual.case'] },
  { id: 'i', cat: 'insert', insert: true, ex: ['i', 'ciw', 'di"'], entries: ['insert.before', 'textobj.word', 'textobj.quotes'] },
  { id: 'I', cat: 'insert', insert: true, ex: ['I', '<C-v>jjI'], entries: ['insert.line-start', 'visual.block-insert'] },
  { id: 'o', cat: 'insert', insert: true, ex: ['o', '3o'], entries: ['insert.line-below', 'visual.swap-end'] },
  { id: 'O', cat: 'insert', insert: true, ex: ['O'], entries: ['insert.line-above'] },
  { id: 'p', cat: 'yank', ex: ['p', '"ap', '"+p', 'xp'], entries: ['copy.paste-after', 'register.paste-from', 'copy.swap-chars', 'copy.duplicate-line'] },
  { id: 'P', cat: 'yank', ex: ['P', '"0P'], entries: ['copy.paste-before', 'register.yank-zero'] },
  { id: '[', cat: 'prefix', arg: 'next', ex: ['[(', '[{', '[['] },
  { id: '{', cat: 'motion', ex: ['{', 'd{'], entries: ['move.paragraph', 'textobj.paragraph'] },
  { id: ']', cat: 'prefix', arg: 'next', ex: ['])', ']}', ']]'] },
  { id: '}', cat: 'motion', ex: ['}', 'd}', 'y}'], entries: ['move.paragraph', 'textobj.paragraph'] },
  { id: '\\', cat: 'other', ex: [] },
  { id: '|', cat: 'motion', ex: ['|', '20|'] },

  // ---------- 第二排字母 ----------
  { id: 'a', cat: 'insert', insert: true, ex: ['a', 'daw', 'ca"'], entries: ['insert.after', 'textobj.word', 'textobj.quotes'] },
  { id: 'A', cat: 'insert', insert: true, ex: ['A', 'A;<Esc>'], entries: ['insert.line-end', 'visual.block-append'] },
  { id: 's', cat: 'change', insert: true, ex: ['s', '3s'], entries: ['change.char'] },
  { id: 'S', cat: 'change', insert: true, ex: ['S'], entries: ['change.line'] },
  { id: 'd', cat: 'delete', arg: 'motion', ex: ['dd', 'dw', 'diw', 'dG'], entries: ['delete.line', 'delete.word', 'delete.inner-word', 'delete.to-file-end', 'delete.all'] },
  { id: 'D', cat: 'delete', ex: ['D'], entries: ['delete.to-line-end'] },
  { id: 'f', cat: 'find', arg: 'char', ex: ['fx', 'df,', ';'], entries: ['move.find-char', 'delete.to-char', 'move.repeat-find'] },
  { id: 'F', cat: 'find', arg: 'char', ex: ['Fx', 'dF('], entries: ['move.find-char'] },
  { id: 'g', cat: 'prefix', arg: 'next', ex: ['gg', 'gv', 'gi', 'gd', 'gUiw', 'gt'], entries: ['jump.file-start', 'visual.reselect', 'insert.last-position', 'jump.definition', 'change.case-motion', 'window.tab-switch'] },
  { id: 'G', cat: 'motion', ex: ['G', '50G', 'dG', 'ggVG'], entries: ['jump.file-end', 'jump.line', 'delete.to-file-end', 'visual.select-all'] },
  { id: 'h', cat: 'motion', ex: ['h', '5h'], entries: ['move.hjkl'] },
  { id: 'H', cat: 'motion', ex: ['H', 'dH'], entries: ['move.screen'] },
  { id: 'j', cat: 'motion', ex: ['j', '5j', 'dj'], entries: ['move.hjkl'] },
  { id: 'J', cat: 'change', ex: ['J', '3J', 'gJ'], entries: ['change.join', 'visual.join'] },
  { id: 'k', cat: 'motion', ex: ['k', '5k', 'dk'], entries: ['move.hjkl'] },
  { id: 'K', cat: 'other', ex: ['K'], entries: ['rescue.man-page'] },
  { id: 'l', cat: 'motion', ex: ['l', '5l'], entries: ['move.hjkl'] },
  { id: 'L', cat: 'motion', ex: ['L', 'dL'], entries: ['move.screen'] },
  { id: ';', cat: 'find', ex: [';', 'fx;;'], entries: ['move.repeat-find'] },
  { id: ':', cat: 'mode', arg: 'cmd', ex: [':w', ':q', ':%s/foo/bar/g', ':10'], entries: ['modes.cmdline', 'file.save', 'file.save-quit', 'search.replace-all'] },
  { id: "'", cat: 'register', arg: 'mark', ex: ["'a", "''", "d'a"], entries: ['jump.to-mark', 'jump.last-position'] },
  { id: '"', cat: 'register', arg: 'reg', ex: ['"ayy', '"ap', '"+y', '"_d'], entries: ['register.yank-to', 'register.paste-from', 'register.clipboard', 'register.blackhole'] },

  // ---------- 第三排字母 ----------
  { id: 'z', cat: 'prefix', arg: 'next', ex: ['zz', 'zt', 'zb', 'za'], entries: ['move.scroll-cursor'] },
  { id: 'Z', cat: 'prefix', arg: 'next', ex: ['ZZ', 'ZQ'], entries: ['file.save-quit', 'file.force-quit'] },
  { id: 'x', cat: 'delete', ex: ['x', '5x', 'xp'], entries: ['delete.char', 'copy.swap-chars'] },
  { id: 'X', cat: 'delete', ex: ['X', '3X'], entries: ['delete.char-before'] },
  { id: 'c', cat: 'change', arg: 'motion', insert: true, ex: ['cw', 'ciw', 'ci"', 'cc'], entries: ['change.word', 'change.inner-word', 'change.inner-quotes', 'change.line'] },
  { id: 'C', cat: 'change', insert: true, ex: ['C'], entries: ['change.to-line-end'] },
  { id: 'v', cat: 'mode', ex: ['v', 'viw', 'vip'], entries: ['modes.visual', 'visual.operate'] },
  { id: 'V', cat: 'mode', ex: ['V', 'Vjd', 'ggVG'], entries: ['modes.visual-line', 'visual.select-all'] },
  { id: 'b', cat: 'motion', ex: ['b', '3b', 'db'], entries: ['move.word-back'] },
  { id: 'B', cat: 'motion', ex: ['B', 'dB'], entries: ['move.word-back'] },
  { id: 'n', cat: 'find', ex: ['n', 'dn'], entries: ['search.next'] },
  { id: 'N', cat: 'find', ex: ['N'], entries: ['search.next'] },
  { id: 'm', cat: 'register', arg: 'mark', ex: ['ma', "'a", "d'a"], entries: ['jump.set-mark', 'jump.to-mark', 'jump.marks-list'] },
  { id: 'M', cat: 'motion', ex: ['M'], entries: ['move.screen'] },
  { id: ',', cat: 'find', ex: [',', 'fx,'], entries: ['move.repeat-find'] },
  { id: '<', cat: 'change', arg: 'motion', ex: ['<<', '3<<', '<ip'], entries: ['change.indent', 'visual.indent'] },
  { id: '.', cat: 'undo', ex: ['.', '3.', 'n.'], entries: ['undo.repeat'] },
  { id: '>', cat: 'change', arg: 'motion', ex: ['>>', '3>>', '>ip'], entries: ['change.indent', 'visual.indent'] },
  { id: '/', cat: 'find', arg: 'pattern', ex: ['/foo', '/\\cfoo', 'd/foo'], entries: ['search.forward', 'search.ignore-case', 'search.whole-word'] },
  { id: '?', cat: 'find', arg: 'pattern', ex: ['?foo', 'd?foo'], entries: ['search.backward'] },
];

export const KEYMAP_FUNCS: ReadonlyMap<string, KeyFunc> = new Map(FUNCS.map((f) => [f.id, f]));

/** 某个键在 keymap.json 里用哪个键名取文字 */
export const textId = (f: KeyFunc) => f.text ?? f.id;

// ---------- 光标与导航 ----------

/** 光标：第几排、这一排里第几个可交互的键、上半格（Shift）还是下半格 */
export interface KeymapPos {
  row: number;
  col: number;
  upper: boolean;
}

type Real = { lower: string; upper?: string; w?: number };
const isReal = (k: KeyCap): k is Real => !('gap' in k);

/** 每排可交互的键，以及键中心的横向位置（单位：键宽） */
export const KEYMAP_GRID: { keys: Real[]; centers: number[] }[] = KEYMAP_ROWS.map((row) => {
  const keys: Real[] = [];
  const centers: number[] = [];
  let x = 0;
  for (const k of row) {
    const w = 'gap' in k ? k.gap : (k.w ?? 1);
    if (isReal(k)) {
      keys.push(k);
      centers.push(x + w / 2);
    }
    x += w;
  }
  return { keys, centers };
});

/** 光标处的按键 id */
export function keyAt(pos: KeymapPos): string {
  const k = KEYMAP_GRID[pos.row]?.keys[pos.col];
  if (!k) return '';
  return pos.upper && k.upper ? k.upper : k.lower;
}

/** 按键 id 所在位置（直接在键盘上打字时跳过去用） */
export function findKey(id: string): KeymapPos | undefined {
  for (let row = 0; row < KEYMAP_GRID.length; row++) {
    const col = KEYMAP_GRID[row].keys.findIndex((k) => k.lower === id || k.upper === id);
    if (col >= 0) return { row, col, upper: KEYMAP_GRID[row].keys[col].upper === id };
  }
  return undefined;
}

/** 某排横向最近的键；一样近时往下走偏右、往上走偏左（与键盘错位一致：e → d → c） */
function nearestCol(row: number, x: number, preferRight: boolean): number {
  const cs = KEYMAP_GRID[row].centers;
  let best = 0;
  for (let i = 1; i < cs.length; i++) {
    const d = Math.abs(cs[i] - x) - Math.abs(cs[best] - x);
    if (d < 0 || (d === 0 && preferRight)) best = i;
  }
  return best;
}

/**
 * 方向键移动。左右在同一排里移动（保持大小写）；
 * 上下按屏幕上的顺序走：第 r 排上半格 → 第 r 排下半格 → 第 r+1 排上半格……换排时找横向最近的键。
 */
export function moveKeymap(pos: KeymapPos, dir: 'left' | 'right' | 'up' | 'down'): KeymapPos {
  const rows = KEYMAP_GRID.length;
  const fix = (p: KeymapPos): KeymapPos => ({ ...p, upper: p.upper && !!KEYMAP_GRID[p.row].keys[p.col].upper });
  const n = KEYMAP_GRID[pos.row].keys.length;
  const x = KEYMAP_GRID[pos.row].centers[pos.col];
  switch (dir) {
    case 'left':
      return fix({ ...pos, col: Math.max(0, pos.col - 1) });
    case 'right':
      return fix({ ...pos, col: Math.min(n - 1, pos.col + 1) });
    case 'up': {
      if (!pos.upper && KEYMAP_GRID[pos.row].keys[pos.col].upper) return { ...pos, upper: true };
      if (pos.row === 0) return pos;
      return { row: pos.row - 1, col: nearestCol(pos.row - 1, x, false), upper: false };
    }
    case 'down': {
      if (pos.upper) return { ...pos, upper: false };
      if (pos.row === rows - 1) return pos;
      return fix({ row: pos.row + 1, col: nearestCol(pos.row + 1, x, true), upper: true });
    }
  }
}
