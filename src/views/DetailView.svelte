<script lang="ts">
  // 详情视图：按键与标题、完整说明、所有变体、例子（前后对照）、字母由来、常见误区、相关条目
  import { app } from '../stores/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { renderMarkdown } from '../lib/markdown';
  import Keys from '../components/Keys.svelte';

  const e = $derived(app.entry(app.detailId));
</script>

{#if e}
  <article class="detail" data-detail-scroll>
    <header>
      <Keys keys={e.keys.join('  ')} />
      <h1>{e.title}</h1>
      <span class="tag">{t(`modeTag.${e.mode}`)} · {t(`level.${e.level}`)}</span>
    </header>
    <p>{e.summary}</p>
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
                <figure><figcaption>{t('detail.after')}</figcaption><pre>{ex.after}</pre></figure>
              </div>
            {/if}
          </div>
        {/each}
      </section>
    {/if}

    {#if e.origin.length}
      <section>
        <h3>{t('detail.origin')}</h3>
        {#each e.origin as o, i (i)}
          <p class="origin">
            <code>{o.key}</code>
            <span class="kind {o.kind}">{t(`detail.${o.kind}`)}</span>
            {#if o.word}<strong>{o.word}</strong>{/if}
            {o.note}
          </p>
        {/each}
      </section>
    {/if}

    {#if e.pitfalls.length}
      <section><h3>{t('detail.pitfalls')}</h3><ul>{#each e.pitfalls as p, i (i)}<li>{p}</li>{/each}</ul></section>
    {/if}

    {#if e.related.length}
      <section>
        <h3>{t('detail.related')}</h3>
        <div class="related">
          {#each e.related as id (id)}
            {@const r = app.entry(id)}
            {#if r}<button onclick={() => app.openDetail(id)}><Keys keys={r.keys[0]} small /> {r.title}</button>{/if}
          {/each}
        </div>
      </section>
    {/if}
  </article>
{/if}

<style>
  .detail { overflow-y: auto; padding: 10px 18px; flex: 1; }
  header { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  h1 { font-size: 1.2em; margin: 0; }
  h3 { font-size: 0.85em; color: var(--muted); font-weight: 500; margin: 14px 0 4px; }
  .tag { color: var(--muted); font-size: 0.8em; }
  table { border-collapse: collapse; }
  td { padding: 3px 10px 3px 0; vertical-align: top; }
  .ba { display: flex; gap: 12px; }
  figure { margin: 4px 0; flex: 1; }
  figcaption { font-size: 0.75em; color: var(--muted); }
  pre { font-family: var(--mono); background: var(--card); border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px; margin: 2px 0; }
  .origin code { font-family: var(--mono); font-weight: 600; }
  .kind { font-size: 0.75em; border-radius: 4px; padding: 0 5px; margin: 0 4px; }
  .kind.etymology { background: var(--ok-bg); color: var(--ok); }
  .kind.mnemonic { background: var(--warn-bg); color: var(--warn); }
  .related { display: flex; flex-wrap: wrap; gap: 6px; }
  .related button { border: 1px solid var(--border); border-radius: 6px; padding: 3px 8px; }
  .related button:focus { outline: 2px solid var(--accent); }
</style>
