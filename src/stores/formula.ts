// 组合公式矩阵：格子 = 操作符 + 范围。找出对应的条目，找不到时交给按键解析。
import type { ContentBundle, Entry } from '../content/types';

export interface FormulaCell {
  /** 拼出的命令，如 dw */
  keys: string;
  operator: string;
  range: string;
  /** 对应的条目（没有时为空，Enter 会把命令填进搜索框做按键解析） */
  entry?: Entry;
  /** 命中的变体 id */
  variantId?: string;
  /** 格子里显示的一句话含义：变体文字 > 条目标题 > 空 */
  text: string;
}

export function resolveCell(bundle: ContentBundle, operator: string, range: string): FormulaCell {
  const keys = operator + range;
  const base = { keys, operator, range };
  const byGrammar = bundle.entries.find((e) => e.grammar?.operator === operator && e.grammar?.range === range);
  if (byGrammar) return { ...base, entry: byGrammar, text: byGrammar.title };
  const byKeys = bundle.entries.find((e) => e.keys.includes(keys));
  if (byKeys) return { ...base, entry: byKeys, text: byKeys.title };
  for (const e of bundle.entries) {
    const v = e.variants.find((x) => x.keys === keys || x.example === keys);
    if (v) {
      const target = v.ref ? bundle.entries.find((x) => x.id === v.ref) : undefined;
      if (target) return { ...base, entry: target, text: target.title };
      return { ...base, entry: e, variantId: v.id, text: v.text };
    }
  }
  return { ...base, text: '' };
}

export function buildMatrix(bundle: ContentBundle): FormulaCell[][] {
  const { operators, ranges } = bundle.formula.matrix;
  return operators.map((op) => ranges.map((r) => resolveCell(bundle, op, r)));
}
