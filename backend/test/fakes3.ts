import http from 'node:http';

/** Mini serveur S3 (path-style) pour les tests : bucket HEAD/PUT, objet PUT/GET. */
export function startFakeS3(): Promise<{ url: string; close: () => Promise<void>; store: Map<string, Buffer> }> {
  const store = new Map<string, Buffer>();
  const decodeChunked = (b: Buffer): Buffer => {
    const out: Buffer[] = []; let i = 0;
    while (i < b.length) {
      const nl = b.indexOf('\r\n', i); if (nl < 0) break;
      const size = parseInt(b.subarray(i, nl).toString().split(';')[0], 16);
      if (!size) break;
      out.push(b.subarray(nl + 2, nl + 2 + size)); i = nl + 2 + size + 2;
    }
    return Buffer.concat(out);
  };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d) => chunks.push(d));
    req.on('end', () => {
      const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
      const parts = path.split('/').filter(Boolean); // [bucket, ...key]
      if (parts.length <= 1) { res.writeHead(200); return res.end(); }
      const key = parts.join('/');
      if (req.method === 'PUT') {
        let body = Buffer.concat(chunks);
        if (String(req.headers['x-amz-content-sha256'] ?? '').startsWith('STREAMING')) body = decodeChunked(body);
        store.set(key, body); res.writeHead(200, { etag: '"x"' }); return res.end();
      }
      if (req.method === 'GET') {
        const v = store.get(key);
        if (!v) { res.writeHead(404, { 'content-type': 'application/xml' }); return res.end('<Error><Code>NoSuchKey</Code></Error>'); }
        res.writeHead(200, { 'content-length': v.length, 'content-type': 'application/octet-stream' }); return res.end(v);
      }
      res.writeHead(200); res.end();
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const port = (server.address() as any).port;
    resolve({ url: `http://127.0.0.1:${port}`, store, close: () => new Promise((r) => server.close(() => r())) });
  }));
}
