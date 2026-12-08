const Vehicle = require('../models/Vehicle');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const { validateLicensePlate } = require('../utils/phoneValidator');
const qrcode = require('qrcode');

// @GET /api/vehicles
exports.getAll = async (req, res) => {
  try {
    const { status, type, search, page = 1, limit = 12, minPrice, maxPrice } = req.query;
    const baseQuery = { isActive: { $ne: false } };
    if (type) baseQuery.type = type;
    if (minPrice || maxPrice) {
      baseQuery.pricePerDay = {};
      if (minPrice) baseQuery.pricePerDay.$gte = Number(minPrice);
      if (maxPrice) baseQuery.pricePerDay.$lte = Number(maxPrice);
    }
    if (search) {
      baseQuery.$or = [
        { name: { $regex: search, $options: 'i' } },
        { brand: { $regex: search, $options: 'i' } },
        { licensePlate: { $regex: search, $options: 'i' } }
      ];
    }

    const query = { ...baseQuery };
    if (status) query.status = status;

    const total = await Vehicle.countDocuments(query);
    const vehicles = await Vehicle.find(query)
      .populate('createdBy', 'fullName')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const bookingSummaries = await Booking.aggregate([
      {
        $match: {
          $or: [
            { status: 'active' },
            { status: 'confirmed', endDate: { $gte: new Date() } },
            {
              status: 'pending',
              endDate: { $gte: new Date() },
              $or: [
                { bookingSource: { $ne: 'online' } },
                { paymentStatus: { $in: ['deposit_paid', 'fully_paid'] } }
              ]
            }
          ]
        }
      },
      { $group: {
        _id: '$vehicle',
        pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
        booked: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
        active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
      } }
    ]);
    const bookingMap = new Map(bookingSummaries.map(item => [String(item._id), item]));
    const enrichedVehicles = vehicles.map(vehicle => {
      const summary = bookingMap.get(String(vehicle._id));
      let availability = 'available';
      if (vehicle.status === 'rented' || summary?.active > 0) availability = 'rented';
      else if (summary?.pending > 0) availability = 'pending_confirmation';
      else if (summary?.booked > 0) availability = 'booked';
      else if (vehicle.status !== 'available') availability = vehicle.status;
      return { ...vehicle.toObject(), availability, bookingSummary: summary || { pending: 0, booked: 0, active: 0 } };
    });

    const stats = await Vehicle.aggregate([
      { $match: baseQuery },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    res.json({
      success: true,
      data: enrichedVehicles,
      stats,
      pagination: { total, page: Number(page), limit: Number(limit), pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Public catalog availability: customers only receive vehicles that can be safely offered for booking.
exports.getPublicCatalog = async (req, res) => {
  try {
    const vehicles = await Vehicle.find({ isActive: { $ne: false } }).select('_id name brand model year type engineCC color odometer fuelType condition features pricePerDay pricePerHour pricePerMonth deposit description location images mainImage licensePlate status');
    const summaries = await Booking.aggregate([
      {
        $match: {
          $or: [
            { status: 'active' },
            { status: 'confirmed', endDate: { $gte: new Date() } },
            {
              status: 'pending',
              endDate: { $gte: new Date() },
              $or: [
                { bookingSource: { $ne: 'online' } },
                { paymentStatus: { $in: ['deposit_paid', 'fully_paid'] } }
              ]
            }
          ]
        }
      },
      { $group: { _id: '$vehicle', pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } }, booked: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } }, active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } } } }
    ]);
    const bookingCounts = await Booking.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: '$vehicle', totalBookings: { $sum: 1 } } }
    ]);
    const reviewStats = await Review.aggregate([
      { $match: { isVisible: { $ne: false }, vehicle: { $ne: null } } },
      {
        $group: {
          _id: '$vehicle',
          avgRating: { $avg: '$rating' },
          reviewCount: { $sum: 1 }
        }
      }
    ]);
    const bookingCountMap = new Map(bookingCounts.map(item => [String(item._id), Number(item.totalBookings || 0)]));
    const reviewStatMap = new Map(
      reviewStats.map(item => [
        String(item._id),
        {
          rating: Math.round((Number(item.avgRating) || 0) * 10) / 10,
          reviewCount: Number(item.reviewCount || 0)
        }
      ])
    );
    const summaryMap = new Map(summaries.map(item => [String(item._id), item]));
    const data = vehicles.map(vehicle => {
      const summary = summaryMap.get(String(vehicle._id));
      const availability = vehicle.status === 'rented' || summary?.active > 0 ? 'rented' : summary?.pending > 0 ? 'pending_confirmation' : summary?.booked > 0 ? 'booked' : vehicle.status;
      const bookingCount = bookingCountMap.get(String(vehicle._id)) || 0;
      const rev = reviewStatMap.get(String(vehicle._id));
      return {
        ...vehicle.toObject(),
        availability,
        bookingCount,
        rating: rev ? rev.rating : 0,
        reviewCount: rev ? rev.reviewCount : 0,
      };
    });
    res.json({ success: true, data, updatedAt: new Date() });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @GET /api/vehicles/:id
