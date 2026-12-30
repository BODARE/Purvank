import { connect, close } from './db.js';
import { seed } from './seed.js';
import { sweep } from './exam.js';
import { createApp } from './app.js';

if (!process.env.DATABASE_URL && !process.env.ADMIN_PASSWORD) { process.env.ADMIN_PASSWORD = 'admin12345'; console.log('Local mode: sign in as admin@purvank.local with password admin12345'); }
for (let i = 1; ; i++) { // a free database can be slow to answer while everything wakes up
  try { await connect(); await seed(); break; } catch (e) { if (i >= 8) throw e; console.log(`database not ready (try ${i}): ${e.message}`); await new Promise((r) => setTimeout(r, 3000)); }
}
const port = process.env.PORT || 3000;
const server = createApp().listen(port, '0.0.0.0', () => console.log(`Purvank is running on port ${port}`));
const timer = setInterval(() => sweep().catch((e) => console.error('sweep:', e.message)), 60e3);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { clearInterval(timer); server.close(async () => { await close(); process.exit(0); }); setTimeout(() => process.exit(0), 8000).unref(); });
