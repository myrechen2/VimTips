<script lang="ts">
  // 「组合公式」卡片：讲清命令的拼法 + 操作符 × 范围矩阵。
  // TODO（前端界面模块，M3）：矩阵用方向键浏览、Enter 跳到对应条目（没有条目时把组合填进搜索框做按键解析）。
  import { app } from '../stores/app.svelte';
  import Keys from '../components/Keys.svelte';
  const f = $derived(app.bundle?.formula);
</script>

{#if f}
  <article class="formula">
    <h1>{f.title}</h1>
    {#each f.sections as s, i (i)}
      <h3>{s.heading}</h3>
      <p>{s.body}</p>
    {/each}
    <table>
      <thead><tr><th></th>{#each f.matrix.ranges as r (r)}<th><code>{r}</code></th>{/each}</tr></thead>
      <tbody>
        {#each f.matrix.operators as op (op)}
          <tr><th><code>{op}</code></th>{#each f.matrix.ranges as r (r)}<td><Keys keys={op + r} small /></td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  </article>
{/if}

<style>
  .formula { overflow-y: auto; padding: 10px 18px; flex: 1; }
  h1 { font-size: 1.15em; }
  h3 { font-size: 0.9em; margin: 12px 0 2px; }
  p { margin: 2px 0; }
  table { margin-top: 12px; border-collapse: collapse; }
  th, td { border: 1px solid var(--border); padding: 4px 8px; text-align: center; }
</style>
