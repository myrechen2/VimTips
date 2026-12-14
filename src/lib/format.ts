/** 把模板里的 {name} 换成实际值；没有对应值的占位符原样保留 */
export function fill(template: string, values: Record<string, string | number | undefined>): string {
  return template.replace(/\{([a-zA-Z]+)\}/g, (m, k: string) => (values[k] === undefined ? m : String(values[k])));
}
