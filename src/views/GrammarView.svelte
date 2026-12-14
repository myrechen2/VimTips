<script lang="ts">
  // 「组合公式」卡片：讲清命令的拼法 + 操作符 × 范围矩阵。
  // 方向键 / hjkl 选择格子，Enter 打开对应条目（没有条目时把组合填进搜索框做按键解析）。
  import { tick } from 'svelte';
  import { app } from '../stores/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Keys from '../components/Keys.svelte';

  const f = $derived(app.bundle?.formula);
  const cell = $derived(app.formulaCell);
  /** 没有条目的格子：用按键解析出的一句话 */
  const sentences = $derived(app.matrix.map((row) => row.map((c) => (c.entry ? '' : app.parseSentence(c.keys)))));

  $effect(() => {
    void app.formulaRow;
    void app.formulaCol;
    tick().then(() => document.querySelector('.matrix td.cur')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  });
</script>

{#if f}
  <article class="formula" data-scroll>
    <div class="sections">
      {#each f.sections as s, i (i)}
        <section>
          <h3>{s.heading}</h3>
          <p>{s.body}</p>
        </section>
      {/each}
    </div>

    <h3 class="mt">{t('formula.matrixTitle')}</h3>
    <p class="hint">{t('formula.hint')}</p>
    <div class="scroll-x">
      <table class="matrix">
        <thead>
          <tr>
            <th></th>
            {#each f.matrix.ranges as r, c (r)}<th class:curcol={c === app.formulaCol}><code>{r}</code></th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each app.matrix as row, r (f.matrix.operators[r])}
            <tr>
              <th class:currow={r === app.formulaRow}><code>{f.matrix.operators[r]}</code></th>
              {#each row as c, ci (c.keys)}
                <td class:cur={r === app.formulaRow && ci === app.formulaCol} class:none={!c.entry}>
                  <button
                    tabindex="-1"
                    onclick={() => ((app.formulaRow = r), (app.formulaCol = ci))}
                    ondblclick={() => app.openFormulaCell(c) === 'search' && window.dispatchEvent(new CustomEvent('vimtips:focus-search'))}
                  >
                    <Keys keys={c.keys} small />
                    <span class="txt">{c.text || sentences[r]?.[ci] || '·'}</span>
                  </button>
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if cell}
      <div class="status">
        <Keys keys={cell.keys} />
        {#if cell.entry}
          <span>{cell.text}</span>
          <span class="muted">— {cell.entry.summary}</span>
        {:else}
          {#if sentences[app.formulaRow]?.[app.formulaCol]}<span>{sentences[app.formulaRow][app.formulaCol]}</span>{/if}
          <span class="muted">{t('formula.noEntry')}</span>
        {/if}
      </div>
    {/if}
  </article>
{/if}

<style>
  .formula { overflow-y: auto; padding: 8px 18px 14px; flex: 1; }
  .sections { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 18px; }
  h3 { font-size: 0.9em; margin: 8px 0 2px; }
  h3.mt { margin-top: 14px; }
  p { margin: 2px 0; }
  .hint { color: var(--muted); font-size: 0.8em; }
  .scroll-x { overflow-x: auto; margin-top: 8px; }
  table { border-collapse: collapse; }
  th, td { border: 1px solid var(--border); padding: 0; text-align: center; }
  th { padding: 4px 8px; background: var(--card); }
  th.currow, th.curcol { color: var(--accent); }
  code { font-family: var(--mono); }
  td button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 6px; width: 100%; min-width: 72px; }
  td .txt { font-size: 0.72em; color: var(--muted); max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  td.none .txt { opacity: 0.5; }
  td.cur { outline: 2px solid var(--accent); outline-offset: -2px; background: var(--selected); }
  td.cur .txt { color: inherit; }
  .status { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; margin-top: 10px; padding: 6px 8px; border-radius: 6px; background: var(--card); }
  .muted { color: var(--muted); }
</style>
