// Génère un numéro séquentiel sans trou, par utilisateur + type + année.
// Doit être appelé avec une connexion de transaction (conn), pas le pool directement,
// pour garantir l'atomicité même en cas de requêtes concurrentes.
async function getNextNumero(conn, userId, type) {
  const year = new Date().getFullYear();

  await conn.query(
    `INSERT INTO compteurs (user_id, type_document, annee, dernier_numero)
     VALUES (?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE dernier_numero = dernier_numero + 1`,
    [userId, type, year]
  );

  const [rows] = await conn.query(
    'SELECT dernier_numero FROM compteurs WHERE user_id = ? AND type_document = ? AND annee = ?',
    [userId, type, year]
  );

  const seq = rows[0].dernier_numero;
  const prefix = type === 'devis' ? 'DEV' : 'FAC';
  return `${prefix}-${year}-${String(seq).padStart(3, '0')}`;
}

module.exports = { getNextNumero };