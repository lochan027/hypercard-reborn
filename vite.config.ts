import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { agentApiDevPlugin } from './dev/agent-api-plugin.ts'
// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), agentApiDevPlugin()],
})
