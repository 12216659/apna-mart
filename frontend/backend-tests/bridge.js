// Takes the place of services/devMocks in `npm run test:backend`: same fetch interface, real API behind it.
const http = require('http');

/** The suites read codes from the mock's log wording. */
const asMockLog = (line) => line.replace(/^\[DEV SMS\] to (\S+ \S+): (\w+) code: (\d+)$/, '[DEV MOCK SMS] $2 code for $1: $3').replace(/^\[DEV SMS\]/, '[DEV MOCK SMS]').replace(/^\[DEV\]/, '[DEV MOCK]');

function send(method, path, { headers = {}, body, signal } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: 54331, method, path, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        // SMS codes are "delivered" through the development log, as in the mock.
        for (const line of JSON.parse(decodeURIComponent(res.headers['x-dev-log'] || '%5B%5D'))) console.log(asMockLog(line));
        resolve({ ok: res.statusCode < 300, status: res.statusCode, text: async () => text });
      });
    });
    req.on('error', reject);
    const abort = () => {
      req.destroy();
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener?.('abort', abort);
    return req.end(body);
  });
}

const bridge = (url, init = {}) => {
  const { pathname, search } = new URL(url);
  return send(init.method || 'GET', pathname + search, init);
};
/** Read-only stand-in for the mock's load(): just what the suites look at. */
const load = async () => ({ users: JSON.parse(await (await send('GET', '/test/users')).text()) });

module.exports = { __esModule: true, default: bridge, resetMockDb: () => send('POST', '/test/reset'), load };
