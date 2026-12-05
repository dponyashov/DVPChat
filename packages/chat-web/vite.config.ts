import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  envDir: "../../",
  resolve: {
    alias: {
      "@chat/core": path.resolve(__dirname, "../chat-core/src/index.ts"),
    },
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify(
      command === "build" ? "production" : "development",
    ),
  },
  build: {
    cssCodeSplit: false,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        widget: path.resolve(__dirname, "src/main.tsx"),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "widget"
            ? "chat-widget.js"
            : "assets/[name]-[hash].js",
        assetFileNames: "assets/[name].[ext]",
      },
    },
  },
}));
