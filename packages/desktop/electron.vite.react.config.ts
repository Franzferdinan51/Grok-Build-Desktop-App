import { defineConfig, externalizeDepsPlugin } from "electron-vite"
import { resolve } from "path"
import react from "@vitejs/plugin-react"

/**
 * React renderer build — parallel to electron.vite.config.ts (Solid).
 * Same main/preload; the renderer root is src/renderer-react and its output
 * lands in out/renderer-react, which main/window-factory.ts loads when
 * GROK_DESKTOP_UI=react. The Solid build stays the default until Phase 2
 * reaches parity.
 */
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      emptyOutDir: false,
      rollupOptions: {
        external: ["playwright", "playwright-core", "chromium-bidi", "electron-store"],
        input: {
          index: resolve(__dirname, "src/main/index.ts"),
        },
      },
    },
    resolve: {
      alias: {
        "@backend": resolve(__dirname, "../../backend/src"),
        "@types": resolve(__dirname, "../../types/src"),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      emptyOutDir: false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "src/preload/index.ts"),
        },
        output: {
          format: "cjs",
          entryFileNames: "[name].js",
        },
      },
    },
  },
  renderer: {
    // The base tsconfig pins jsxImportSource to solid-js for the legacy
    // renderer; the React build must not inherit that.
    esbuild: { jsx: "automatic", jsxImportSource: "react" },
    root: resolve(__dirname, "src/renderer-react"),
    build: {
      emptyOutDir: false,
      outDir: resolve(__dirname, "out/renderer-react"),
      rollupOptions: {
        input: {
          main: resolve(__dirname, "src/renderer-react/index.html"),
        },
      },
    },
    resolve: {
      alias: {
        "@renderer-react": resolve(__dirname, "src/renderer-react"),
      },
    },
    plugins: [react()],
  },
})
