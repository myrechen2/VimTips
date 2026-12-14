// 搜索与反查模块的公共类型。UI 只依赖这里和 index.ts 导出的 search()。
import type { ContentBundle, Entry } from '../content/types';

/** keyword：按意思搜；keys：按键反查；both：两种都做（按键解析卡片在上，关键词结果在下） */
export type SearchMode = 'keyword' | 'keys' | 'both';

export type ChipKind =
  | 'register'
  | 'count'
  | 'operator'
  | 'motion'
  | 'textobj'
  | 'command'
  | 'arg'
  | 'range'
  | 'flag'
  | 'pattern'
  | 'option'
  | 'unknown';

/** 解析卡片里的一个小块，如 `3w` → 「向后 3 个单词」 */
export interface Chip {
  text: string;
  label: string;
  kind: ChipKind;
}

/** 一条命令的解析结果。输入可能包含多条命令（如 ggdG），每条一个 unit */
export interface ParseUnit {
  kind: 'normal' | 'ex' | 'search';
  chips: Chip[];
  /** 用语言文件里的句子模板拼出的一句话；无法完整解析时为空字符串 */
  sentence: string;
  /** 全部识别为 true；含「未识别」部分为 false */
  ok: boolean;
  /** 这条命令对应的原始按键（写法统一后），用于逐条精确匹配条目 */
  source?: string;
  /** 进入插入模式后输入了文字但没有按 <Esc> 结束（模式判断时不算「一条完整命令」，避免 split 这类英文单词被当成按键） */
  open?: boolean;
  /** 「操作符 + 范围」结构，与条目的 grammar 字段同义（范围：动作或文本对象的按键，整行为 line），用于找相关条目 */
  grammar?: { operator: string; range: string };
}

export interface KeyParse {
  input: string;
  /** 写法统一后的按键，如 Ctrl+v → <C-v> */
  normalized: string;
  units: ParseUnit[];
  /** 整个输入都被识别 */
  complete: boolean;
}

/** 精确匹配：输入与某条目的主按键或变体模板一致 */
export interface ExactMatch {
  entryId: string;
  /** 命中变体时为变体 id；命中主按键时为空 */
  variantId?: string;
  template: string;
  /** 占位符的实际值，如 { n: '5' } */
  values: Record<string, string>;
  /** 占位符已替换的说明，如「从当前行开始删除 5 行」 */
  text: string;
}

export interface SearchResult {
  entry: Entry;
  score: number;
  via: 'keyword' | 'keys';
  /** 需要在预览里高亮的变体（如「删除3行」高亮 {n}dd） */
  variantId?: string;
  /** 变体占位符的值，如 { n: '3' } */
  values?: Record<string, string>;
}

export interface SearchContext {
  bundle: ContentBundle;
  favorites: ReadonlySet<string>;
  /** 最近使用的条目 id，新的在前 */
  recent: readonly string[];
  /** Mod+M 强制的搜索模式；不设则自动判断 */
  forcedMode?: 'keyword' | 'keys';
  /** 是否隐藏「进阶」条目 */
  hideAdvanced?: boolean;
}

export interface SearchOutput {
  mode: SearchMode;
  /** 按键模式 / both 时的解析卡片 */
  parse?: KeyParse;
  results: SearchResult[];
}
