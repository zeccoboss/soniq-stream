import { defineConfig } from "vite";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
	resolve: {
		alias: {
			"@zecco": path.resolve(__dirname, "./src"),
		},
	},
	server: {
		proxy: {
			// share/link-preview pages live on the Express server
			"^/s/(t|p)/.*": "http://localhost:3500",
		},
	},
});
