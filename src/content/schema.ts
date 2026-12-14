// 内容数据的结构定义（zod）。构建脚本和运行时加载自定义条目共用。
import { z } from 'zod';

export const MODES = ['normal', 'insert', 'visual', 'visual-line', 'visual-block', 'cmdline'] as const;
export const LEVELS = ['basic', 'common', 'advanced'] as const;
export const ORIGIN_KINDS = ['etymology', 'mnemonic'] as const;

/** 条目 id：「分类.名称」，只用小写字母、数字、连字符和点 */
const entryId = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/, 'id 必须形如 category.name');

export const variantSchema = z.object({
  id: z.string().min(1),
  /** 带占位符的按键模板：{n} {char} {reg} {mark} {pattern} {text} {file} {cmd} {a} {b} {c} {motion} {option} */
  keys: z.string().min(1),
  /** 示例写法，如 3dd */
  example: z.string().optional(),
  /** 变体也可以指向一个独立条目 */
  ref: entryId.optional(),
});

/** 语言无关部分（content/entries/*.yaml） */
export const entrySchema = z.object({
  id: entryId,
  categories: z.array(z.string()).min(1),
  mode: z.enum(MODES),
  level: z.enum(LEVELS),
  keys: z.array(z.string().min(1)).min(1),
  variants: z.array(variantSchema).optional(),
  related: z.array(entryId).optional(),
  grammar: z.object({ operator: z.string(), range: z.string() }).optional(),
});

export const exampleSchema = z.object({
  keys: z.string().min(1),
  before: z.string().optional(),
  after: z.string().optional(),
  note: z.string().optional(),
});

export const originSchema = z.object({
  key: z.string().min(1),
  kind: z.enum(ORIGIN_KINDS),
  word: z.string().optional(),
  note: z.string().min(1),
});

/** 每种语言一份的文字（content/locales/<语言>/*.yaml） */
export const entryTextSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  keywords: z.array(z.string()).optional(),
  variants: z.record(z.string(), z.string()).optional(),
  examples: z.array(exampleSchema).optional(),
  origin: z.array(originSchema).optional(),
  details: z.string().optional(),
  pitfalls: z.array(z.string()).optional(),
});

export const categoryTextSchema = z.object({ name: z.string().min(1), desc: z.string().min(1) });

export type EntryDef = z.infer<typeof entrySchema>;
export type EntryText = z.infer<typeof entryTextSchema>;

// ---------- 自定义条目（user-entries.yaml） ----------
// 文字可以直接写字符串（只一种语言），也可以写成 {zh-CN: ..., en: ...}

const localized = <T extends z.ZodTypeAny>(inner: T) => z.union([inner, z.record(z.string(), inner)]);

export const userEntrySchema = entrySchema
  .omit({ id: true, variants: true })
  .extend({
    id: z.string().regex(/^user\.[a-z0-9][a-z0-9.-]*$/, '自定义条目 id 必须以 user. 开头 / id must start with "user."'),
    variants: z
      .array(variantSchema.extend({ text: localized(z.string()).optional() }))
      .optional(),
    title: localized(z.string().min(1)),
    summary: localized(z.string().min(1)),
    keywords: localized(z.array(z.string())).optional(),
    details: localized(z.string()).optional(),
    pitfalls: localized(z.array(z.string())).optional(),
    examples: z.array(exampleSchema).optional(),
  });

export const userEntriesSchema = z.array(userEntrySchema);
export type UserEntryDef = z.infer<typeof userEntrySchema>;
