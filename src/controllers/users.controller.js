const pool = require('../config/db');

const SAFE_FIELDS = `id, email, nom_entreprise, siret, adresse, code_postal, ville, telephone, iban, bic, regime_fiscal, delai_paiement, created_at`;

async function getMe(req, res) {
  try {
    const [rows] = await pool.query(`SELECT ${SAFE_FIELDS} FROM users WHERE id = ?`, [req.userId]);
    if (!rows.length) return res.status(404).json({ message: 'Utilisateur introuvable.' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function updateMe(req, res) {
  const {
    nom_entreprise, siret, adresse, code_postal, ville,
    telephone, iban, bic, regime_fiscal, delai_paiement,
  } = req.body;

  if (!nom_entreprise) {
    return res.status(400).json({ message: 'nom_entreprise est requis.' });
  }

  try {
    await pool.query(
      `UPDATE users SET
         nom_entreprise = ?, siret = ?, adresse = ?, code_postal = ?, ville = ?,
         telephone = ?, iban = ?, bic = ?, regime_fiscal = ?, delai_paiement = ?
       WHERE id = ?`,
      [
        nom_entreprise, siret || null, adresse || null, code_postal || null, ville || null,
        telephone || null, iban || null, bic || null, regime_fiscal || null, delai_paiement || 30,
        req.userId,
      ]
    );
    const [rows] = await pool.query(`SELECT ${SAFE_FIELDS} FROM users WHERE id = ?`, [req.userId]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

module.exports = { getMe, updateMe };