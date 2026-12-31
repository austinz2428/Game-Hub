// Serves the built hub with its accounts and boards, on a database kept on this computer.
//   --port 4200     where to listen
//   --site dist     which build to serve
//   --fresh         start from an empty database
//   --open          open it in the browser once it is ready
//   --no-mail       as if the hub couldn't send email, like the one online: accounts have a username
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, other) => (args.includes(name) ? args[args.indexOf(name) + 1] : other);
const port = Number(option('--port', 4200)), fresh = args.includes('--fresh');
const state = fresh ? path.join(tmpdir(), `game-hub-${port}`) : path.join('.wrangler', 'state');
if (fresh) rmSync(state, { recursive: true, force: true });

// Online, Cloudflare Pages serves the files. Here the Worker does it, with the same rules.
const config = `wrangler.local-${port}.toml`, site = option('--site', 'dist'), mail = !args.includes('--no-mail');
writeFileSync(config, `${readFileSync('wrangler.toml', 'utf8')}\n[assets]\ndirectory = "./${site}"\nrun_worker_first = ["/api/*"]\nnot_found_handling = "404-page"\n`);

// Wrangler needs a newer Node than the build does, so npx brings its own. WRANGLER names a copy that is already installed.
const command = process.env.WRANGLER ? `"${process.env.WRANGLER}"` : 'npx --yes -p node@22 -p wrangler@4 wrangler';
const options = { stdio: 'inherit', shell: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };

const made = spawnSync(`${command} d1 migrations apply DB --config ${config} --local --persist-to "${state}"`, options);
if (made.status) process.exit(made.status);
console.log(`\nThe hub is at http://localhost:${port}\n${mail ? `The emails it would send are at http://localhost:${port}/api/mail\n` : ''}`);
const hub = spawn(`${command} dev --config ${config} --port ${port} --ip localhost --persist-to "${state}" --var ${mail ? 'MAILBOX:1 ' : ''}SITE:http://localhost:${port} --test-scheduled`, options);
hub.on('exit', (code) => process.exit(code ?? 0));
if (args.includes('--open')) {
  const look = () => http.get(`http://localhost:${port}/`, (res) => { res.resume(); spawn(`start http://localhost:${port}`, { shell: true }); }).on('error', () => setTimeout(look, 500));
  look();
}
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => hub.kill(s)));
