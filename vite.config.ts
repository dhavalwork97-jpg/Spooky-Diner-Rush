import { defineConfig } from 'vite';
import { existsSync, readdirSync, rmSync } from 'node:fs';

/** The ghost cutout PNGs are only the source for tools/make_customer_art.py (the game uses customers.webp), so they are not shipped. */
const dropSourceArt = (outDir: string) => ({
  name: 'drop-source-art',
  closeBundle(): void {
    const dir = `${outDir}/assets/customers/ghosts`;
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir)) if (f.endsWith('.png')) rmSync(`${dir}/${f}`);
  },
});

const GD_SNIPPET = (gameId: string) => `<script>
  window.GD_OPTIONS = {
    gameId: ${JSON.stringify(gameId)},
    onEvent: function (event) { if (window.__gdHandler) window.__gdHandler(event); else (window.__gdQueue = window.__gdQueue || []).push(event); },
  };
  (function (d, s, id) {
    var js, fjs = d.getElementsByTagName(s)[0];
    if (d.getElementById(id)) return;
    js = d.createElement(s); js.id = id;
    js.src = 'https://html5.api.gamedistribution.com/main.min.js';
    fjs.parentNode.insertBefore(js, fjs);
  }(document, 'script', 'gamedistribution-jssdk'));
</script>`;

/** Each portal build ships only its own SDK: the CrazyGames script is removed from the GameDistribution page and replaced by GameDistribution's loader. */
const gameDistributionPage = (gameId: string) => ({
  name: 'gamedistribution-page',
  transformIndexHtml(html: string): string {
    if (!gameId) console.warn('[gamedistribution] VITE_GD_GAME_ID is not set: the build will load but GameDistribution will not serve ads until you set it.');
    return html.replace(/\s*<script src="https:\/\/sdk\.crazygames\.com\/[^"]*"><\/script>/, '\n  ' + GD_SNIPPET(gameId));
  },
});

export default defineConfig(({ mode }) => {
  const crazygames = mode === 'crazygames';
  const gd = mode === 'gamedistribution';
  const outDir = crazygames ? 'dist-crazygames' : gd ? 'dist-gamedistribution' : 'dist';
  return {
    base: './',
    plugins: [dropSourceArt(outDir), ...(gd ? [gameDistributionPage(process.env.VITE_GD_GAME_ID ?? '')] : [])],
    // Phaser is its own file: it never changes between releases, so players (and the CrazyGames CDN) keep it cached when only the game code changes.
    build: { outDir, chunkSizeWarningLimit: 1500, rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'phaser', test: /node_modules[\\/]phaser/ }] } } } },
    test: { include: ['tests/**/*.test.ts'] },
  } as never;
});