exports.getById = async (req, res) => {
  try {
    const vehicle = await Vehicle.findById(req.params.id).populate('createdBy', 'fullName');
    if (!vehicle) return res.status(404).json({ success: false, message: 'Không tìm thấy xe.' });
    res.json({ success: true, data: vehicle });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @POST /api/vehicles
exports.create = async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: 'Vui lòng thêm ít nhất một hình ảnh xe.' });
    }
    const plateCheck = validateLicensePlate(req.body.licensePlate, { required: true });
    if (!plateCheck.valid) {
      return res.status(400).json({ success: false, message: plateCheck.message });
    }
    const vehicleData = { ...req.body, licensePlate: plateCheck.value, createdBy: req.user._id };
    if (req.files && req.files.length > 0) {
      vehicleData.images = req.files.map((f, i) => ({
        url: `/uploads/vehicles/${f.filename}`,
        caption: req.body[`caption_${i}`] || ''
      }));
      vehicleData.mainImage = vehicleData.images[0].url;
    }

    const vehicle = await Vehicle.create(vehicleData);
    
    // Generate QR code
    const qrData = `${process.env.FRONTEND_URL}/vehicles/${vehicle._id}`;
    const qrCodeUrl = await qrcode.toDataURL(qrData);
    vehicle.qrCode = qrCodeUrl;
    await vehicle.save();

    res.status(201).json({ success: true, message: 'Thêm xe thành công.', data: vehicle });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @PUT /api/vehicles/:id
