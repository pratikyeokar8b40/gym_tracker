import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * The Vercel build is the browser app only. The Cloudflare Worker, its D1
 * binding and the Sites deploy stay on Cloudflare; `/api/*` on Vercel is the
 * serverless proxy in `api/[...path].js`.
 */
export default defineConfig(({ mode }) => {
  const prod = mode === 'production'
  return {
    // Accept both the Vite names and the Supabase-style NEXT_PUBLIC_ names.
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react()],
    build: {
      outDir: 'dist/client',
      emptyOutDir: true,
      sourcemap: false,
      rolldownOptions: prod
        ? {
            output: {
              minify: {
                compress: {
                  dropConsole: true,
                  dropDebugger: true,
                },
              },
            },
          }
        : undefined,
    },
  }
})
