// Guarda en Vault la URL de la app y CRON_SECRET para que pg_cron llame a /api/cron/* (migración 0003).
// Uso: npx tsx scripts/set-cron-config.mts https://pisquoc.vercel.app
// Lee NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y CRON_SECRET de .env.local. El secreto no se imprime.
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const url = process.argv[2];
const { NEXT_PUBLIC_SUPABASE_URL: sb, SUPABASE_SERVICE_ROLE_KEY: key, CRON_SECRET: secret } = process.env;
if (!url?.startsWith("https://")) throw new Error("Uso: npx tsx scripts/set-cron-config.mts https://<app>");
if (!sb || !key || !secret) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o CRON_SECRET");

const db = createClient(sb, key, { auth: { persistSession: false } });
const { error } = await db.rpc("set_cron_config", { p_url: url.replace(/\/$/, ""), p_secret: secret });
if (error) throw error;
console.log(`Vault actualizado: app_url = ${url}`);
