const mongoose = require('mongoose');

const promotionSchema = new mongoose.Schema({
  code: {
    type: String,
    required: [true, 'Vui lòng nhập mã khuyến mãi.'],
    unique: true,
    uppercase: true,
    trim: true,
  },
  title: {
    type: String,
    required: [true, 'Vui lòng nhập tên chương trình khuyến mãi.'],
    trim: true,
  },
  description: {
    type: String,
    default: '',
    trim: true,
  },
  discountType: {
    type: String,
    enum: ['percent', 'fixed'],
    default: 'percent',
  },
  discountValue: {
    type: Number,
    required: [true, 'Vui lòng nhập mức giảm giá.'],
    min: [1, 'Mức giảm giá phải lớn hơn 0.'],
  },
  maxDiscount: {
    type: Number,
    default: 0,
    min: 0,
  },
  minOrderAmount: {
    type: Number,
    default: 0,
    min: 0,
  },
  rentalType: {
    type: String,
    enum: ['all', 'daily', 'monthly'],
    default: 'all',
  },
  usageLimit: {
    type: Number,
    default: 0, // 0 = unlimited
    min: 0,
  },
  usedCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  startDate: {
    type: Date,
    default: Date.now,
  },
  endDate: {
    type: Date,
    default: null,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, { timestamps: true });

module.exports = mongoose.model('Promotion', promotionSchema);
