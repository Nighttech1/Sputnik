import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  server: {
    port: 5173,
    fs: {
      allow: ["..", "../.."],
    },
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3099",
        changeOrigin: true,
      },
    },
  },
});
