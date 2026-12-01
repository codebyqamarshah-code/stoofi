const mongoose = require('mongoose');
const Designation = require('../models/Designation');
const Department = require('../models/Department');
const Staff = require('../models/Staff');

const normalizeCode = (val) => (typeof val === 'string' ? val.trim().toUpperCase() : '');

exports.getAll = async (req, res) => {
  try {
    const [designations, departments] = await Promise.all([
      Designation.find().sort({ createdAt: -1 }).lean(),
      Department.find().select('_id name code').lean()
    ]);

    const deptById = new Map(departments.map(d => [String(d._id), d]));
    const deptByName = new Map(departments.map(d => [String(d.name || '').trim().toLowerCase(), d]));

    const data = designations.map(d => {
      const matched = deptById.get(String(d.departmentId || '')) || deptByName.get(String(d.department || '').trim().toLowerCase());
      return {
        ...d,
        departmentId: matched ? String(matched._id) : (d.departmentId || ''),
        department: matched ? matched.name : (d.department || ''),
        departmentCode: matched ? (matched.code || '') : (d.departmentCode || '')
      };
    });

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
    if (!name) return res.status(400).json({ success: false, message: 'Designation name is required' });

    let departmentId = String(req.body?.departmentId || '').trim();
    let department = String(req.body?.department || '').trim();
    let departmentCode = '';
    if (departmentId && mongoose.Types.ObjectId.isValid(departmentId)) {
      const dept = await Department.findById(departmentId).lean();
      if (dept) {
        department = dept.name;
        departmentCode = dept.code || '';
      }
    }

    const data = await Designation.create({ name, code, departmentId, department, departmentCode, description });
    res.status(201).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid designation ID' });
    }
    const existing = await Designation.findById(id).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Designation not found' });

    const updateData = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ success: false, message: 'Designation name is required' });
      updateData.name = name;
    }
    if (req.body.code !== undefined) updateData.code = normalizeCode(req.body.code);
    if (req.body.description !== undefined) updateData.description = String(req.body.description || '').trim();
    if (req.body.departmentId !== undefined || req.body.department !== undefined) {
      const rawId = String(req.body.departmentId || '').trim();
      const rawName = String(req.body.department || '').trim();
      if (!rawId && !rawName) {
        updateData.departmentId = '';
        updateData.department = '';
        updateData.departmentCode = '';
      } else if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        const dept = await Department.findById(rawId).lean();
        updateData.departmentId = rawId;
        updateData.department = dept ? dept.name : rawName;
        updateData.departmentCode = dept ? (dept.code || '') : '';
      } else {
        updateData.departmentId = rawId;
        updateData.department = rawName;
      }
    }

    const data = await Designation.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
    if (!data) return res.status(404).json({ success: false, message: 'Designation not found' });

    const filters = [{ designationId: String(data._id) }];
    if (existing.name) {
      const escaped = String(existing.name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filters.push({ designation: { $regex: `^${escaped}$`, $options: 'i' } });
    }
    await Staff.updateMany(
      { $or: filters },
      { $set: { designationId: String(data._id), designation: data.name, designationCode: data.code || '' } }
    );

    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid designation ID' });
    }
    const data = await Designation.findByIdAndDelete(id);
    if (!data) return res.status(404).json({ success: false, message: 'Designation not found' });

    await Staff.updateMany({ designationId: String(id) }, { $set: { designationId: '' } });

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
