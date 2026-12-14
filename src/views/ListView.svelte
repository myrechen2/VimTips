<script lang="ts">
  // 列表视图：左栏分类、中栏结果、右栏预览。钉住后的紧凑模式隐藏左右栏。
  // 预览只放一句话说明、变体和一两个例子；字母由来等深度内容在详情 / 字母由来页。
  import { tick } from 'svelte';
  import { app, CUSTOM_CATEGORY, FIXED_CATEGORIES } from '../stores/app.svelte';
  import { favorites } from '../stores/userdata.svelte';
  import { t } from '../lib/i18n.svelte';
  import { fill } from '../lib/format';
  import Keys from '../components/Keys.svelte';
  import ParseCard from '../components/ParseCard.svelte';

  const mod = $derived(app.isMac ? '⌘' : 'Ctrl');
  const fixed: readonly string[] = FIXED_CATEGORIES;
  const catName = (id: string) =>
    fixed.includes(id) || id === CUSTOM_CATEGORY ? t(`category.${id}`) : (app.bundle?.categories.find((c) => c.id === id)?.name ?? id);
  const catDesc = (id: string) => app.bundle?.categories.find((c) => c.id === id)?.desc ?? '';

  const emptyText = $derived.by(() => {
    if (app.query.trim()) return t('search.noResults');
    if (app.category === 'favorites') return t('search.favoritesEmpty', { mod });
    if (app.category === 'recent') return t('search.recentEmpty');
    return t('search.categoryEmpty');
  });

  /** 「全部」且搜索框为空时，前几条是最近使用 */
  const recentTop = $derived(
    !app.query.trim() && app.category === 'all' && app.settings?.recentEnabled !== false ? new Set(app.recentTop) : new Set<string>(),
  );

  $effect(() => {
    // 选中项滚动到可见
    void app.selected;
    void app.results;
    tick().then(() => document.querySelector('[data-results] li.selected')?.scrollIntoView({ block: 'nearest' }));
  });
  $effect(() => {
    void app.category;
    document.querySelector('.cats button.active')?.scrollIntoView({ block: 'nearest' });
  });

  function focusInput() {
    document.querySelector<HTMLInputElement>('[data-search-input]')?.focus();
  }
</script>

<div class="list" class:compact={app.compact}>
  {#if !app.compact}
    <nav class="cats">
      {#each app.categoryIds as id, i (id)}
        <button
          class:active={app.category === id}
          class:fixed={fixed.includes(id)}
          title={catDesc(id)}
          onclick={() => (app.setCategory(id), focusInput())}
          tabindex="-1"
        >
          <span>{catName(id)}</span>{#if i < 10}<small>{i}</small>{/if}
        </button>
      {/each}
    </nav>
  {/if}

  <div class="middle" data-results>
    {#if app.query && app.output.parse}<ParseCard parse={app.output.parse} />{/if}
    <ul class="results">
      {#each app.results as r, i (r.entry.id)}
        <li class:selected={i === app.selected}>
          <button
            tabindex="-1"
            onclick={() => ((app.selected = i), focusInput())}
            ondblclick={() => app.openDetail(r.entry.id)}
          >
            <Keys keys={r.entry.keys[0]} small />
            <span class="title">{r.entry.title}</span>
            {#if recentTop.has(r.entry.id)}<span class="tag soft">{t('tag.recent')}</span>{/if}
            {#if r.entry.user}<span class="tag user">{t('tag.custom')}</span>{/if}
            {#if favorites.has(r.entry.id)}<span class="star" title={t('detail.favorited')}>★</span>{/if}
            <span class="tag">{t(`modeTag.${r.entry.mode}`)}</span>
          </button>
        </li>
      {:else}
        <li class="empty">{emptyText}</li>
      {/each}
    </ul>
  </div>

  {#if !app.compact}
    <aside class="preview">
      {#if app.current}
        {@const cur = app.current}
        {@const e = cur.entry}
        <h2><Keys keys={e.keys.join('  ')} /></h2>
        <p class="ptitle">{e.title}</p>
        <p>{e.summary}</p>
        {#if e.variants.length}
          <h4>{t('preview.variants')}</h4>
          <ul class="variants">
            {#each e.variants as v (v.id)}
              {@const hl = cur.variantId === v.id}
              <li class:hl>
                <Keys keys={hl && cur.values ? fill(v.keys, cur.values) : v.keys} small />
                <span>{hl && cur.values ? fill(v.text, cur.values) : v.text}</span>
              </li>
            {/each}
          </ul>
        {/if}
        {#if e.examples.length}
          <h4>{t('preview.examples')}</h4>
          {#each e.examples.slice(0, 2) as ex, i (i)}
            <div class="example"><Keys keys={ex.keys} small />{#if ex.note}<span>{ex.note}</span>{/if}</div>
          {/each}
        {/if}
        <p class="more">{t('preview.more')}</p>
      {:else}
        <p class="muted">{t('preview.empty')}</p>
      {/if}
    </aside>
  {/if}
</div>

<style>
  .list { display: grid; grid-template-columns: 140px minmax(0, 1fr) minmax(0, 1fr); min-height: 0; flex: 1; }
  .list.compact { grid-template-columns: minmax(0, 1fr); }
  .cats { overflow-y: auto; border-right: 1px solid var(--border); padding: 4px; }
  .cats button { display: flex; justify-content: space-between; width: 100%; text-align: left; padding: 4px 8px; border-radius: 6px; }
  .cats button small { color: var(--muted); }
  .cats button.active { background: var(--selected); }
  .cats button.fixed:nth-child(4) { margin-bottom: 4px; border-bottom: 1px dashed var(--border); border-radius: 6px 6px 0 0; }
  .middle { overflow-y: auto; min-width: 0; }
  .results { list-style: none; margin: 0; padding: 4px; }
  .results button { display: flex; gap: 8px; align-items: center; width: 100%; padding: 5px 8px; border-radius: 6px; text-align: left; }
  .results li.selected button { background: var(--selected); }
  .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag { font-size: 0.75em; color: var(--muted); border: 1px solid var(--border); border-radius: 4px; padding: 0 4px; white-space: nowrap; }
  .tag.soft { border-style: dashed; }
  .tag.user { color: var(--warn); border-color: var(--warn); }
  .star { color: var(--accent); }
  .empty { color: var(--muted); padding: 12px; }
  .preview { overflow-y: auto; border-left: 1px solid var(--border); padding: 8px 12px; }
  .preview h2 { margin: 4px 0; font-size: 1em; }
  .ptitle { font-weight: 600; }
  .preview h4 { margin: 10px 0 4px; color: var(--muted); font-size: 0.8em; font-weight: 500; }
  .variants { list-style: none; padding: 0; margin: 0; }
  .variants li { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
  .variants li.hl { background: var(--highlight); border-radius: 4px; }
  .example { display: flex; gap: 8px; align-items: baseline; margin: 2px 0; }
  .more { margin-top: 12px; font-size: 0.8em; color: var(--muted); }
  .muted { color: var(--muted); }
</style>
