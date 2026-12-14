// 界面文字国际化：i18next + src/locales/<语言>/ui.json。
// `t()` 读取响应式的 locale，所以语言切换后界面自动刷新，无需重启。
import i18next from 'i18next';
import zhCN from '../locales/zh-CN/ui.json';
import en from '../locales/en/ui.json';
import { LOCALES, type Locale } from '../content/types';

export { LOCALES };

i18next.init({
  lng: 'zh-CN',
  // 缺失回退：当前语言 → en → zh-CN
  fallbackLng: ['en', 'zh-CN'],
  resources: { 'zh-CN': { translation: zhCN }, en: { translation: en } },
  interpolation: { escapeValue: false },
  initAsync: false,
  saveMissing: import.meta.env.DEV,
  missingKeyHandler: (lngs, _ns, key) => console.warn(`[i18n] 缺少文字 ${lngs.join(',')}: ${key}`),
});

class I18nState {
  locale = $state<Locale>('zh-CN');

  set(locale: Locale) {
    this.locale = locale;
    i18next.changeLanguage(locale);
    document.documentElement.lang = locale;
  }
}

export const i18n = new I18nState();

export function t(key: string, options?: Record<string, unknown>): string {
  // 读取 i18n.locale 建立响应式依赖
  return i18next.t(key, { lng: i18n.locale, ...options });
}
