// 构建产物 src/generated/content-<语言>.json 的类型。
// 由 scripts/build-content.ts 生成，前端各模块只依赖这里的类型。
import type { EntryText, MODES, LEVELS } from './schema';

export type Locale = 'zh-CN' | 'en';
export const LOCALES: Locale[] = ['zh-CN', 'en'];
export type Mode = (typeof MODES)[number];
export type Level = (typeof LEVELS)[number];

export interface Category {
  id: string;
  order: number;
  name: string;
  desc: string;
}

export interface Variant {
  id: string;
  /** 带占位符的按键模板，如 {n}dd */
  keys: string;
  example?: string;
  ref?: string;
  /** 当前语言的说明，可含占位符，如「从当前行开始删除 {n} 行」 */
  text: string;
}

export interface Entry {
  id: string;
  categories: string[];
  mode: Mode;
  level: Level;
  keys: string[];
  variants: Variant[];
  related: string[];
  grammar?: { operator: string; range: string };
  title: string;
  summary: string;
  keywords: string[];
  examples: NonNullable<EntryText['examples']>;
  origin: NonNullable<EntryText['origin']>;
  details?: string;
  pitfalls: string[];
  /** 其他语言的标题和关键词：搜索时按一半计分，让中文界面输入英文也能搜到 */
  alt: { title: string[]; keywords: string[] };
  /** 来自 user-entries.yaml 的自定义条目 */
  user?: boolean;
}

/** 语法词典（content/grammar.yaml + 各语言含义），供按键解析器使用 */
export interface GrammarItem {
  key: string;
  /** 参数类型：char / reg / mark / pattern */
  arg?: 'char' | 'reg' | 'mark' | 'pattern';
  /** 整行类动作（如 j k G gg），影响操作范围的说明 */
  linewise?: boolean;
  /** 当前语言的文字，字段因类别而异：name / move / move1 / target / target1 / sentence / sentenceReg / count */
  text: Record<string, string>;
}

export interface ExCommand {
  /** 完整命令名，如 substitute */
  name: string;
  /** 最短缩写，如 s */
  abbr: string;
  text: Record<string, string>;
}

export interface Grammar {
  operators: GrammarItem[];
  motions: GrammarItem[];
  textobjects: GrammarItem[];
  /** 不带操作符的普通模式命令（x p u i a …） */
  normal: GrammarItem[];
  ex: ExCommand[];
  options: ExCommand[];
  /** :s 标志位 */
  flags: GrammarItem[];
  /** 搜索模式里常用的正则写法 */
  regex: GrammarItem[];
  /** 句子模板、范围说明等 */
  phrases: Record<string, string>;
}

/** 「组合公式」卡片 */
export interface Formula {
  title: string;
  sections: { heading: string; body: string }[];
  /** 矩阵的行（操作符）和列（范围） */
  matrix: { operators: string[]; ranges: string[] };
}

export interface ContentBundle {
  locale: Locale;
  categories: Category[];
  entries: Entry[];
  grammar: Grammar;
  /** 同义词组，每组第一个为规范写法 */
  synonyms: string[][];
  formula: Formula;
}
