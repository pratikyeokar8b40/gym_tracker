import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const prodDrop = {
  output: {
    minify: {
      compress: {
        dropConsole: true,
        dropDebugger: true,
      },
    },
  },
}

export default defineConfig(({ mode }) => {
  const prod = mode === 'production'
  return {
    // Accept both the Vite names and the Supabase-style NEXT_PUBLIC_ names.
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react(), cloudflare()],
    build: {
      sourcemap: false,
      // Old asset files must not survive a release. Vite already hashes file
      // names; an empty output folder removes the stale ones too.
      assetsDir: 'assets',
      emptyOutDir: true,
      rolldownOptions: prod ? prodDrop : undefined,
    },
    environments: {
      client: {
        build: {
          sourcemap: false,
          rolldownOptions: prod ? prodDrop : undefined,
        },
      },
      web_app: {
        build: {
          sourcemap: false,
          rolldownOptions: prod ? prodDrop : undefined,
        },
      },
    },
  }
})
