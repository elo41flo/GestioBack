const pool = require('../config/db');
const { getNextNumero } = require('../utils/numbering');
const { generateDocumentPDF } = require('../utils/pdf');

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// Ajoute un statut_effectif calculé : "en retard" si échue et pas payée,
// sans modifier le statut réel stocké en base (qui reste "envoyée" tant que pas payée).
function withEffectiveStatut(facture) {
  let statut_effectif = facture.statut;
  if (facture.statut === 'envoyée' && facture.date_echeance && facture.date_echeance < todayISO()) {
    statut_effectif = 'en retard';
  }
  return { ...facture, statut_effectif };
}

async function fetchFactureById(id, userId) {
  const [rows] = await pool.query(
    'SELECT * FROM factures WHERE id = ? AND user_id = ?',
    [id, userId]
  );
  if (!rows.length) return null;
  const [lignes] = await pool.query(
    'SELECT * FROM facture_lignes WHERE facture_id = ? ORDER BY ordre',
    [id]
  );
  return withEffectiveStatut({ ...rows[0], lignes });
}

async function getFacturesList(req, res) {
  try {
    const [rows] = await pool.query(
      `SELECT f.*, COALESCE(SUM(fl.quantite * fl.prix_unitaire), 0) AS total_ht
       FROM factures f
       LEFT JOIN facture_lignes fl ON fl.facture_id = f.id
       WHERE f.user_id = ?
       GROUP BY f.id
       ORDER BY f.numero DESC`,
      [req.userId]
    );
    res.json(rows.map(withEffectiveStatut));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function getFactureOne(req, res) {
  try {
    const facture = await fetchFactureById(req.params.id, req.userId);
    if (!facture) return res.status(404).json({ message: 'Facture introuvable.' });
    res.json(facture);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function computeEcheance(conn, userId, dateEmission, dateEcheance) {
  if (dateEcheance) return dateEcheance;
  const [userRows] = await conn.query('SELECT delai_paiement FROM users WHERE id = ?', [userId]);
  const delai = (userRows[0] && userRows[0].delai_paiement) || 30;
  const d = new Date(dateEmission);
  d.setDate(d.getDate() + delai);
  return d.toISOString().slice(0, 10);
}

async function createFacture(req, res) {
  const { client_id, date_emission, date_echeance, notes, lignes } = req.body;
  if (!client_id || !date_emission || !lignes || !lignes.length) {
    return res.status(400).json({ message: 'client_id, date_emission et au moins une ligne sont requis.' });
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

    const echeance = await computeEcheance(conn, req.userId, date_emission, date_echeance);
    const numero = await getNextNumero(conn, req.userId, 'facture');

    const [result] = await conn.query(
      `INSERT INTO factures (user_id, client_id, numero, date_emission, date_echeance, statut, notes)
       VALUES (?, ?, ?, ?, ?, 'brouillon', ?)`,
      [req.userId, client_id, numero, date_emission, echeance, notes || null]
    );
    const factureId = result.insertId;

    for (let i = 0; i < lignes.length; i++) {
      const l = lignes[i];
      await conn.query(
        `INSERT INTO facture_lignes (facture_id, description, quantite, prix_unitaire, ordre)
         VALUES (?, ?, ?, ?, ?)`,
        [factureId, l.description, l.quantite || 1, l.prix_unitaire || 0, i]
      );
    }

    await conn.commit();
    const facture = await fetchFactureById(factureId, req.userId);
    res.status(201).json(facture);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: err.message });
  } finally {
    conn.release();
  }
}

// Convertit un devis existant en facture : copie les lignes, marque le devis "accepté".
async function convertDevisToFacture(req, res) {
  const devisId = req.params.id;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [devisRows] = await conn.query(
      'SELECT * FROM devis WHERE id = ? AND user_id = ?',
      [devisId, req.userId]
    );
    if (!devisRows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Devis introuvable.' });
    }
    const devis = devisRows[0];

    const [lignes] = await conn.query(
      'SELECT * FROM devis_lignes WHERE devis_id = ? ORDER BY ordre',
      [devisId]
    );

    const emission = todayISO();
    const echeance = await computeEcheance(conn, req.userId, emission, null);
    const numero = await getNextNumero(conn, req.userId, 'facture');

    const [result] = await conn.query(
      `INSERT INTO factures (user_id, client_id, devis_id, numero, date_emission, date_echeance, statut, notes)
       VALUES (?, ?, ?, ?, ?, ?, 'envoyée', ?)`,
      [req.userId, devis.client_id, devisId, numero, emission, echeance, devis.notes]
    );
    const factureId = result.insertId;

    for (let i = 0; i < lignes.length; i++) {
      const l = lignes[i];
      await conn.query(
        `INSERT INTO facture_lignes (facture_id, description, quantite, prix_unitaire, ordre)
         VALUES (?, ?, ?, ?, ?)`,
        [factureId, l.description, l.quantite, l.prix_unitaire, i]
      );
    }

    if (devis.statut !== 'accepté') {
      await conn.query('UPDATE devis SET statut = ? WHERE id = ?', ['accepté', devisId]);
    }

    await conn.commit();
    const facture = await fetchFactureById(factureId, req.userId);
    res.status(201).json(facture);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: err.message });
  } finally {
    conn.release();
  }
}

