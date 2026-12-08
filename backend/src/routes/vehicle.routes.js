const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/vehicle.controller');
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');

router.get('/public', ctrl.getPublicCatalog);
router.get('/gps/live', protect, authorize('owner', 'admin', 'receptionist', 'technician', 'support'), ctrl.getLiveGps);
router.post('/gps/simulate', protect, authorize('owner', 'admin', 'support'), ctrl.simulateGpsMovement);
router.get('/', protect, ctrl.getAll);
router.get('/:id', protect, ctrl.getById);
router.put('/:id/gps', protect, ctrl.updateVehicleGps);
router.put('/:id/gps/immobilize', protect, authorize('owner', 'admin', 'support'), ctrl.toggleImmobilizer);
router.post('/', protect, authorize('owner', 'admin', 'receptionist'), upload.array('images', 10), ctrl.create);
router.put('/:id', protect, authorize('owner', 'admin', 'technician'), upload.array('images', 10), ctrl.update);
router.put('/:id/status', protect, authorize('owner', 'admin', 'technician', 'receptionist'), ctrl.updateStatus);
router.delete('/:id', protect, authorize('owner', 'admin'), ctrl.remove);

module.exports = router;
