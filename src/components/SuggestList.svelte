<script lang="ts">
  // 搜索下拉：像浏览器地址栏的联想列表，在搜索框正下方。
  // 与主区域（分类、列表、预览）无关：收起时它撑开窗口，展开时它盖在主区域上面，行为一致。
  // 键盘：↑↓ / Ctrl+N/P / Tab 选择，Enter 打开详情，Mod+Enter 复制，Esc 清空（见 keyboard/dispatch.ts）。
  import { tick } from 'svelte';
  import { app } from '../stores/app.svelte';
  import { favorites } from '../stores/userdata.svelte';
  import { t } from '../lib/i18n.svelte';
  import { fill } from '../lib/format';
  import type { SearchResult } from '../search/types';
  import Keys from './Keys.svelte';
  import ParseCard from './ParseCard.svelte';

  let { overlay = false }: { overlay?: boolean } = $props();

  /** 命中了带数字的变体（如「删除3行」→ 3dd）时显示变体的写法和说明 */
  function variantText(r: SearchResult): string | undefined {
    if (!r.variantId || !r.values) return;
    const v = r.entry.variants.find((x) => x.id === r.variantId);
    return v ? fill(v.text, r.values) : undefined;
  }

  $effect(() => {
    // 选中项滚动到可见
    void app.suggestIndex;
    void app.suggestions;
    tick().then(() => document.querySelector('[data-suggest] li.selected')?.scrollIntoView({ block: 'nearest' }));
  });
</script>

<div id="vimtips-suggest" class="suggest" class:overlay data-suggest role="listbox" aria-label={t('search.suggestions')}>
  {#if app.output.parse}<ParseCard parse={app.output.parse} />{/if}
  <ul>
    {#each app.suggestions as r, i (r.entry.id)}
      {@const vt = variantText(r)}
      <li class:selected={i === app.suggestIndex} role="option" aria-selected={i === app.suggestIndex}>
        <button
          tabindex="-1"
          onmousedown={(e) => e.preventDefault()}
          onmousemove={() => (app.suggestIndex = i)}
          onclick={() => ((app.suggestIndex = i), app.openDetail(r.entry.id))}
        >
          <Keys keys={app.keysToCopy(r)} small />
          <span class="title">{r.entry.title}</span>
          <span class="summary">{vt ?? r.entry.summary}</span>
          {#if r.entry.user}<span class="tag user">{t('tag.custom')}</span>{/if}
          {#if favorites.has(r.entry.id)}<span class="star" title={t('detail.favorited')}>★</span>{/if}
          <span class="tag">{t(`modeTag.${r.entry.mode}`)}</span>
        </button>
      </li>
    {:else}
      <li class="empty">{t('search.noResults')}</li>
    {/each}
  </ul>
</div>

<style>
  .suggest { overflow-y: auto; background: var(--bg); max-height: 24em; border-bottom: 1px solid var(--border); }
  /* 展开时盖在主区域上面 */
  .suggest.overlay {
    position: absolute; top: 0; left: 0; right: 0; z-index: 10; max-height: min(80%, 30em);
    border: 1px solid var(--border); border-top: none; border-radius: 0 0 10px 10px;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
  }
  ul { list-style: none; margin: 0; padding: 4px; }
  button { display: flex; gap: 8px; align-items: center; width: 100%; padding: 5px 8px; border-radius: 6px; text-align: left; }
  li.selected button { background: var(--selected); }
  .title { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .summary { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); font-size: 0.85em; }
  .tag { font-size: 0.75em; color: var(--muted); border: 1px solid var(--border); border-radius: 4px; padding: 0 4px; white-space: nowrap; }
  .tag.user { color: var(--warn); border-color: var(--warn); }
  .star { color: var(--accent); }
  .empty { color: var(--muted); padding: 8px 12px; }
</style>