async function updateFacture(req, res) {
  const { date_echeance, statut, notes, lignes, date_paiement } = req.body;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT * FROM factures WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );
    if (!existing.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Facture introuvable.' });
    }
    const current = existing[0];

    const newStatut = statut || current.statut;
    let newDatePaiement = date_paiement !== undefined ? date_paiement : current.date_paiement;
    if (newStatut === 'payée' && !newDatePaiement) newDatePaiement = todayISO();
    if (newStatut !== 'payée') newDatePaiement = null;

    await conn.query(
      `UPDATE factures SET date_echeance = ?, statut = ?, date_paiement = ?, notes = ? WHERE id = ?`,
      [
        date_echeance || current.date_echeance,
        newStatut,
        newDatePaiement,
        notes !== undefined ? notes : current.notes,
        req.params.id,
      ]
    );

    if (lignes) {
      await conn.query('DELETE FROM facture_lignes WHERE facture_id = ?', [req.params.id]);
      for (let i = 0; i < lignes.length; i++) {
        const l = lignes[i];
        await conn.query(
          `INSERT INTO facture_lignes (facture_id, description, quantite, prix_unitaire, ordre)
           VALUES (?, ?, ?, ?, ?)`,
          [req.params.id, l.description, l.quantite || 1, l.prix_unitaire || 0, i]
        );
      }
    }

    await conn.commit();
    const facture = await fetchFactureById(req.params.id, req.userId);
    res.json(facture);
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: err.message });
  } finally {
    conn.release();
  }
}

async function deleteFacture(req, res) {
  try {
    const [result] = await pool.query(
      'DELETE FROM factures WHERE id = ? AND user_id = ?',
      [req.params.id, req.userId]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Facture introuvable.' });
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function exportFacturePDF(req, res) {
  try {
    const facture = await fetchFactureById(req.params.id, req.userId);
    if (!facture) return res.status(404).json({ message: 'Facture introuvable.' });

    const [clientRows] = await pool.query('SELECT * FROM clients WHERE id = ?', [facture.client_id]);
    const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.userId]);
    if (!userRows[0].siret) {
      return res.status(400).json({ message: "Renseigne d'abord tes informations d'entreprise (PUT /api/users/me)." });
    }

    generateDocumentPDF(res, { type: 'facture', document: facture, client: clientRows[0], user: userRows[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

module.exports = {
  getFacturesList,
  getFactureOne,
  createFacture,
  convertDevisToFacture,
  updateFacture,
  deleteFacture,
  exportFacturePDF,
};