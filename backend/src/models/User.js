const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { validatePhone } = require('../utils/phoneValidator');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  phone: {
    type: String,
    required: [true, 'Vui lòng nhập số điện thoại.'],
    trim: true,
    validate: {
      validator: function(v) {
        if (!this.isNew && typeof this.isModified === 'function' && !this.isModified('phone')) {
          return true;
        }
        return validatePhone(v, { required: true }).valid;
      },
      message: (props) => validatePhone(props.value, { required: true }).message
    }
  },
  password: { type: String, required: true, minlength: 6 },
  role: {
    type: String,
    enum: ['owner', 'admin', 'technician', 'support', 'accountant', 'receptionist', 'driver', 'customer'],
    default: 'customer'
  },
  avatar: { type: String, default: null },
  isActive: { type: Boolean, default: true },
  isEmailVerified: { type: Boolean, default: false },
  emailVerificationToken: String,
  resetPasswordToken: String,
  resetPasswordExpire: Date,
  refreshToken: String,
  lastLogin: Date,
  // Customer-specific
  customerCode: String,
  customerType: {
    type: String,
    enum: ['standard', 'walk_in', 'high_risk'],
    default: 'standard'
  },
  customerTier: {
    type: String,
    enum: ['regular', 'silver', 'gold', 'vip', 'diamond'],
    default: 'regular'
  },
  isBlacklisted: { type: Boolean, default: false },
  riskReason: String,
  notes: String,
  documentType: {
    type: String,
    enum: ['cccd', 'passport'],
    default: 'cccd'
  },
  nationality: String,
  hotelAddress: String,
  emergencyContact: String,
  cccd: String,
  cccdFrontImage: String,
  cccdBackImage: String,
  drivingLicense: String,
  drivingLicenseClass: String,
  drivingLicenseFrontImage: String,
  drivingLicenseBackImage: String,
  address: String,
  // Employee-specific
  employeeId: String,
  department: String,
  joinDate: Date,
}, { timestamps: true });

userSchema.pre('save', async function() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toJSON = function() {
  const obj = this.toObject();
  delete obj.password;
  delete obj.refreshToken;
  delete obj.emailVerificationToken;
  delete obj.resetPasswordToken;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
