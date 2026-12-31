// Puts the hub online: builds it, brings the database up to date, then sends up the Worker and after it the site.
// Needs a sign-in first: npx wrangler login
import { spawnSync } from 'node:child_process';

const wrangler = process.env.WRANGLER ? `"${process.env.WRANGLER}"` : 'npx --yes -p node@22 -p wrangler@4 wrangler';
const run = (command, cwd = '.') => {
  console.log(`\n> ${command.replace(wrangler, 'wrangler')}`);
  const { status } = spawnSync(command, { stdio: 'inherit', shell: true, cwd, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
  if (status) process.exit(status);
};

run('node build.mjs'); // never the --dev build: that one can play by itself
run(`${wrangler} d1 migrations apply DB --remote`);
run(`${wrangler} deploy`);
run(`${wrangler} pages deploy --branch main --commit-dirty=true`, 'online');
