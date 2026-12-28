import migrations from "@convex-dev/migrations/convex.config.js";
import { defineApp } from "convex/server";

const app = defineApp();
// Backfills the deploy runs (`migrations.ts`, Convex standard: Migrations).
app.use(migrations);

export default app;
