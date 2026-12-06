import vinext from "vinext";
import { defineConfig } from "vite";

// The game is a static, client-only site: `npm run build` writes it to
// dist/client, which any static host can serve.
export default defineConfig({ plugins: [vinext()] });