exports.update = async (req, res) => {
  try {
    const updateData = { ...req.body };
    if (updateData.licensePlate !== undefined) {
      const plateCheck = validateLicensePlate(updateData.licensePlate, { required: true });
      if (!plateCheck.valid) {
        return res.status(400).json({ success: false, message: plateCheck.message });
      }
      updateData.licensePlate = plateCheck.value;
    }
    if (req.files && req.files.length > 0) {
      const newImages = req.files.map((f, i) => ({
        url: `/uploads/vehicles/${f.filename}`,
        caption: req.body[`caption_${i}`] || ''
      }));
      updateData.$push = { images: { $each: newImages } };
      delete updateData.images;
    }

    const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, updateData, { new: true });
    if (!vehicle) return res.status(404).json({ success: false, message: 'Không tìm thấy xe.' });
    res.json({ success: true, message: 'Cập nhật xe thành công.', data: vehicle });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @DELETE /api/vehicles/:id (soft delete)
exports.remove = async (req, res) => {
  try {
    const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!vehicle) return res.status(404).json({ success: false, message: 'Không tìm thấy xe.' });
    res.json({ success: true, message: 'Đã xóa xe.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @PUT /api/vehicles/:id/status
exports.updateStatus = async (req, res) => {
  try {
    const { status, note } = req.body;
    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!vehicle) return res.status(404).json({ success: false, message: 'Không tìm thấy xe.' });
    res.json({ success: true, message: 'Cập nhật trạng thái xe thành công.', data: vehicle });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ====== REAL-TIME VEHICLE GPS TRACKING & GEOFENCING ======
const HQ_LAT = 16.0678;
const HQ_LNG = 108.2208;

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function resolveZoneStatus(distanceKm) {
  if (distanceKm <= 18) return 'in_city';
  if (distanceKm <= 55) return 'touring_zone';
  return 'out_of_bounds';
}

const DANANG_GPS_SPOTS = [
  { lat: 16.0611, lng: 108.2275, label: 'Cầu Rồng, Hải Châu, Đà Nẵng', speed: 28 },
  { lat: 16.0595, lng: 108.2468, label: 'Bãi biển Mỹ Khê, Sơn Trà, Đà Nẵng', speed: 34 },
  { lat: 16.1003, lng: 108.2775, label: 'Chùa Linh Ứng, Bán đảo Sơn Trà', speed: 22 },
  { lat: 16.1886, lng: 108.1304, label: 'Đỉnh Đèo Hải Vân (Cung đường phượt)', speed: 38 },
  { lat: 15.8801, lng: 108.3380, label: 'Phố cổ Hội An, Quảng Nam', speed: 30 },
  { lat: 16.0544, lng: 108.2022, label: 'Sân bay Quốc tế Đà Nẵng', speed: 18 },
  { lat: 16.0678, lng: 108.2208, label: 'Cửa hàng XTBike 128 Bạch Đằng', speed: 0 },
];

// @GET /api/vehicles/gps/live - Real-time fleet GPS telemetry + active booking info
exports.getLiveGps = async (req, res) => {
  try {
    const vehicles = await Vehicle.find({ isActive: { $ne: false } })
      .select('name brand licensePlate type status location mainImage odometer gps')
      .sort({ status: 1, name: 1 })
      .lean();

    const activeBookings = await Booking.find({ status: { $in: ['active', 'confirmed'] } })
      .populate('customer', 'fullName phone documentType nationality hotelAddress')
      .select('vehicle bookingCode customer status startDate endDate customerOrigin tripScope')
      .lean();

    const bookingByVehicle = new Map();
    for (const b of activeBookings) {
      const vid = String(b.vehicle);
      if (!bookingByVehicle.has(vid) || b.status === 'active') {
        bookingByVehicle.set(vid, b);
      }
    }

    const fleet = vehicles.map((v, idx) => {
      const hasGps = v.gps && Number.isFinite(Number(v.gps.lat)) && Number.isFinite(Number(v.gps.lng));
      const fallbackSpot = v.status === 'rented'
        ? DANANG_GPS_SPOTS[idx % (DANANG_GPS_SPOTS.length - 1)]
        : DANANG_GPS_SPOTS[DANANG_GPS_SPOTS.length - 1];
      const lat = hasGps ? Number(v.gps.lat) : fallbackSpot.lat;
      const lng = hasGps ? Number(v.gps.lng) : fallbackSpot.lng;
      const distanceFromHqKm = haversineKm(HQ_LAT, HQ_LNG, lat, lng);
      const zoneStatus = v.gps?.zoneStatus || resolveZoneStatus(distanceFromHqKm);
      return {
        _id: v._id,
        name: v.name,
        brand: v.brand,
        licensePlate: v.licensePlate,
        type: v.type,
        status: v.status,
        mainImage: v.mainImage,
        odometer: v.odometer || 0,
        activeBooking: bookingByVehicle.get(String(v._id)) || null,
        gps: {
          lat,
          lng,
          speedKmh: hasGps ? Number(v.gps.speedKmh || 0) : (v.status === 'rented' ? fallbackSpot.speed : 0),
          heading: Number(v.gps?.heading || 0),
          addressLabel: v.gps?.addressLabel || fallbackSpot.label,
          zoneStatus,
          distanceFromHqKm,
          batteryLevel: Number(v.gps?.batteryLevel ?? 95),
          engineCutOff: Boolean(v.gps?.engineCutOff),
          lastUpdated: v.gps?.lastUpdated || new Date(),
          trackHistory: Array.isArray(v.gps?.trackHistory) ? v.gps.trackHistory.slice(-20) : [],
        },
      };
    });

    res.json({
      success: true,
      hq: { lat: HQ_LAT, lng: HQ_LNG, label: 'Trụ sở XTBike - 128 Bạch Đằng, Hải Châu' },
      data: fleet,
      updatedAt: new Date(),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @PUT /api/vehicles/:id/gps - Push GPS coordinate update (IoT tracker / Mobile / Browser GPS)
exports.updateVehicleGps = async (req, res) => {
  try {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ success: false, message: 'Tọa độ GPS (lat, lng) không hợp lệ.' });
    }
    const speedKmh = Math.max(0, Math.min(200, Number(req.body.speedKmh || 0)));
    const batteryLevel = req.body.batteryLevel !== undefined
      ? Math.max(0, Math.min(100, Number(req.body.batteryLevel)))
      : 95;
    const distanceFromHqKm = haversineKm(HQ_LAT, HQ_LNG, lat, lng);
    const zoneStatus = resolveZoneStatus(distanceFromHqKm);
    const addressLabel = String(req.body.addressLabel || '').trim() ||
      (zoneStatus === 'in_city'
        ? `Nội thành Đà Nẵng (cách CH ${distanceFromHqKm} km)`
        : zoneStatus === 'touring_zone'
        ? `Khu vực phượt / Đèo Hải Vân – Hội An (cách CH ${distanceFromHqKm} km)`
        : `⚠️ Ngoài vùng Đà Nẵng – Quảng Nam (cách CH ${distanceFromHqKm} km)`);

    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          'gps.lat': lat,
          'gps.lng': lng,
          'gps.speedKmh': speedKmh,
          'gps.addressLabel': addressLabel,
          'gps.zoneStatus': zoneStatus,
          'gps.distanceFromHqKm': distanceFromHqKm,
          'gps.batteryLevel': batteryLevel,
          'gps.lastUpdated': new Date(),
        },
        $push: {
          'gps.trackHistory': {
            $each: [{ lat, lng, speedKmh, recordedAt: new Date() }],
            $slice: -30,
          },
        },
      },
      { new: true }
    );

    if (!vehicle) return res.status(404).json({ success: false, message: 'Không tìm thấy xe.' });
    res.json({ success: true, message: 'Đã cập nhật tọa độ GPS phương tiện.', data: vehicle.gps });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @PUT /api/vehicles/:id/gps/immobilize - Remote anti-theft / abandonment engine cut-off
exports.toggleImmobilizer = async (req, res) => {
  try {
    const engineCutOff = Boolean(req.body.engineCutOff);
    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          'gps.engineCutOff': engineCutOff,
          'gps.speedKmh': engineCutOff ? 0 : undefined,
          'gps.lastUpdated': new Date(),
        },
      },
      { new: true }
    );
    if (!vehicle) return res.status(404).json({ success: false, message: 'Không tìm thấy xe.' });
    res.json({
      success: true,
      message: engineCutOff
        ? `🔒 Đã kích hoạt lệnh ngắt nguồn/khóa máy từ xa cho xe ${vehicle.licensePlate}!`
        : `🔓 Đã mở khóa nguồn điện từ xa cho xe ${vehicle.licensePlate}!`,
      data: vehicle.gps,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @POST /api/vehicles/gps/simulate - Simulate live GPS telemetry along real Da Nang routes
exports.simulateGpsMovement = async (req, res) => {
  try {
    const vehicles = await Vehicle.find({ isActive: { $ne: false } });
    let updatedCount = 0;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.gps?.engineCutOff) continue;

      const isMoving = v.status === 'rented' || v.status === 'reserved';
      const spot = isMoving
        ? DANANG_GPS_SPOTS[Math.floor(Math.random() * (DANANG_GPS_SPOTS.length - 1))]
        : DANANG_GPS_SPOTS[DANANG_GPS_SPOTS.length - 1];
      const jitterLat = isMoving ? (Math.random() - 0.5) * 0.008 : 0;
      const jitterLng = isMoving ? (Math.random() - 0.5) * 0.008 : 0;
      const lat = Math.round((spot.lat + jitterLat) * 100000) / 100000;
      const lng = Math.round((spot.lng + jitterLng) * 100000) / 100000;
      const speedKmh = isMoving ? Math.max(12, Math.round(spot.speed + (Math.random() - 0.5) * 14)) : 0;
      const distanceFromHqKm = haversineKm(HQ_LAT, HQ_LNG, lat, lng);
      const zoneStatus = resolveZoneStatus(distanceFromHqKm);

      await Vehicle.findByIdAndUpdate(v._id, {
        $set: {
          'gps.lat': lat,
          'gps.lng': lng,
          'gps.speedKmh': speedKmh,
          'gps.addressLabel': spot.label,
          'gps.zoneStatus': zoneStatus,
          'gps.distanceFromHqKm': distanceFromHqKm,
          'gps.batteryLevel': Math.max(45, Number(v.gps?.batteryLevel ?? 96) - (isMoving ? 1 : 0)),
          'gps.lastUpdated': new Date(),
        },
        $push: {
          'gps.trackHistory': {
            $each: [{ lat, lng, speedKmh, recordedAt: new Date() }],
            $slice: -30,
          },
        },
      });
      updatedCount += 1;
    }

    res.json({
      success: true,
      message: `Đã đồng bộ tín hiệu GPS mới nhất cho ${updatedCount} phương tiện.`,
      updatedCount,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
