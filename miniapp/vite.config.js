import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./", // относительные пути — удобно при хостинге на статике
  server: { host: true }, // доступ извне (нужно для тоннеля при тесте в Telegram)
});
