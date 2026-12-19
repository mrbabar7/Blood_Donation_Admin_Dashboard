import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    target: "es2020",
    // Pages are lazy-loaded (src/lazyPages.ts). Libraries that rarely change get their own files so browsers keep
    // them cached across deploys — a new release then re-downloads only the pages that actually changed.
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-realtime": ["socket.io-client"],
          "vendor-http": ["axios"],
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
});
