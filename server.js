import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Статика клиента. Никаких внешних CDN и случайных изображений —
// весь визуал генерируется на Canvas.
app.use(
  express.static(path.join(__dirname, 'public'), {
    etag: true,
    maxAge: 0,
  })
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, game: 'Chaos Survivors', version: '1.1.0' });
});

app.use((_req, res) => {
  res.status(404).json({ ok: false, error: 'Not found' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
