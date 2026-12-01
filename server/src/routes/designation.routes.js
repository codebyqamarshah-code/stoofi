const express = require('express');
const { getAll, create, update, remove } = require('../controllers/designation.controller');
const { protect, authorize } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(protect);

router.route('/').get(getAll).post(authorize('Super Admin', 'Admin'), create);
router.route('/:id').put(authorize('Super Admin', 'Admin'), update).delete(authorize('Super Admin', 'Admin'), remove);

module.exports = router;
