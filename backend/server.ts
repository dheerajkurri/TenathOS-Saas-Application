import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApiApp, getAllowedOrigins } from './src/server/app.ts';
import { seedSystemData } from './src/server/db/seed.ts';
import { db } from './src/server/db/store.ts';
import { initSocketServer } from './src/server/realtime/socket.ts';
import dns from 'node:dns';

async function startServer() {
    const dnsServers = process.env.DNS_SERVERS?.split(',').map(s => s.trim()).filter(Boolean);
  if (dnsServers?.length) {
    dns.setServers(dnsServers);
  }
  await db.connect();
  await seedSystemData();

  const app = createApiApp();
  const httpServer = http.createServer(app);

  // Attach authenticated, tenant-scoped Socket.IO server to same port 3000 HTTP server
  initSocketServer(httpServer, getAllowedOrigins());

  const isProd = process.env.NODE_ENV === 'production';
  const PORT = isProd ? Number(process.env.PORT) || 3000 : 3000;
  const projectRoot = path.resolve(import.meta.dirname, '..');

  if (!isProd) {
    const vite = await createViteServer({
      configFile: path.resolve(projectRoot, 'frontend', 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(projectRoot, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[TenantOS] Full-stack server running at http://localhost:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[TenantOS] Failed to start server:', err);
  process.exit(1);
});
