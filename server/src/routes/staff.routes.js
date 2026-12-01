const express = require('express');
const { getAll, getById, create, update, remove } = require('../controllers/staff.controller');
const { protect, authorize } = require('../middleware/auth.middleware');

const upload = require('../middleware/upload.middleware');
const router = express.Router();

router.use(protect);

router.route('/').get(getAll).post(authorize('Super Admin', 'Admin'), upload.any(), create);
router.route('/:id').get(getById).put(authorize('Super Admin', 'Admin'), upload.any(), update).delete(authorize('Super Admin', 'Admin'), remove);

module.exports = router;
