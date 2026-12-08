const jwt = require('jsonwebtoken');
const User = require('../models/User');

exports.protect = async (req, res, next) => {
  try {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }
    if (!token) {
      return res.status(401).json({ success: false, message: 'Không có quyền truy cập. Vui lòng đăng nhập.' });
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ success: false, message: 'Token không hợp lệ.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Tài khoản đã bị vô hiệu hóa.' });
    }
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Token không hợp lệ hoặc đã hết hạn.' });
  }
};

exports.optionalProtect = async (req, res, next) => {
  try {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      if (user && user.isActive) {
        req.user = user;
      }
    }
    next();
  } catch (error) {
    next();
  }
};

exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Vai trò "${req.user.role}" không có quyền thực hiện hành động này.`
      });
    }
    next();
  };
};

const ACTION_LABELS = { view: 'xem', create: 'thêm mới', update: 'chỉnh sửa', delete: 'xóa' };

exports.requirePermission = (moduleName, action) => {
  return async (req, res, next) => {
    try {
      const role = req.user?.role;
      if (!role) {
        return res.status(401).json({ success: false, message: 'Chưa xác thực người dùng.' });
      }
      if (role === 'owner') return next();

      const Permission = require('../models/Permission');
      const { defaultPermission } = require('../controllers/permission.controller');
      const custom = await Permission.findOne({ role, module: moduleName }).lean();
      const effective = custom || defaultPermission(role, moduleName);

      if (!effective?.[action]) {
        return res.status(403).json({
          success: false,
          message: `Vai trò "${role}" không có quyền ${ACTION_LABELS[action] || action} trong mục "${moduleName}" theo ma trận phân quyền.`
        });
      }
      next();
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  };
};
