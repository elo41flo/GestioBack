const express = require('express');
const router = express.Router();
const {
  getDevisList,
  getDevisOne,
  createDevis,
  updateDevis,
  deleteDevis,
  exportDevisPDF,
} = require('../controllers/devis.controller');
const { convertDevisToFacture } = require('../controllers/factures.controller');

router.get('/', getDevisList);
router.get('/:id', getDevisOne);
router.get('/:id/pdf', exportDevisPDF);
router.post('/', createDevis);
router.post('/:id/convert', convertDevisToFacture);
router.put('/:id', updateDevis);
router.delete('/:id', deleteDevis);

module.exports = router;