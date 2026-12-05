import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Accept both the Vite names and the Supabase-style NEXT_PUBLIC_ names.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  plugins: [react(), cloudflare()],
})
