<script lang="ts">
  // 列表视图：左栏分类、中栏结果、右栏预览。钉住后的紧凑模式隐藏左右栏。
  import { app } from '../stores/app.svelte';
  import { favorites } from '../stores/userdata.svelte';
  import { t } from '../lib/i18n.svelte';
  import { fill } from '../lib/format';
  import Keys from '../components/Keys.svelte';
  import ParseCard from '../components/ParseCard.svelte';

  const compact = $derived(app.pinned && !!app.settings?.compact);
  const catName = (id: string) =>
    ['all', 'favorites', 'recent', 'formula'].includes(id) ? t(`category.${id}`) : (app.bundle?.categories.find((c) => c.id === id)?.name ?? id);

  $effect(() => {
    // 选中项滚动到可见
    void app.selected;
    document.querySelector('.results li.selected')?.scrollIntoView({ block: 'nearest' });
  });
</script>

<div class="list" class:compact>
  {#if !compact}
    <nav class="cats">
      {#each app.categoryIds as id, i (id)}
        <button class:active={app.category === id && app.view === 'list'} onclick={() => app.setCategory(id)} tabindex="-1">
          <span>{catName(id)}</span>{#if i < 10}<small>{i}</small>{/if}
        </button>
      {/each}
    </nav>
  {/if}

  <div class="middle">
    {#if app.query && app.output.parse}<ParseCard parse={app.output.parse} />{/if}
    <ul class="results">
      {#each app.results as r, i (r.entry.id)}
        <li class:selected={i === app.selected}>
          <button tabindex="-1" onclick={() => (app.selected = i)} ondblclick={() => app.openDetail(r.entry.id)}>
            <Keys keys={r.entry.keys[0]} small />
            <span class="title">{r.entry.title}</span>
            {#if favorites.has(r.entry.id)}<span class="star">★</span>{/if}
            <span class="tag">{t(`modeTag.${r.entry.mode}`)}</span>
          </button>
        </li>
      {:else}
        {#if app.query}<li class="empty">{t('search.noResults')}</li>{/if}
      {/each}
    </ul>
  </div>

  {#if !compact}
    <aside class="preview">
      {#if app.current}
        {@const e = app.current.entry}
        <h2><Keys keys={e.keys.join('  ')} /></h2>
        <p class="ptitle">{e.title}</p>
        <p>{e.summary}</p>
        {#if e.variants.length}
          <h4>{t('preview.variants')}</h4>
          <ul class="variants">
            {#each e.variants as v (v.id)}
              {@const hl = app.current.variantId === v.id}
              <li class:hl>
                <Keys keys={hl && app.current.values ? fill(v.keys, app.current.values) : v.keys} small />
                <span>{hl && app.current.values ? fill(v.text, app.current.values) : v.text}</span>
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
      {:else}
        <p class="muted">{t('preview.empty')}</p>
      {/if}
    </aside>
  {/if}
</div>

<style>
  .list { display: grid; grid-template-columns: 140px 1fr 1fr; min-height: 0; flex: 1; }
  .list.compact { grid-template-columns: 1fr; }
  .cats { overflow-y: auto; border-right: 1px solid var(--border); padding: 4px; }
  .cats button { display: flex; justify-content: space-between; width: 100%; text-align: left; padding: 4px 8px; border-radius: 6px; }
  .cats button small { color: var(--muted); }
  .cats button.active { background: var(--selected); }
  .middle { overflow-y: auto; min-width: 0; }
  .results { list-style: none; margin: 0; padding: 4px; }
  .results button { display: flex; gap: 8px; align-items: center; width: 100%; padding: 5px 8px; border-radius: 6px; text-align: left; }
  .results li.selected button { background: var(--selected); }
  .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag { font-size: 0.75em; color: var(--muted); border: 1px solid var(--border); border-radius: 4px; padding: 0 4px; }
  .star { color: var(--accent); }
  .empty { color: var(--muted); padding: 12px; }
  .preview { overflow-y: auto; border-left: 1px solid var(--border); padding: 8px 12px; }
  .preview h2 { margin: 4px 0; font-size: 1em; }
  .ptitle { font-weight: 600; }
  .preview h4 { margin: 10px 0 4px; color: var(--muted); font-size: 0.8em; font-weight: 500; }
  .variants { list-style: none; padding: 0; margin: 0; }
  .variants li { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
  .variants li.hl { background: var(--highlight); border-radius: 4px; }
  .example { display: flex; gap: 8px; }
  .muted { color: var(--muted); }
</style>
