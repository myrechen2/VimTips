// 规范化：关键词搜索的文本规范化、按键写法统一。

/** 全角 ASCII（！到～）转半角，全角空格转半角 */
export function toHalfWidth(s: string): string {
  return s
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ');
}

const CJK = /[㐀-鿿豈-﫿]/;
export const hasCJK = (s: string): boolean => CJK.test(s);

/** 关键词搜索用：转小写、全角转半角、去掉中文之间的空格、合并空白 */
export function normalizeText(s: string): string {
  return toHalfWidth(s)
    .toLowerCase()
    .replace(/([㐀-鿿])\s+(?=[㐀-鿿])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 按键写法统一：Ctrl+v、ctrl-v、^V、C-v → <C-v>；Esc → <Esc>；Enter → <CR>；全角转半角。
 * 只做写法统一，不改变按键含义；大小写敏感（dG 和 dg 不同）。
 */
export function normalizeKeys(input: string): string {
  let s = toHalfWidth(input.trim());
  // <c-v> / <C-V> / <ctrl-v>
  s = s.replace(/<(?:c|ctrl)-(.)>/gi, (_, k: string) => `<C-${k.toLowerCase()}>`);
  // Ctrl+v / ctrl-v / Ctrl v
  s = s.replace(/ctrl[+\- ]([a-z\[\]])/gi, (_, k: string) => `<C-${k.toLowerCase()}>`);
  // C-v（前面不是字母或 <）
  s = s.replace(/(^|[^A-Za-z<])C-([a-zA-Z\[\]])/g, (_, p: string, k: string) => `${p}<C-${k.toLowerCase()}>`);
  // ^V（^ 加大写字母，终端里的写法）；^[ 是 Esc
  s = s.replace(/\^\[/g, '<Esc>');
  s = s.replace(/\^([A-Z])/g, (_, k: string) => `<C-${k.toLowerCase()}>`);
  s = s.replace(/<esc(?:ape)?>/gi, '<Esc>').replace(/^esc(?:ape)?$/i, '<Esc>');
  s = s.replace(/<(?:cr|enter|return)>/gi, '<CR>').replace(/^(?:enter|return)$/i, '<CR>');
  s = s.replace(/<space>/gi, '<Space>').replace(/<tab>/gi, '<Tab>');
  return s;
}

/** 把按键串切成按键记号：<C-v>、<Esc> 等算一个，其余每个字符一个 */
export function tokenizeKeys(keys: string): string[] {
  return keys.match(/<[A-Za-z][A-Za-z0-9-]*>|<[A-Z]-.>|[\s\S]/g) ?? [];
}

/** 中文按相邻两字切片（单字时就是它自己），英文按单词切分 */
export function slices(q: string): string[] {
  const out: string[] = [];
  for (const part of normalizeText(q).match(/[㐀-鿿]+|[a-z0-9]+|[^\s㐀-鿿a-z0-9]+/g) ?? []) {
    if (hasCJK(part)) {
      if (part.length === 1) out.push(part);
      for (let i = 0; i + 1 < part.length; i++) out.push(part.slice(i, i + 2));
    } else {
      out.push(part);
    }
  }
  return out;
}
