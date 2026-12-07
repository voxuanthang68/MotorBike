const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Review = require('../models/Review');
const { protect } = require('../middleware/auth');

// @GET /api/reviews - Public list of visible reviews (optionally filtered by vehicleId or vehicleName)
router.get('/', async (req, res) => {
  try {
    const { vehicleId, vehicleName, limit = 50 } = req.query;
    const query = { isVisible: { $ne: false } };

    if (vehicleId && mongoose.Types.ObjectId.isValid(String(vehicleId))) {
      query.$or = [
        { vehicle: vehicleId },
        ...(vehicleName ? [{ vehicleName: { $regex: String(vehicleName).trim(), $options: 'i' } }] : []),
      ];
    } else if (vehicleName) {
      query.vehicleName = { $regex: String(vehicleName).trim(), $options: 'i' };
    }

    const reviews = await Review.find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(100, Number(limit) || 50))
      .lean();

    const total = reviews.length;
    const avgRating = total > 0
      ? Math.round((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / total) * 10) / 10
      : 5.0;

    res.json({
      success: true,
      data: reviews,
      summary: { total, avgRating },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @POST /api/reviews - Logged-in customer submits a review
router.post('/', protect, async (req, res) => {
  try {
    const { vehicleId, vehicleName, rating, comment } = req.body;
    const numericRating = Number(rating);
    const trimmedComment = String(comment || '').trim();

    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn số sao đánh giá từ 1 đến 5.' });
    }
    if (trimmedComment.length < 5) {
      return res.status(400).json({ success: false, message: 'Nội dung đánh giá phải có ít nhất 5 ký tự.' });
    }

    const payload = {
      customer: req.user._id,
      customerName: req.user.fullName || 'Khách hàng',
      vehicleName: String(vehicleName || '').trim(),
      rating: numericRating,
      comment: trimmedComment.slice(0, 600),
      isVisible: true,
    };
    if (vehicleId && mongoose.Types.ObjectId.isValid(String(vehicleId))) {
      payload.vehicle = vehicleId;
    }

    const review = await Review.create(payload);
    res.status(201).json({
      success: true,
      message: 'Cảm ơn bạn đã gửi đánh giá!',
      data: review,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// @DELETE /api/reviews/:id - Author or admin/owner deletes a review
router.delete('/:id', protect, async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy đánh giá.' });
    }
    const isAdmin = ['owner', 'admin'].includes(req.user.role);
    const isAuthor = review.customer && String(review.customer) === String(req.user._id);
    if (!isAdmin && !isAuthor) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa đánh giá này.' });
    }
    await review.deleteOne();
    res.json({ success: true, message: 'Đã xóa đánh giá.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
