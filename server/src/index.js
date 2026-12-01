// Load server/.env if present (Node 20.12+), before anything reads process.env.
import './env.js';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import api from './routes/api.js';
import timetable from './routes/timetable.js';
import mentor from './routes/mentor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: "1mb" }));
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/timetable', timetable);
app.use('/api/mentor', mentor);
app.use('/api', api);

// In production, serve the built React app from the same server.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => console.log(`Edupilot API running on http://localhost:${PORT}`));
