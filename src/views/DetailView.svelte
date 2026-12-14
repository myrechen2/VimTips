<script lang="ts">
  // 详情视图：按键与标题、完整说明、所有变体、例子（前后对照）、常见误区、相关条目。
  // 字母由来与记忆法放在单独的页面（按 o 打开），这里只提示有哪些字母可看。
  import { tick } from 'svelte';
  import { app } from '../stores/app.svelte';
  import { favorites } from '../stores/userdata.svelte';
  import { t } from '../lib/i18n.svelte';
  import { renderMarkdown } from '../lib/markdown';
  import Keys from '../components/Keys.svelte';

  const e = $derived(app.detail);
  const originKeys = $derived(e ? [...new Set(e.origin.map((o) => o.key))].join('  ') : '');

  let scroller = $state<HTMLElement>();
  $effect(() => {
    // 换条目时回到顶部
    void app.detailId;
    scroller?.scrollTo({ top: 0 });
  });
  $effect(() => {
    // Tab 选中的相关条目滚动到可见
    void app.relatedFocus;
    tick().then(() => scroller?.querySelector('.related .focused')?.scrollIntoView({ block: 'nearest' }));
  });
</script>

{#if e}
  <article class="detail" data-scroll bind:this={scroller}>
    <header>
      <Keys keys={e.keys.join('  ')} />
      <h1>{e.title}</h1>
      <span class="tag">{t(`modeTag.${e.mode}`)} · {t(`level.${e.level}`)}{#if e.user} · {t('tag.custom')}{/if}</span>
      {#if favorites.has(e.id)}<span class="star" title={t('detail.favorited')}>★</span>{/if}
    </header>
    <p class="summary">{e.summary}</p>
    {#if e.details}<section><h3>{t('detail.details')}</h3><div class="md">{@html renderMarkdown(e.details)}</div></section>{/if}

    {#if e.variants.length}
      <section>
        <h3>{t('detail.variants')}</h3>
        <table>
          <tbody>
            {#each e.variants as v (v.id)}
              <tr><td><Keys keys={v.keys} small /></td><td>{v.text}</td><td>{#if v.example}<Keys keys={v.example} small />{/if}</td></tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/if}

    {#if e.examples.length}
      <section>
        <h3>{t('detail.examples')}</h3>
        {#each e.examples as ex, i (i)}
          <div class="example">
            <Keys keys={ex.keys} />
            {#if ex.note}<p>{ex.note}</p>{/if}
            {#if ex.before !== undefined}
              <div class="ba">
                <figure><figcaption>{t('detail.before')}</figcaption><pre>{ex.before}</pre></figure>
                <figure><figcaption>{t('detail.after')}</figcaption><pre>{ex.after ?? ''}</pre></figure>
              </div>
            {/if}
          </div>
        {/each}
      </section>
    {/if}

    {#if e.pitfalls.length}
      <section><h3>{t('detail.pitfalls')}</h3><ul>{#each e.pitfalls as p, i (i)}<li>{p}</li>{/each}</ul></section>
    {/if}

    {#if e.origin.length}
      <button class="origin-link" tabindex="-1" onclick={() => app.open('origin')}>
        <span>{t('detail.originHint', { keys: originKeys })}</span>
        <kbd>o</kbd><span class="muted">{t('detail.originOpen')}</span>
      </button>
    {/if}

    {#if app.detailTargets.length}
      <section>
        <h3>{t('detail.related')} <small class="muted">{t('detail.relatedHint')}</small></h3>
        <div class="related">
          {#each app.detailTargets as r, i (r.id)}
            <button class:focused={i === app.relatedFocus} tabindex="-1" onclick={() => app.openDetail(r.id)}>
              <Keys keys={r.keys[0]} small /> {r.title}
            </button>
          {/each}
        </div>
      </section>
    {/if}
  </article>
{/if}

<style>
  .detail { overflow-y: auto; padding: 10px 18px 18px; flex: 1; }
  header { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  h1 { font-size: 1.2em; margin: 0; }
  h3 { font-size: 0.85em; color: var(--muted); font-weight: 500; margin: 14px 0 4px; }
  h3 small { font-weight: 400; margin-left: 6px; }
  .summary { margin: 8px 0; }
  .tag { color: var(--muted); font-size: 0.8em; }
  .star { color: var(--accent); }
  table { border-collapse: collapse; }
  td { padding: 3px 10px 3px 0; vertical-align: top; }
  .example { margin-bottom: 8px; }
  .example p { margin: 4px 0; }
  .ba { display: flex; gap: 12px; }
  figure { margin: 4px 0; flex: 1; min-width: 0; }
  figcaption { font-size: 0.75em; color: var(--muted); }
  pre { font-family: var(--mono); background: var(--card); border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px; margin: 2px 0; overflow-x: auto; }
  .md :global(code) { font-family: var(--mono); background: var(--kbd-bg); border-radius: 4px; padding: 0 4px; }
  .origin-link { display: flex; align-items: center; gap: 6px; margin-top: 14px; padding: 6px 10px; width: 100%; text-align: left; border: 1px dashed var(--border); border-radius: 8px; }
  .origin-link kbd { font-family: var(--mono); border: 1px solid var(--border); border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; background: var(--kbd-bg); }
  .related { display: flex; flex-wrap: wrap; gap: 6px; }
  .related button { border: 1px solid var(--border); border-radius: 6px; padding: 3px 8px; }
  .related button.focused { outline: 2px solid var(--accent); background: var(--selected); }
  .muted { color: var(--muted); }
</style>
