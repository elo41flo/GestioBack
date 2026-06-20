const pool = require('../config/db');
const { getNextNumero } = require('../utils/numbering');
const { generateDocumentPDF } = require('../utils/pdf');

async function fetchDevisById(id, userId) {
  const [devisRows] = await pool.query(
    'SELECT * FROM devis WHERE id = ? AND user_id = ?',
    [id, userId]
  );
  if (!devisRows.length) return null;

  const [lignes] = await pool.query(
    'SELECT * FROM devis_lignes WHERE devis_id = ? ORDER BY ordre',
    [id]
  );
  return { ...devisRows[0], lignes };
}

async function getDevisList(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT d.*, COALESCE(SUM(dl.quantite * dl.prix_unitaire), 0) AS total_ht
       FROM devis d
       LEFT JOIN devis_lignes dl ON dl.devis_id = d.id
       WHERE d.user_id = ?
       GROUP BY d.id
       ORDER BY d.numero DESC`,
      [req.userId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function getDevisOne(req, res) {
  try {
    const devis = await fetchDevisById(req.params.id, req.userId);
    if (!devis) return res.status(404).json({ message: 'Devis introuvable.' });
    res.json(devis);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function createDevis(req, res) {
  const { client_id, date_creation, date_validite, notes, lignes } = req.body;
  if (!client_id || !date_creation || !lignes || !lignes.length) {
    return res.status(400).json({ message: 'client_id, date_creation et au moins une ligne sont requis.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [clientCheck] = await conn.query(
      'SELECT id FROM clients WHERE id = ? AND user_id = ?',
      [client_id, req.userId]
    );
    if (!clientCheck.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Client introuvable.' });
    }

    const numero = await getNextNumero(conn, req.userId, 'devis');

    const [result] = await conn.query(
      `INSERT INTO devis (user_id, client_id, numero, date_creation, date_validite, statut, notes)
       VALUES (?, ?, ?, ?, ?, 'brouillon', ?)`,
      [req.userId, client_id, numero, date_creation, date_validite || null, notes || null]
    );
    const devisId = result.insertId;

    for (let i = 0; i < lignes.length; i++) {
      const l = lignes[i];
      await conn.query(
        `INSERT INTO devis_lignes (devis_id, description, quantite, prix_unitaire, ordre)
         VALUES (?, ?, ?, ?, ?)`,
        [devisId, l.description, l.quantite || 1, l.prix_unitaire || 0, i]
      );
    }

    await conn.commit();
    const devis = await fetchDevisById(devisId, req.userId);
    res.status(201).json(devis);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: err.message });
  } finally {
    conn.release();
  }
}

async function updateDevis(req, res) {
  const { client_id, date_creation, date_validite, statut, notes, lignes } = req.body;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT id FROM devis WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );
    if (!existing.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Devis introuvable.' });
    }

    await conn.query(
      `UPDATE devis SET client_id = ?, date_creation = ?, date_validite = ?, statut = ?, notes = ?
       WHERE id = ?`,
      [client_id, date_creation, date_validite || null, statut || 'brouillon', notes || null, req.params.id]
    );

    if (lignes) {
      await conn.query('DELETE FROM devis_lignes WHERE devis_id = ?', [req.params.id]);
      for (let i = 0; i < lignes.length; i++) {
        const l = lignes[i];
        await conn.query(
          `INSERT INTO devis_lignes (devis_id, description, quantite, prix_unitaire, ordre)
           VALUES (?, ?, ?, ?, ?)`,
          [req.params.id, l.description, l.quantite || 1, l.prix_unitaire || 0, i]
        );
      }
    }

    await conn.commit();
    const devis = await fetchDevisById(req.params.id, req.userId);
    res.json(devis);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: err.message });
  } finally {
    conn.release();
  }
}

async function deleteDevis(req, res) {
  try {
    const [result] = await pool.query(
      'DELETE FROM devis WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Devis introuvable.' });
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function exportDevisPDF(req, res) {
  try {
    const devis = await fetchDevisById(req.params.id, req.userId);
    if (!devis) return res.status(404).json({ message: 'Devis introuvable.' });

    const [clientRows] = await pool.query('SELECT * FROM clients WHERE id = ?', [devis.client_id]);
    const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.userId]);
    if (!userRows[0].siret) {
      return res.status(400).json({ message: "Renseigne d'abord tes informations d'entreprise (PUT /api/users/me)." });
    }

    generateDocumentPDF(res, { type: 'devis', document: devis, client: clientRows[0], user: userRows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

module.exports = { getDevisList, getDevisOne, createDevis, updateDevis, deleteDevis, fetchDevisById, exportDevisPDF };