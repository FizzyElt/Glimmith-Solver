import { unplugin } from "@stylexjs/unplugin";
import { defineConfig } from "vite";

import { puzzleCatalogPlugin } from "./src/editor/puzzle-catalog-plugin.ts";

export default defineConfig({ plugins: [unplugin.vite(), puzzleCatalogPlugin()] });
