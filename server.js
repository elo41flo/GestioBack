require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./src/config/db');
const authRoutes = require('./src/routes/auth.routes');
const clientsRoutes = require('./src/routes/clients.routes');
const devisRoutes = require('./src/routes/devis.routes');
const facturesRoutes = require('./src/routes/factures.routes');
const usersRoutes = require('./src/routes/users.routes');
const requireAuth = require('./src/middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/users', requireAuth, usersRoutes);
app.use('/api/clients', requireAuth, clientsRoutes);
app.use('/api/devis', requireAuth, devisRoutes);
app.use('/api/factures', requireAuth, facturesRoutes);

// Route de contrôle : vérifie que l'API tourne ET que la connexion MySQL fonctionne
app.get('/api/health', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT 1 + 1 AS result');
    res.json({ status: 'ok', db: rows[0].result === 2 });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Gestio API en écoute sur http://localhost:${PORT}`);
});