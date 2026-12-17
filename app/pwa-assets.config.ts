import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    // o ícone já tem fundo cheio; sem margem extra
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0.12, resizeOptions: { background: "#394446" } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: "#394446" } },
  },
  images: ["public/icon.svg"],
});
