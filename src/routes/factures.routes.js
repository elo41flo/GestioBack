const express = require('express');
const router = express.Router();
const {
  getFacturesList,
  getFactureOne,
  createFacture,
  updateFacture,
  deleteFacture,
  exportFacturePDF,
} = require('../controllers/factures.controller');

router.get('/', getFacturesList);
router.get('/:id', getFactureOne);
router.get('/:id/pdf', exportFacturePDF);
router.post('/', createFacture);
router.put('/:id', updateFacture);
router.delete('/:id', deleteFacture);

module.exports = router;