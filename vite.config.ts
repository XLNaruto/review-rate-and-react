import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { squareSandbox } from "./dev/squareSandbox";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget =
    env.VITE_APP_API_TARGET || "https://api.dev.rateandreact.com/";
  return {
    base: env.VITE_APP_BASE_URL || "/",
    plugins: [
      react(),
      tailwindcss(),
      // Your own live account when its token is set, otherwise the Sandbox one.
      env.SQUARE_LIVE_ACCESS_TOKEN
        ? squareSandbox({
            live: true,
            token: env.SQUARE_LIVE_ACCESS_TOKEN,
            locationId: env.SQUARE_LIVE_LOCATION_ID,
          })
        : squareSandbox({ token: env.SQUARE_ACCESS_TOKEN, locationId: env.SQUARE_LOCATION_ID }),
    ],
    server: {
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
  };
});
