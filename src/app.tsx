import { Spiceflow } from 'spiceflow'

export const app = new Spiceflow()
  .layout('/*', async ({ children }) => (
    <html>
      <body>{children}</body>
    </html>
  ))
  .page('/', async () => <h1>Hello from Cloudflare</h1>)
  .get('/health', () => ({ ok: true }))
