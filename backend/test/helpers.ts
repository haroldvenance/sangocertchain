import type { FastifyInstance } from 'fastify';

export class Client {
  cookie = '';
  constructor(private app: FastifyInstance, private orgId?: string) {}
  async req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { 'x-requested-with': 'sangocertchain', ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (this.orgId) h['x-org-id'] = this.orgId;
    const res = await this.app.inject({ method: method as any, url: `/api${url}`, headers: h, payload: body as any });
    const set = res.headers['set-cookie']; const sc = Array.isArray(set) ? set[0] : set;
    if (sc) this.cookie = sc.split(';')[0];
    let json: any; try { json = res.json(); } catch { json = undefined; }
    return { status: res.statusCode, json, raw: res.rawPayload, headers: res.headers };
  }
  get = (u: string) => this.req('GET', u);
  post = (u: string, b?: unknown) => this.req('POST', u, b ?? {});
  patch = (u: string, b?: unknown) => this.req('PATCH', u, b ?? {});
  async upload(url: string, filename: string, content: Buffer, fields: Record<string, string> = {}) {
    const boundary = '----sct' + Math.random().toString(16).slice(2);
    const parts: Buffer[] = [];
    for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`), content, Buffer.from(`\r\n--${boundary}--\r\n`));
    return this.req('POST', url, Buffer.concat(parts), { 'content-type': `multipart/form-data; boundary=${boundary}` });
  }
}
