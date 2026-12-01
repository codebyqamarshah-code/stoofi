const mongoose = require('mongoose');

const schema = new mongoose.Schema({

  name: { type: String, required: true, trim: true },
  code: { type: String, default: '', trim: true, uppercase: true },
  description: { type: String, default: '', trim: true }

}, { timestamps: true });

module.exports = mongoose.model('Department', schema);
