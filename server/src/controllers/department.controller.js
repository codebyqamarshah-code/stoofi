const mongoose = require('mongoose');
const Department = require('../models/Department');
const Designation = require('../models/Designation');
const Staff = require('../models/Staff');

const normalizeCode = (val) => (typeof val === 'string' ? val.trim().toUpperCase() : '');

exports.getAll = async (req, res) => {
  try {
    const data = await Department.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.create = async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const code = normalizeCode(req.body?.code);
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (!name) return res.status(400).json({ success: false, message: 'Department name is required' });

    const data = await Department.create({ name, code, description });
    res.status(201).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid department ID' });
    }
    const existing = await Department.findById(id).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Department not found' });

    const updateData = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ success: false, message: 'Department name is required' });
      updateData.name = name;
    }
    if (req.body.code !== undefined) updateData.code = normalizeCode(req.body.code);
    if (req.body.description !== undefined) updateData.description = String(req.body.description || '').trim();

    const data = await Department.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
    if (!data) return res.status(404).json({ success: false, message: 'Department not found' });

    const filters = [{ departmentId: String(data._id) }];
    if (existing.name) {
      const escaped = String(existing.name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filters.push({ department: { $regex: `^${escaped}$`, $options: 'i' } });
    }
    const propSet = {
      $set: {
        departmentId: String(data._id),
        department: data.name,
        departmentCode: data.code || ''
      }
    };
    await Promise.all([
      Designation.updateMany({ $or: filters }, propSet),
      Staff.updateMany({ $or: filters }, propSet)
    ]);

    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid department ID' });
    }
    const data = await Department.findByIdAndDelete(id);
    if (!data) return res.status(404).json({ success: false, message: 'Department not found' });

    await Promise.all([
      Designation.updateMany({ departmentId: String(id) }, { $set: { departmentId: '' } }),
      Staff.updateMany({ departmentId: String(id) }, { $set: { departmentId: '' } })
    ]);

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
