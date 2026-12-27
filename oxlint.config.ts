import { defineConfig } from "oxlint";

export default defineConfig({
    plugins: ["import"],
    rules: {
        "import/newline-after-import": "error",
    },
});
