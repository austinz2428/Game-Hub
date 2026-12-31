// Serves the built hub with its accounts and boards, on a database kept on this computer.
//   --port 4200     where to listen
//   --site dist     which build to serve
//   --fresh         start from an empty database
//   --open          open it in the browser once it is ready
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, other) => (args.includes(name) ? args[args.indexOf(name) + 1] : other);
const port = Number(option('--port', 4200)), fresh = args.includes('--fresh');
const state = fresh ? path.join(tmpdir(), `game-hub-${port}`) : path.join('.wrangler', 'state');
if (fresh) rmSync(state, { recursive: true, force: true });

// Wrangler needs a newer Node than the build does, so npx brings its own. WRANGLER names a copy that is already installed.
const command = process.env.WRANGLER ? `"${process.env.WRANGLER}"` : 'npx --yes -p node@22 -p wrangler@4 wrangler';
const options = { stdio: 'inherit', shell: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };

const made = spawnSync(`${command} d1 migrations apply DB --local --persist-to "${state}"`, options);
if (made.status) process.exit(made.status);
console.log(`\nThe hub is at http://localhost:${port}\nThe emails it would send are at http://localhost:${port}/api/mail\n`);
const site = spawn(`${command} dev --port ${port} --ip localhost --assets ${option('--site', 'dist')} --persist-to "${state}" --var MAILBOX:1 SITE:http://localhost:${port} --test-scheduled`, options);
site.on('exit', (code) => process.exit(code ?? 0));
if (args.includes('--open')) {
  const look = () => http.get(`http://localhost:${port}/`, (res) => { res.resume(); spawn(`start http://localhost:${port}`, { shell: true }); }).on('error', () => setTimeout(look, 500));
  look();
}
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => site.kill(s)));
