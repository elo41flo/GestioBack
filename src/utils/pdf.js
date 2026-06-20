const PDFDocument = require('pdfkit');

function fmtEUR(n) {
  return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}
function fmtDate(d) {
  if (!d) return '—';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}
function lineTotal(l) {
  return Number(l.quantite) * Number(l.prix_unitaire);
}
function docTotal(document) {
  return document.lignes.reduce((s, l) => s + lineTotal(l), 0);
}

// Écrit le PDF directement dans la réponse HTTP (res). Ne retourne rien.
function generateDocumentPDF(res, { type, document, client, user }) {
  const isDevis = type === 'devis';
  const doc = new PDFDocument({ size: 'A4', margin: 50 });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${document.numero}.pdf"`);
  doc.pipe(res);

  // En-tête
  doc.font('Helvetica-Bold').fontSize(20).text(isDevis ? 'DEVIS' : 'FACTURE', 50, 50);
  doc.font('Helvetica').fontSize(10);
  doc.text(document.numero, 400, 52, { width: 145, align: 'right' });
  doc.text(`Date : ${fmtDate(document.date_creation || document.date_emission)}`, 400, 66, { width: 145, align: 'right' });
  doc.text(
    isDevis ? `Valable jusqu'au : ${fmtDate(document.date_validite)}` : `Échéance : ${fmtDate(document.date_echeance)}`,
    400, 80, { width: 145, align: 'right' }
  );

  // Émetteur (toi)
  let y = 110;
  doc.fontSize(10);
  [user.nom_entreprise, user.adresse, `${user.code_postal || ''} ${user.ville || ''}`.trim(),
   `SIRET : ${user.siret || '—'}`, user.email, user.telephone]
    .filter(Boolean)
    .forEach(line => { doc.text(line, 50, y); y += 14; });

  // Destinataire (client)
  y += 12;
  doc.font('Helvetica-Bold').text('Destinataire', 50, y);
  y += 14;
  doc.font('Helvetica');
  [client.nom, client.adresse, `${client.code_postal || ''} ${client.ville || ''}`.trim(),
   client.siret ? `SIRET : ${client.siret}` : null, client.email]
    .filter(Boolean)
    .forEach(line => { doc.text(line, 50, y); y += 14; });

  // Tableau des lignes
  y += 16;
  doc.font('Helvetica-Bold').fontSize(9);
  doc.text('Description', 50, y);
  doc.text('Qté', 330, y);
  doc.text('PU HT', 380, y);
  doc.text('Total HT', 460, y, { width: 90, align: 'right' });
  y += 14;
  doc.moveTo(50, y).lineTo(545, y).strokeColor('#dddddd').stroke();
  y += 8;

  doc.font('Helvetica').fontSize(9);
  document.lignes.forEach(l => {
    doc.text(l.description, 50, y, { width: 270 });
    doc.text(String(l.quantite), 330, y);
    doc.text(fmtEUR(l.prix_unitaire), 380, y);
    doc.text(fmtEUR(lineTotal(l)), 460, y, { width: 90, align: 'right' });
    y += 20;
  });

  doc.moveTo(50, y).lineTo(545, y).strokeColor('#dddddd').stroke();
  y += 12;
  doc.font('Helvetica-Bold').fontSize(11).text(`Total HT : ${fmtEUR(docTotal(document))}`, 50, y, { width: 495, align: 'right' });
  y += 18;
  doc.font('Helvetica').fontSize(9).text('TVA non applicable, art. 293 B du CGI', 50, y, { width: 495, align: 'right' });

  // Mentions légales
  y += 30;
  doc.fontSize(8.5);
  const mentions = [
    user.regime_fiscal,
    !isDevis ? `Conditions de paiement : ${user.delai_paiement || 30} jours. Pas d'escompte pour paiement anticipé.` : null,
    !isDevis ? `Pénalité de retard : 3 fois le taux d'intérêt légal. Indemnité forfaitaire de recouvrement : 40 €.` : null,
    (!isDevis && user.iban) ? `Paiement par virement — IBAN : ${user.iban}${user.bic ? '  BIC : ' + user.bic : ''}` : null,
    isDevis ? 'Bon pour accord, date et signature :' : null,
  ].filter(Boolean);

  mentions.forEach(line => {
    doc.text(line, 50, y, { width: 495 });
    y = doc.y + 4;
  });

  doc.end();
}

module.exports = { generateDocumentPDF };