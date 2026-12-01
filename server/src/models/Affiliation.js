const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  type: { 
    type: String, 
    enum: [
      'Technical Board',
      'Board',
      'Board of Intermediate & Secondary Education', 
      'University', 
      'Council', 
      'Vocational Agency', 
      'Institute',
      'Autonomous Body'
    ], 
    default: 'Technical Board' 
  },
  approvalReference: { type: String, default: '' },
  verificationEvidence: { type: String, default: '' },
  validityFrom: { type: String, default: '' },
  validityTo: { type: String, default: '' },
  contactPerson: { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  contactEmail: { type: String, default: '' },
  address: { type: String, default: '' },
  authorizationStatus: { 
    type: String, 
    enum: ['Approved', 'Affiliated', 'Pending', 'Pending Renewal', 'Conditional', 'Suspended', 'Expired'], 
    default: 'Approved' 
  },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

schema.index({ authorizationStatus: 1, isActive: 1 });

module.exports = mongoose.model('Affiliation', schema);
