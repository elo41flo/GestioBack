const pool = require('../config/db');

async function getClients(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM clients WHERE user_id = ? ORDER BY nom',
      [req.userId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function getClient(req, res) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM clients WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Client introuvable.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function createClient(req, res) {
  const { nom, siret, adresse, code_postal, ville, email, telephone } = req.body;
  if (!nom) return res.status(400).json({ message: 'Le nom est requis.' });

  try {
    const [result] = await pool.query(
      `INSERT INTO clients (user_id, nom, siret, adresse, code_postal, ville, email, telephone)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.userId, nom, siret || null, adresse || null, code_postal || null, ville || null, email || null, telephone || null]
    );
    const [rows] = await pool.query('SELECT * FROM clients WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function updateClient(req, res) {
  const { nom, siret, adresse, code_postal, ville, email, telephone } = req.body;
  if (!nom) return res.status(400).json({ message: 'Le nom est requis.' });

  try {
    const [result] = await pool.query(
      `UPDATE clients SET nom=?, siret=?, adresse=?, code_postal=?, ville=?, email=?, telephone=?
       WHERE id=? AND user_id=?`,
      [nom, siret || null, adresse || null, code_postal || null, ville || null, email || null, telephone || null, req.params.id, req.userId]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Client introuvable.' });
    const [rows] = await pool.query('SELECT * FROM clients WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function deleteClient(req, res) {
  try {
    const [result] = await pool.query(
      'DELETE FROM clients WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Client introuvable.' });
    res.status(204).send();
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ message: 'Impossible de supprimer : ce client a des devis ou factures associés.' });
    }
    res.status(500).json({ message: err.message });
  }
}

module.exports = { getClients, getClient, createClient, updateClient, deleteClient };