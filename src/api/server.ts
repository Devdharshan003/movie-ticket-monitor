import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { config } from '../config.js';
import { apiRouter } from './routes.js';

export function createServer(): express.Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  // Log requests
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      console.log(`[API] ${req.method} ${req.path}`);
    }
    next();
  });

  // API router
  app.use('/api', apiRouter);

  // Serve static client frontend build if present
  const clientBuildPath = path.join(process.cwd(), 'client', 'dist');
  if (fs.existsSync(clientBuildPath)) {
    app.use(express.static(clientBuildPath));
    app.get('*', (req, res) => {
      if (!req.path.startsWith('/api')) {
        res.sendFile(path.join(clientBuildPath, 'index.html'));
      }
    });
  }

  return app;
}
