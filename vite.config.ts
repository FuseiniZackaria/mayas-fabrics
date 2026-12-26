import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { securityHeaders } from './security-headers.ts'

/**
 * Runs the files in /api during `npm run dev`, the same way Vercel runs them when live.
 * Development only: `apply: 'serve'` keeps it out of `npm run build`.
 * Server settings are loaded into this Node process only. Vite still sends only VITE_ values to the browser.
 */
function localApi(): Plugin {
  const MAX_BODY = 64 * 1024
  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      for (const [k, v] of Object.entries(loadEnv('development', process.cwd(), ''))) process.env[k] ??= v
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
        if (!url.pathname.startsWith('/api/')) return next()
        const name = url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1]
        // Helper files such as /api/_shared are never served, as on Vercel.
        if (!name) { res.statusCode = 404; return res.end() }
        try {
          const chunks: Buffer[] = []
          let size = 0
          for await (const c of req) {
            size += (c as Buffer).length
            if (size > MAX_BODY) { res.statusCode = 413; return res.end() }
            chunks.push(c as Buffer)
          }
          let mod: Record<string, unknown>
          try { mod = await server.ssrLoadModule(`/api/${name}.ts`) } catch { res.statusCode = 404; return res.end() }
          const handler = mod[req.method ?? 'GET'] as ((r: Request) => Promise<Response>) | undefined
          if (typeof handler !== 'function') { res.statusCode = 405; return res.end() }
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
          // The live site sees the visitor's address in this header, so do the same here.
          headers.set('x-forwarded-for', req.socket.remoteAddress ?? '127.0.0.1')
          const body = chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined
          const out = await handler(new Request(url, { method: req.method, headers, body }))
          res.statusCode = out.status
          out.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await out.arrayBuffer()))
        } catch (e) { next(e) }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react(), tailwindcss(), localApi()],
    build: { chunkSizeWarningLimit: 700 },
    // `npm run preview` sends the same security headers as the live site, so they can be tested here.
    preview: { headers: securityHeaders(env.VITE_SUPABASE_URL ?? '') },
  }
})
