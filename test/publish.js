// node test/publish.js   Tests store/publish.js against a local mock of the Chrome Web Store API v2.
const A = require('assert'), fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { publish } = require('../store/publish');

const tmp = fs.mkdtempSync(os.tmpdir() + '/cws-pub-');
const zipPath = path.join(tmp, 'extension.zip'), manifestPath = path.join(tmp, 'manifest.json');
const zipBytes = Buffer.from('PK\x03\x04fake-zip-payload');
fs.writeFileSync(zipPath, zipBytes);
fs.writeFileSync(manifestPath, JSON.stringify({ version: '0.4.5' }));

async function withServer(handler, run) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, contentType: req.headers['content-type'], body });
      const out = handler(req, body, calls.length);
      res.writeHead(out.status || 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out.body ?? {}));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const apiBase = `http://127.0.0.1:${server.address().port}`;
  try { return await run(apiBase, calls); } finally { await new Promise(r => server.close(r)); }
}

const baseOpts = apiBase => ({
  zipPath, manifestPath, apiBase,
  publisherId: 'pub-123', itemId: 'ecjjjioideecjgepmhaljkafpbhnekhl', accessToken: 'tok-abc',
  pollMs: 5, maxPolls: 5, log: () => {},
});

const tests = {
  async 'uploads and publishes a new version'() {
    await withServer((req) => {
      if (req.url.endsWith(':fetchStatus')) return { body: { publishedItemRevisionStatus: { state: 'PUBLISHED', distributionChannels: [{ crxVersion: '0.4.4' }] } } };
      if (req.url.endsWith(':upload')) return { body: { uploadState: 'SUCCEEDED', crxVersion: '0.4.5' } };
      if (req.url.endsWith(':publish')) return { body: { state: 'PENDING_REVIEW' } };
      return { status: 404, body: { error: 'unexpected' } };
    }, async (apiBase, calls) => {
      const r = await publish(baseOpts(apiBase));
      A.deepEqual(r, { action: 'published', version: '0.4.5', state: 'PENDING_REVIEW', warnings: [] });
      A.deepEqual(calls.map(c => `${c.method} ${c.url}`), [
        'GET /v2/publishers/pub-123/items/ecjjjioideecjgepmhaljkafpbhnekhl:fetchStatus',
        'POST /upload/v2/publishers/pub-123/items/ecjjjioideecjgepmhaljkafpbhnekhl:upload',
        'POST /v2/publishers/pub-123/items/ecjjjioideecjgepmhaljkafpbhnekhl:publish',
      ]);
      A(calls.every(c => c.auth === 'Bearer tok-abc'));
      A.deepEqual(calls[1].body, zipBytes);
    });
  },
  async 'polls async upload until SUCCEEDED before publishing'() {
    let statusCalls = 0;
    await withServer((req) => {
      if (req.url.endsWith(':fetchStatus')) {
        statusCalls++;
        if (statusCalls === 1) return { body: { publishedItemRevisionStatus: { state: 'PUBLISHED', distributionChannels: [{ crxVersion: '0.4.4' }] } } };
        return { body: { lastAsyncUploadState: statusCalls < 3 ? 'IN_PROGRESS' : 'SUCCEEDED' } };
      }
      if (req.url.endsWith(':upload')) return { body: { uploadState: 'IN_PROGRESS' } };
      if (req.url.endsWith(':publish')) return { body: { state: 'PENDING_REVIEW' } };
      return { status: 404 };
    }, async (apiBase) => {
      const r = await publish(baseOpts(apiBase));
      A.equal(r.action, 'published');
      A.equal(statusCalls, 3);
    });
  },
  async 'fails when async upload fails'() {
    let statusCalls = 0;
    await withServer((req) => {
      if (req.url.endsWith(':fetchStatus')) return { body: ++statusCalls === 1 ? {} : { lastAsyncUploadState: 'FAILED' } };
      if (req.url.endsWith(':upload')) return { body: { uploadState: 'IN_PROGRESS' } };
      return { status: 404 };
    }, async (apiBase) => {
      await A.rejects(() => publish(baseOpts(apiBase)), /Upload did not succeed \(state: FAILED\)/);
    });
  },
  async 'skips when version is already published or submitted'() {
    for (const [field, reason] of [['publishedItemRevisionStatus', 'already-published'], ['submittedItemRevisionStatus', 'already-submitted']]) {
      await withServer(() => ({
        body: { [field]: { state: 'PUBLISHED', distributionChannels: [{ crxVersion: '0.4.5' }] } },
      }), async (apiBase, calls) => {
        const r = await publish(baseOpts(apiBase));
        A.deepEqual(r, { action: 'skipped', reason, version: '0.4.5' });
        A.equal(calls.length, 1);
      });
    }
  },
  async 'supports dry-run without uploading or publishing'() {
    await withServer(() => ({
      body: { publishedItemRevisionStatus: { state: 'PUBLISHED', distributionChannels: [{ crxVersion: '0.4.4' }] } },
    }), async (apiBase, calls) => {
      const r = await publish({ ...baseOpts(apiBase), dryRun: true });
      A.deepEqual(r, { action: 'dry-run', version: '0.4.5', bytes: zipBytes.length });
      A.equal(calls.length, 1);
    });
  },
};

(async () => {
  const done = await Promise.all(Object.entries(tests).map(async ([name, f]) => {
    try { await f(); console.log('ok  ', name); return true; }
    catch (e) { console.log('FAIL', name, '\n    ', e.message); return false; }
  }));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${done.filter(Boolean).length} of ${done.length} passed`);
  process.exit(done.every(Boolean) ? 0 : 1);
})();
