import { defineConfig } from 'astro/config'
import vue from '@astrojs/vue'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages serves the project site at /twin-llm/. SITE_BASE=/ serves it at
// the root for a local check, where main.css's /fonts/ paths resolve.
export default defineConfig({
  site: 'https://opening-science.github.io',
  base: process.env.SITE_BASE ?? '/twin-llm',
  integrations: [vue()],
  vite: { plugins: [tailwindcss()] },
})
