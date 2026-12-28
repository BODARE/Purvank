import { connect, close } from './db.js';
import { seed } from './seed.js';
import { sweep } from './exam.js';
import { createApp } from './app.js';

if (!process.env.DATABASE_URL && !process.env.ADMIN_PASSWORD) { process.env.ADMIN_PASSWORD = 'admin12345'; console.log('Local mode: sign in as admin@purvank.local with password admin12345'); }
await connect();
await seed();
const port = process.env.PORT || 3000;
const server = createApp().listen(port, '0.0.0.0', () => console.log(`Purvank is running on port ${port}`));
const timer = setInterval(() => sweep().catch((e) => console.error('sweep:', e.message)), 60e3);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { clearInterval(timer); server.close(async () => { await close(); process.exit(0); }); setTimeout(() => process.exit(0), 8000).unref(); });
