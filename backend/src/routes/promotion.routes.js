const express = require('express');
const router = express.Router();
const Promotion = require('../models/Promotion');
const { protect, authorize } = require('../middleware/auth');

const DEFAULT_PROMOTIONS = [
  {
    code: 'WELCOME10',
    title: 'Ưu đãi khách hàng mới 10%',
    description: 'Giảm ngay 10% tổng giá trị đơn đặt xe cho tất cả dòng xe tại XTBike.',
    discountType: 'percent',
    discountValue: 10,
    maxDiscount: 200000,
    minOrderAmount: 0,
    rentalType: 'all',
    usageLimit: 0,
    isActive: true,
  },
  {
    code: 'WEEKEND15',
    title: 'Vi vu cuối tuần giảm 15%',
    description: 'Giảm 15% cho các chuyến đi khám phá Đà Nẵng – Hội An – Sơn Trà.',
    discountType: 'percent',
    discountValue: 15,
    maxDiscount: 300000,
    minOrderAmount: 100000,
    rentalType: 'all',
    usageLimit: 0,
    isActive: true,
  },
  {
    code: 'MONTHLY20',
    title: 'Thuê xe theo tháng giảm thêm 20%',
    description: 'Áp dụng riêng cho khách đặt gói thuê dài hạn theo tháng.',
    discountType: 'percent',
    discountValue: 20,
    maxDiscount: 500000,
    minOrderAmount: 0,
    rentalType: 'monthly',
    usageLimit: 0,
    isActive: true,
  },
];

async function ensureDefaultPromotions() {
  const count = await Promotion.countDocuments();
  if (count === 0) {
    await Promotion.insertMany(DEFAULT_PROMOTIONS);
  }
}

// @GET /api/promotions/public - Active, valid promotions visible to customers
router.get('/public', async (req, res) => {
  try {
    await ensureDefaultPromotions();
    const now = new Date();
    const allActive = await Promotion.find({ isActive: true }).sort({ createdAt: -1 }).lean();
    const available = allActive
      .filter(p => {
        if (p.startDate && new Date(p.startDate) > now) return false;
        if (p.endDate && new Date(p.endDate) < now) return false;
        return true;
      })
      .map(p => {
        const used = Number(p.usedCount || 0);
        const limit = Number(p.usageLimit || 0);
        const isExhausted = limit > 0 && used >= limit;
        const remainingUses = limit > 0 ? Math.max(0, limit - used) : null;
        return { ...p, usedCount: used, usageLimit: limit, isExhausted, remainingUses };
      });
    res.json({ success: true, data: available });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @GET /api/promotions - All promotions for Owner / Admin
router.get('/', protect, authorize('owner', 'admin', 'receptionist', 'accountant'), async (req, res) => {
  try {
    await ensureDefaultPromotions();
    const list = await Promotion.find().sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @POST /api/promotions - Create new promotion (Owner / Admin)
router.post('/', protect, authorize('owner', 'admin'), async (req, res) => {
  try {
    const {
      code,
      title,
      description,
      discountType = 'percent',
      discountValue,
      maxDiscount = 0,
      minOrderAmount = 0,
      rentalType = 'all',
      usageLimit = 0,
      startDate,
      endDate,
      isActive = true,
    } = req.body;

    const cleanCode = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode || cleanCode.length < 3) {
      return res.status(400).json({ success: false, message: 'Mã khuyến mãi phải có ít nhất 3 ký tự (chữ in hoa và số, không dấu).' });
    }
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên chương trình khuyến mãi.' });
    }
    const val = Number(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      return res.status(400).json({ success: false, message: 'Mức giảm giá phải lớn hơn 0.' });
    }
    if (discountType === 'percent' && val > 90) {
      return res.status(400).json({ success: false, message: 'Mức giảm theo phần trăm tối đa là 90%.' });
    }

    const dup = await Promotion.findOne({ code: cleanCode });
    if (dup) {
      return res.status(409).json({ success: false, message: `Mã khuyến mãi "${cleanCode}" đã tồn tại.` });
    }

    const created = await Promotion.create({
      code: cleanCode,
      title: String(title).trim(),
      description: String(description || '').trim(),
      discountType: discountType === 'fixed' ? 'fixed' : 'percent',
      discountValue: val,
      maxDiscount: Math.max(0, Number(maxDiscount) || 0),
      minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
      rentalType: ['all', 'daily', 'monthly'].includes(rentalType) ? rentalType : 'all',
      usageLimit: Math.max(0, Number(usageLimit) || 0),
      startDate: startDate ? new Date(startDate) : new Date(),
      endDate: endDate ? new Date(endDate) : null,
      isActive: Boolean(isActive),
      createdBy: req.user._id,
    });

    res.status(201).json({ success: true, message: `Đã tạo mã khuyến mãi ${created.code}!`, data: created });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @PUT /api/promotions/:id - Update or toggle promotion
router.put('/:id', protect, authorize('owner', 'admin'), async (req, res) => {
  try {
    const promo = await Promotion.findById(req.params.id);
    if (!promo) return res.status(404).json({ success: false, message: 'Không tìm thấy mã khuyến mãi.' });

    const {
      code,
      title,
      description,
      discountType,
      discountValue,
      maxDiscount,
      minOrderAmount,
      rentalType,
      usageLimit,
      startDate,
      endDate,
      isActive,
    } = req.body;

    if (code !== undefined) {
      const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (cleanCode.length < 3) {
        return res.status(400).json({ success: false, message: 'Mã khuyến mãi phải có ít nhất 3 ký tự.' });
      }
      if (cleanCode !== promo.code) {
        const dup = await Promotion.findOne({ code: cleanCode, _id: { $ne: promo._id } });
        if (dup) return res.status(409).json({ success: false, message: `Mã "${cleanCode}" đã tồn tại.` });
        promo.code = cleanCode;
      }
    }
    if (title !== undefined) promo.title = String(title).trim();
    if (description !== undefined) promo.description = String(description).trim();
    if (discountType !== undefined) promo.discountType = discountType === 'fixed' ? 'fixed' : 'percent';
    if (discountValue !== undefined) {
      const val = Number(discountValue);
      if (!Number.isFinite(val) || val <= 0) return res.status(400).json({ success: false, message: 'Mức giảm giá không hợp lệ.' });
      if (promo.discountType === 'percent' && val > 90) return res.status(400).json({ success: false, message: 'Mức giảm theo phần trăm tối đa là 90%.' });
      promo.discountValue = val;
    }
    if (maxDiscount !== undefined) promo.maxDiscount = Math.max(0, Number(maxDiscount) || 0);
    if (minOrderAmount !== undefined) promo.minOrderAmount = Math.max(0, Number(minOrderAmount) || 0);
    if (rentalType !== undefined && ['all', 'daily', 'monthly'].includes(rentalType)) promo.rentalType = rentalType;
    if (usageLimit !== undefined) promo.usageLimit = Math.max(0, Number(usageLimit) || 0);
    if (startDate !== undefined) promo.startDate = startDate ? new Date(startDate) : promo.startDate;
    if (endDate !== undefined) promo.endDate = endDate ? new Date(endDate) : null;
    if (isActive !== undefined) promo.isActive = Boolean(isActive);

    await promo.save();
    res.json({ success: true, message: `Đã cập nhật mã ${promo.code}!`, data: promo });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @DELETE /api/promotions/:id - Delete promotion
router.delete('/:id', protect, authorize('owner', 'admin'), async (req, res) => {
  try {
    const deleted = await Promotion.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy mã khuyến mãi.' });
    res.json({ success: true, message: `Đã xóa mã khuyến mãi ${deleted.code}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
