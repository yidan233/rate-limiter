import express from 'express';

const app = express();
app.use(express.json());

const PORT = parseInt(process.env.PORT ?? '3002', 10);

app.get('/api/users', (_req, res) => {
  res.json({ users: [{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }] });
});

app.get('/api/users/:id', (req, res) => {
  res.json({ user: { id: req.params.id, name: 'Alice', email: 'alice@example.com' } });
});

app.get('/api/products', (_req, res) => {
  res.json({ products: [{ id: 1, name: 'Widget', price: 9.99 }] });
});

app.post('/api/orders', (_req, res) => {
  res.status(201).json({ order: { id: Math.floor(Math.random() * 10000), status: 'created' } });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => console.log(`[mock-backend] listening on port ${PORT}`));
