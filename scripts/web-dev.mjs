// Web preview with cross-origin isolation. expo-sqlite web needs SharedArrayBuffer, which needs COOP/COEP
// headers on the HTML page. Metro's enhanceMiddleware only covers bundles; Expo serves the HTML itself.
// So: `expo start --web --port 8081` behind this proxy on 8099 that adds the headers (HMR websockets pass through).
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';

const TARGET = 8081, PORT = Number(process.env.PORT ?? 8099);
const expo = spawn('npx', ['expo', 'start', '--web', '--port', String(TARGET), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, BROWSER: 'none' } });
process.on('exit', () => expo.kill());
process.on('SIGINT', () => process.exit());

const server = http.createServer((req, res) => {
	const up = http.request({ host: 'localhost', port: TARGET, path: req.url, method: req.method, headers: { ...req.headers, host: `localhost:${TARGET}` } }, (r) => {
		res.writeHead(r.statusCode ?? 502, { ...r.headers, 'cross-origin-embedder-policy': 'credentialless', 'cross-origin-opener-policy': 'same-origin' });
		r.pipe(res);
	});
	up.on('error', () => { res.writeHead(502); res.end('Expo dev server is starting… reload in a moment.'); });
	req.pipe(up);
});
server.on('upgrade', (req, sock, head) => {
	const up = net.connect(TARGET, 'localhost', () => {
		up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
		up.write(head);
		up.pipe(sock).pipe(up);
	});
	up.on('error', () => sock.destroy());
	sock.on('error', () => up.destroy());
});
server.listen(PORT, () => console.log(`\nWeb preview (with SQLite): http://localhost:${PORT}\n`));
