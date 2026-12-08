const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/payment.controller');
const { protect, authorize } = require('../middleware/auth');

// Public Bank Webhook endpoint (SePay / Casso VietQR auto-reconciliation)
router.post('/vietqr-webhook', ctrl.handleVietQrWebhook);

router.use(protect);
router.get('/', ctrl.getAll);
router.get('/summary', authorize('owner', 'admin', 'accountant'), ctrl.getSummary);
router.post('/qr-session', ctrl.createQrSession);
router.get('/qr-session/:id', ctrl.getQrSessionStatus);
router.post('/qr-session/:id/simulate-webhook', ctrl.simulateBankWebhook);
router.post('/', ctrl.create);

module.exports = router;
