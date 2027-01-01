// Uploads and submits extension.zip to the Chrome Web Store via API v2.
// Usage: CWS_PUBLISHER_ID=... CWS_ITEM_ID=... CWS_ACCESS_TOKEN=... node store/publish.js <zip-path> [manifest-path]
const fs = require('fs'), path = require('path');

const IN_PROGRESS = new Set(['IN_PROGRESS', 'UPLOAD_IN_PROGRESS']);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function requestJson(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : {}; } catch {}
  if (!res.ok) throw new Error(`${method} ${url} failed (${res.status}): ${text || res.statusText}`);
  if (json === null) throw new Error(`${method} ${url} returned non-JSON: ${text.slice(0, 300)}`);
  return json;
}

const versionsOf = rev => (rev?.distributionChannels || []).map(c => c.crxVersion).filter(Boolean);

async function publish({
  zipPath,
  manifestPath = path.join(__dirname, '../extension/manifest.json'),
  publisherId = process.env.CWS_PUBLISHER_ID,
  itemId = process.env.CWS_ITEM_ID,
  accessToken = process.env.CWS_ACCESS_TOKEN,
  dryRun = process.env.CWS_DRY_RUN === 'true',
  apiBase = process.env.CWS_API_BASE || 'https://chromewebstore.googleapis.com',
  pollMs = 5000,
  maxPolls = 24,
  log = console.log,
} = {}) {
  if (!zipPath) throw new Error('Missing ZIP path');
  if (!publisherId) throw new Error('Missing CWS_PUBLISHER_ID');
  if (!itemId) throw new Error('Missing CWS_ITEM_ID');
  if (!accessToken) throw new Error('Missing CWS_ACCESS_TOKEN');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const version = manifest.version;
  if (!version) throw new Error(`No version in ${manifestPath}`);

  const base = apiBase.replace(/\/$/, '');
  const item = `publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}`;
  const auth = { Authorization: `Bearer ${accessToken}` };

  const status = await requestJson(`${base}/v2/${item}:fetchStatus`, { headers: auth });
  const published = versionsOf(status.publishedItemRevisionStatus);
  const submitted = versionsOf(status.submittedItemRevisionStatus);
  log(`Store status for ${itemId}: published=${published.join(',') || 'none'} (${status.publishedItemRevisionStatus?.state || 'NONE'}), submitted=${submitted.join(',') || 'none'} (${status.submittedItemRevisionStatus?.state || 'NONE'})`);

  if (published.includes(version)) {
    log(`Version ${version} is already published; skipping upload.`);
    return { action: 'skipped', reason: 'already-published', version };
  }
  if (submitted.includes(version)) {
    log(`Version ${version} is already submitted for review; skipping upload.`);
    return { action: 'skipped', reason: 'already-submitted', version };
  }

  const zip = fs.readFileSync(zipPath);
  if (dryRun) {
    log(`Dry run: would upload ${zipPath} (${zip.length} bytes) and publish version ${version}.`);
    return { action: 'dry-run', version, bytes: zip.length };
  }

  log(`Uploading ${zipPath} (${zip.length} bytes) for version ${version}…`);
  const uploaded = await requestJson(`${base}/upload/v2/${item}:upload`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/zip' },
    body: zip,
  });

  let uploadState = uploaded.uploadState;
  if (IN_PROGRESS.has(uploadState)) {
    for (let i = 0; i < maxPolls; i++) {
      await sleep(pollMs);
      const next = await requestJson(`${base}/v2/${item}:fetchStatus`, { headers: auth });
      uploadState = next.lastAsyncUploadState;
      log(`Async upload poll ${i + 1}/${maxPolls}: ${uploadState}`);
      if (!IN_PROGRESS.has(uploadState)) break;
    }
  }
  if (uploadState !== 'SUCCEEDED') {
    throw new Error(`Upload did not succeed (state: ${uploadState || 'unknown'}): ${JSON.stringify(uploaded)}`);
  }

  log(`Submitting version ${version} for review and publishing…`);
  const publishedRes = await requestJson(`${base}/v2/${item}:publish`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const warnings = publishedRes.warningInfo?.warnings || [];
  if (warnings.length) log('Warnings:', JSON.stringify(warnings));
  log(`Published submission state: ${publishedRes.state || 'unknown'}`);
  return { action: 'published', version, state: publishedRes.state, warnings };
}

if (require.main === module) {
  publish({ zipPath: process.argv[2], manifestPath: process.argv[3] }).catch(err => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { publish };
