'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import { useRouter } from 'next/navigation';
import { resolveMediaUrl } from '@/lib/media';
import VietQrPaymentBox, { QrSessionData } from '@/components/payment/VietQrPaymentBox';
import StandardRentalContractDocument, {
  buildStandardContractTerms,
  numberToVietnameseWords,
  StandardContractData,
} from '@/components/contract/StandardRentalContractDocument';
import {
  CCCD_LENGTH,
  GPLX_LENGTH,
  sanitizeCccdInput,
  sanitizeGplxInput,
  sanitizeIdpInput,
  sanitizePassportInput,
  validateCccd,
  validateGplx,
  validateIdp,
  validatePassport,
} from '@/lib/phone';

type Bike = { id: string; name: string; pricePerDay: number; image: string; priceFormatted: string };
type Props = { bike: Bike; onClose: () => void; onCompleted?: () => void };

const steps = ['Lịch & Dịch vụ', 'Hồ sơ CCCD & GPLX', 'Ký hợp đồng', 'Thanh toán cọc', 'Hoàn tất'];
const money = (value: number) => `${value.toLocaleString('vi-VN')} đ`;
const RentalPricingContext = createContext<any>(null);
const ACCESSORY_OPTIONS = [
  { key: 'helmet', name: 'Mũ bảo hiểm 3/4 cao cấp', price: 30000 },
  { key: 'raincoat', name: 'Áo mưa bộ', price: 20000 },
  { key: 'phoneHolder', name: 'Giá đỡ điện thoại', price: 20000 },
  { key: 'luggageRack', name: 'Baga/thùng đựng hành lý', price: 50000 },
];

export default function RentalWizard({ bike, onClose: closeWizard, onCompleted }: Props) {
  const router = useRouter();
  const onClose = () => { closeWizard(); if (step === 4) router.push('/portal'); };
  const { user, setUser } = useAuthStore();
  const [step, setStep] = useState(0);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rentalType, setRentalType] = useState<'daily' | 'monthly'>('daily');
  const [couponCode, setCouponCode] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('xtbike_selected_coupon') || '';
      if (saved) localStorage.removeItem('xtbike_selected_coupon');
      return saved;
    }
    return '';
  });
  const [promotions, setPromotions] = useState<any[]>([]);
  const [showPromoPicker, setShowPromoPicker] = useState(false);
  const [pickupLocation, setPickupLocation] = useState('Sân bay Đà Nẵng');
  const [services, setServices] = useState({ insurance: true, delivery: false, gear: false });
  const [accessories, setAccessories] = useState<Record<string, boolean>>({ helmet: false, raincoat: false, phoneHolder: false, luggageRack: false });
  const [note, setNote] = useState('');
  const [customerOrigin, setCustomerOrigin] = useState<'domestic' | 'international'>(() =>
    user?.documentType === 'passport' ? 'international' : 'domestic'
  );
  const [tripScope, setTripScope] = useState<'city' | 'touring'>('city');
  const [documentType, setDocumentType] = useState<'cccd' | 'passport'>(() =>
    user?.documentType === 'passport' ? 'passport' : 'cccd'
  );
  const [nationality, setNationality] = useState(() => user?.nationality || '');
  const [hotelAddress, setHotelAddress] = useState(() => user?.hotelAddress || '');
  const [emergencyContact, setEmergencyContact] = useState(() => user?.emergencyContact || '');
  const [booking, setBooking] = useState<any>(null);
  const [payment, setPayment] = useState<any>(null);
  const [contract, setContract] = useState<any>(null);
  const [cccd, setCccd] = useState(() =>
    user?.documentType === 'passport' ? sanitizePassportInput(user?.cccd || '') : sanitizeCccdInput(user?.cccd || '')
  );
  const [license, setLicense] = useState(() =>
    user?.documentType === 'passport' ? sanitizeIdpInput(user?.drivingLicense || '') : sanitizeGplxInput(user?.drivingLicense || '')
  );
  const [licenseClass, setLicenseClass] = useState(user?.drivingLicenseClass || 'A2');
  const [files, setFiles] = useState<Record<string, string>>(() => ({
    cccdFront: user?.cccdFrontImage || '',
    cccdBack: user?.cccdBackImage || '',
    licenseFront: user?.drivingLicenseFrontImage || '',
    licenseBack: user?.drivingLicenseBackImage || '',
  }));
  const isPassportMode = documentType === 'passport';
  const savedDocType: 'cccd' | 'passport' = user?.documentType === 'passport' ? 'passport' : 'cccd';
  const hasSavedValidProfile = Boolean(
    savedDocType === documentType &&
    (savedDocType === 'passport'
      ? !validatePassport(user?.cccd || '', true) &&
        !validateIdp(user?.drivingLicense || '', true) &&
        Boolean(user?.hotelAddress?.trim()) &&
        Boolean(user?.emergencyContact?.trim())
      : !validateCccd(user?.cccd || '', true) &&
        !validateGplx(user?.drivingLicense || '', true)) &&
    user?.cccdFrontImage &&
    user?.cccdBackImage &&
    user?.drivingLicenseFrontImage &&
    user?.drivingLicenseBackImage
  );
  const [editingDocs, setEditingDocs] = useState(!hasSavedValidProfile);

  const switchCustomerOrigin = (origin: 'domestic' | 'international') => {
    setCustomerOrigin(origin);
    const nextDocType: 'cccd' | 'passport' = origin === 'international' ? 'passport' : 'cccd';
    setDocumentType(nextDocType);
    if (nextDocType !== savedDocType) {
      setEditingDocs(true);
    }
    setCccd(prev => (nextDocType === 'passport' ? sanitizePassportInput(prev) : sanitizeCccdInput(prev)));
    setLicense(prev => (nextDocType === 'passport' ? sanitizeIdpInput(prev) : sanitizeGplxInput(prev)));
    if (origin === 'international') {
      setPaymentMode('deposit');
    }
  };

  const switchTripScope = (scope: 'city' | 'touring') => {
    setTripScope(scope);
    if (scope === 'touring') {
      setPaymentMode('deposit');
    }
  };
  const [paymentMode, setPaymentMode] = useState<'full' | 'deposit'>('full');
  const [loading, setLoading] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [signed, setSigned] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [draftSignature, setDraftSignature] = useState('');
  const [draftContractTerms, setDraftContractTerms] = useState('');

  const days = Math.max(1, Math.ceil((new Date(endDate || Date.now() + 86400000).getTime() - new Date(startDate || Date.now()).getTime()) / 86400000));
  const serviceTotal = (services.insurance ? 100000 : 0) + (services.delivery ? 100000 : 0) + (services.gear ? 80000 : 0);
  const accessoryTotal = ACCESSORY_OPTIONS.reduce((total, item) => total + (accessories[item.key] ? item.price : 0), 0);
  const monthlyPrice = Math.round(bike.pricePerDay * 26 * 0.8);
  const rentalMonths = Math.max(1, Math.ceil(days / 30));
  const packageDiscount = rentalType === 'monthly' ? Math.max(0, bike.pricePerDay * 26 * rentalMonths - monthlyPrice * rentalMonths) : 0;
  const rentalBase = rentalType === 'monthly' ? monthlyPrice * rentalMonths : bike.pricePerDay * days;
  const subtotalBeforeDiscount = rentalBase + serviceTotal + accessoryTotal;
  const normalizedCode = couponCode.trim().toUpperCase();
  const matchedPromo = promotions.find((p: any) => String(p.code || '').toUpperCase() === normalizedCode);
  const matchedPromoExhausted = Boolean(
    matchedPromo && (matchedPromo.isExhausted || (matchedPromo.usageLimit > 0 && Number(matchedPromo.usedCount || 0) >= Number(matchedPromo.usageLimit)))
  );
  const promoEligible = matchedPromo
    ? !matchedPromoExhausted &&
      (!matchedPromo.rentalType || matchedPromo.rentalType === 'all' || matchedPromo.rentalType === rentalType) &&
      (!matchedPromo.minOrderAmount || subtotalBeforeDiscount >= Number(matchedPromo.minOrderAmount))
    : false;
  const fallbackPercent = !matchedPromo && promotions.length === 0
    ? (normalizedCode === 'MONTHLY20' && rentalType === 'monthly' ? 20 : normalizedCode === 'WELCOME10' ? 10 : normalizedCode === 'WEEKEND15' ? 15 : 0)
    : 0;
  let discountAmount = 0;
  if (matchedPromo && promoEligible) {
    if (matchedPromo.discountType === 'fixed') {
      discountAmount = Math.min(subtotalBeforeDiscount, Math.max(0, Number(matchedPromo.discountValue) || 0));
    } else {
      let pct = Math.round(subtotalBeforeDiscount * (Number(matchedPromo.discountValue) || 0) / 100);
      if (matchedPromo.maxDiscount > 0) pct = Math.min(pct, Number(matchedPromo.maxDiscount));
      discountAmount = Math.min(subtotalBeforeDiscount, Math.max(0, pct));
    }
  } else if (fallbackPercent > 0) {
    discountAmount = Math.round(subtotalBeforeDiscount * fallbackPercent / 100);
  }
  const couponPercent = matchedPromo && promoEligible
    ? (matchedPromo.discountType === 'fixed' ? 0 : Number(matchedPromo.discountValue || 0))
    : fallbackPercent;
  const rentalTotal = Math.max(0, subtotalBeforeDiscount - discountAmount);
  const deposit =
    customerOrigin === 'international' && tripScope === 'touring'
      ? Math.max(3000000, Math.round(rentalTotal * 0.5))
      : customerOrigin === 'international'
      ? Math.max(1500000, Math.round(rentalTotal * 0.3))
      : tripScope === 'touring'
      ? Math.max(1000000, Math.round(rentalTotal * 0.3))
      : Math.max(20000, Math.round(rentalTotal * 0.1));
  const depositTierLabel =
    customerOrigin === 'international' && tripScope === 'touring'
      ? 'Cọc thế chân khách Quốc tế đi phượt (tối thiểu 3.000.000 đ hoặc 50%, hoàn 100% khi trả xe nguyên vẹn)'
      : customerOrigin === 'international'
      ? 'Cọc thế chân khách Quốc tế nội thành (tối thiểu 1.500.000 đ hoặc 30%, hoàn 100%)'
      : tripScope === 'touring'
      ? 'Cọc bảo đảm đi phượt đường dài / Đèo Hải Vân (tối thiểu 1.000.000 đ hoặc 30%, hoàn 100%)'
      : 'Tiền cọc giữ xe tiêu chuẩn (10% giá trị đơn)';

  const requiresFullPlusDeposit = customerOrigin === 'international' || tripScope === 'touring';
  // High-risk rentals (international / touring) MUST pay 100% rental fee + security deposit upfront
  const finalPayAmount = requiresFullPlusDeposit
    ? rentalTotal + deposit
    : (paymentMode === 'full' ? rentalTotal : deposit);
  const selectedAccessoriesList = ACCESSORY_OPTIONS.filter(item => accessories[item.key]);

  useEffect(() => {
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 86400000);
    const date = (d: Date) => d.toISOString().slice(0, 10);
    setStartDate(date(today)); setEndDate(date(tomorrow));
    api.get('/promotions/public')
      .then(res => {
        if (Array.isArray(res.data?.data)) setPromotions(res.data.data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (step !== 4 || !booking) return;
    api.get('/payments').then(response => {
      const found = (response.data?.data || []).find((item: any) => item.booking?._id === booking._id || item.booking === booking._id);
      if (found) setPayment(found);
    }).catch(() => undefined);
  }, [step, booking]);

  const readFile = (key: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setFiles(prev => ({ ...prev, [key]: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const createBooking = async () => {
    setLoading(true);
    try {
      await api.post('/bookings/check-availability', {
        vehicleId: bike.id,
        vehicleName: bike.name,
        startDate,
        endDate,
      });
      if (typeof window !== 'undefined' && !sessionStorage.getItem('accessToken')) {
        toast.error('Vui lòng đăng nhập tài khoản khách hàng để tiếp tục đặt xe.');
        router.push('/login');
        return;
      }
      setStep(1);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Xe hiện không sẵn sàng trong thời gian này.');
    } finally {
      setLoading(false);
    }
  };

  const saveDocuments = async () => {
    const idErr = isPassportMode ? validatePassport(cccd, true) : validateCccd(cccd, true);
    if (idErr) return toast.error(idErr);
    const licenseErr = isPassportMode ? validateIdp(license, true) : validateGplx(license, true);
    if (licenseErr) return toast.error(licenseErr);
    if (isPassportMode) {
      if (!hotelAddress.trim()) {
        return toast.error('Vui lòng nhập địa chỉ Khách sạn / Homestay lưu trú tại Đà Nẵng.');
      }
      if (!emergencyContact.trim()) {
        return toast.error('Vui lòng nhập liên hệ khẩn cấp (WhatsApp, Email hoặc SĐT quốc tế).');
      }
    }
    if (!files.cccdFront || !files.cccdBack) {
      return toast.error(
        isPassportMode
          ? 'Vui lòng tải lên đầy đủ ảnh Trang thông tin Hộ chiếu và Trang Visa/Nhập cảnh.'
          : 'Vui lòng tải lên đầy đủ ảnh Mặt trước và Mặt sau CCCD.'
      );
    }
    if (!files.licenseFront || !files.licenseBack) {
      return toast.error(
        isPassportMode
          ? 'Vui lòng tải lên đầy đủ ảnh 2 mặt Bằng lái Quốc tế (IDP).'
          : 'Vui lòng tải lên đầy đủ ảnh Mặt trước và Mặt sau GPLX.'
      );
    }
    setLoading(true);
    try {
      const res = await api.put('/users/profile', {
        documentType,
        nationality: isPassportMode ? nationality.trim() : 'Việt Nam',
        hotelAddress: hotelAddress.trim(),
        emergencyContact: emergencyContact.trim(),
        cccd: isPassportMode ? sanitizePassportInput(cccd) : sanitizeCccdInput(cccd),
        drivingLicense: isPassportMode ? sanitizeIdpInput(license) : sanitizeGplxInput(license),
        drivingLicenseClass: licenseClass,
        cccdFrontImage: files.cccdFront,
        cccdBackImage: files.cccdBack,
        drivingLicenseFrontImage: files.licenseFront,
        drivingLicenseBackImage: files.licenseBack,
      });
      if (res.data?.data) setUser(res.data.data);
      setEditingDocs(false);
      toast.success(isPassportMode ? 'Đã xác nhận hồ sơ Hộ chiếu & IDP Quốc tế!' : 'Đã xác nhận hồ sơ CCCD & GPLX!');
      setStep(2);
    } catch (error: any) { toast.error(error.response?.data?.message || 'Không thể lưu hồ sơ.'); }
    finally { setLoading(false); }
  };

  const buildDraftContractData = (): StandardContractData => {
    const today = new Date();
    const fmtDate = (d: string) => {
      if (!d) return '';
      const parsed = new Date(d);
      return Number.isNaN(parsed.getTime()) ? d : parsed.toLocaleDateString('vi-VN');
    };
    const bAny = bike as any;
    return {
      contractNumber: booking?.bookingCode ? `${booking.bookingCode} – ${today.getFullYear()}/HĐTX` : undefined,
      signDay: String(today.getDate()).padStart(2, '0'),
      signMonth: String(today.getMonth() + 1).padStart(2, '0'),
      signYear: String(today.getFullYear()),
      location: '128 Bạch Đằng, Hải Châu, TP. Đà Nẵng',
      signPlace: 'Đà Nẵng',
      partyA: {
        fullName: 'Đại diện cửa hàng XTBike Đà Nẵng',
        birthYear: '1990',
        cccd: '048090001234',
        cccdIssueDate: '10/05/2021',
        cccdIssuePlace: 'Cục CS QLHC về TTXH',
        permanentAddress: '128 Bạch Đằng, P. Hải Châu 1, Q. Hải Châu, TP. Đà Nẵng',
        tempAddress: '128 Bạch Đằng, P. Hải Châu 1, Q. Hải Châu, TP. Đà Nẵng',
        phone: '0905 123 456',
      },
      partyB: {
        fullName: user?.fullName || cccd,
        cccd: cccd || user?.cccd || '',
        permanentAddress: user?.address || '',
        phone: user?.phone || '',
        licenseClass,
        licenseNumber: license || user?.drivingLicense || '',
      },
      vehicle: {
        count: '01',
        brand: bAny.brand || bike.name.split(' ')[0] || '',
        type: bike.name,
        color: bAny.color || '',
        engineNumber: bAny.engine || '',
        chassisNumber: bAny.chassisNumber || '',
        licensePlate: bAny.licensePlate || '',
      },
      rentalDuration: rentalType === 'monthly' ? `${rentalMonths} tháng` : `${String(days).padStart(2, '0')} ngày`,
      purpose: 'Di chuyển cá nhân, tham quan du lịch tại Đà Nẵng và các vùng lân cận',
      totalAmountNumber: rentalTotal,
      totalAmountText: rentalTotal.toLocaleString('vi-VN'),
      totalAmountWords: numberToVietnameseWords(rentalTotal),
      depositAmountNumber: deposit,
      paidAmountNumber: 0,
      paymentMethodText: 'Chuyển khoản VietQR',
      paymentDeadlineHour: '17:00',
      paymentDeadlineDate: fmtDate(startDate),
      invoiceNote: 'Xuất hóa đơn điện tử / biên nhận thanh toán theo yêu cầu của Bên B',
      startDate: fmtDate(startDate),
      endDate: fmtDate(endDate),
      noticePeriod: '01 ngày',
      courtName: 'nhân dân TP. Đà Nẵng',
    };
  };

  const signature = () => canvasRef.current?.toDataURL() || '';
  const signContract = async () => {
    if (!acceptedTerms) return toast.error('Vui lòng đọc và xác nhận toàn bộ điều khoản hợp đồng.');
    const value = signature();
    if (!value) return toast.error('Vui lòng ký tên trên khung ký.');

    const contractText = buildStandardContractTerms(buildDraftContractData());

    setDraftSignature(value);
    setDraftContractTerms(contractText);
    setSigned(true);
    setStep(3);
  };

  const payDeposit = async (qrSession: QrSessionData) => {
    setLoading(true);
    try {
      const selectedAccessories = ACCESSORY_OPTIONS.filter(item => accessories[item.key]).map(({ name, price }) => ({ name, price }));
      const paymentType = requiresFullPlusDeposit || paymentMode === 'full' ? 'rental_fee' : 'deposit';
      const res = await api.post('/bookings/checkout', {
        vehicleId: bike.id,
        vehicleName: bike.name,
        startDate,
        endDate,
        pickupLocation,
        customerNote: note,
        accessories: selectedAccessories,
        extraServicesTotal: serviceTotal,
        rentalType,
        customerOrigin,
        tripScope,
        couponCode,
        customerSignature: draftSignature,
        termsAndConditions: draftContractTerms,
        qrSessionId: qrSession._id,
        qrSessionCode: qrSession.sessionCode,
        paymentType,
        amount: qrSession.amount,
      });
      const result = res.data?.data;
      if (result?.booking) setBooking(result.booking);
      if (result?.contract) setContract(result.contract);
      if (result?.payment) setPayment(result.payment);
      onCompleted?.();
      setStep(4);
      toast.success(paymentMode === 'full' ? 'Thanh toán & đặt xe thành công!' : 'Thanh toán cọc & đặt xe thành công!');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Thanh toán chưa thành công.');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = '#0f172a';
    ctx.lineTo(event.clientX - rect.left, event.clientY - rect.top); ctx.stroke(); setSigned(true);
  };

  if (step === 4) return <div className="modal-overlay" onClick={onClose}>
    <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 860, maxHeight: '92vh', overflowY: 'auto', padding: 0 }}>
      <div className="modal-header" style={{ padding: '20px 26px' }}><div><div className="modal-title">Đặt Thuê Xe Mô Tô: {bike.name}</div><div style={{ color: '#64748b', fontSize: 12 }}>Thời gian thuê và hồ sơ điện tử</div></div><button onClick={onClose} style={{ border: 0, background: 'none', fontSize: 24, color: '#94a3b8' }}>×</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', borderBottom: '1px solid #e2e8f0' }}>{steps.map((label, index) => <div key={label} style={{ padding: '14px 6px', textAlign: 'center', color: index === 4 ? '#1463ff' : '#0f9f75', fontWeight: 700, fontSize: 12, borderBottom: index === 4 ? '2px solid #1463ff' : '2px solid transparent' }}>{index + 1}. {label}</div>)}</div>
      <div style={{ textAlign: 'center', padding: '64px 24px 54px' }}>
        <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#d1fae5', color: '#059669', display: 'grid', placeItems: 'center', fontSize: 24, fontWeight: 900, margin: '0 auto 22px' }}>OK</div>
        <h2 style={{ margin: 0, color: '#172033', fontSize: 25 }}>Đặt Xe Moto & Đặt Cọc Thành Công!</h2>
        <div style={{ color: '#64748b', fontSize: 13, marginTop: 8 }}>Mã đơn hàng: <strong style={{ color: '#64748b' }}>{booking?.bookingCode}</strong> · Mã GD: <strong style={{ color: '#64748b' }}>{payment?.paymentCode || 'Đã ghi nhận'}</strong></div>
        <div style={{ maxWidth: 505, margin: '22px auto 0', padding: 18, borderRadius: 14, background: '#f8fafc', border: '1px solid #dbe3ef', textAlign: 'left' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 24px', fontSize: 13 }}>
            <span style={{ color: '#64748b' }}>Xe thuê:</span><strong style={{ textAlign: 'right' }}>{bike.name}</strong>
            <span style={{ color: '#64748b' }}>Thời gian:</span><span style={{ textAlign: 'right' }}>{startDate} đến {endDate}</span>
            <span style={{ color: '#64748b' }}>
              {requiresFullPlusDeposit
                ? 'Đã thanh toán (Tiền thuê + Cọc):'
                : paymentMode === 'full'
                ? 'Số tiền đã thanh toán:'
                : 'Tiền cọc đã thanh toán:'}
            </span><strong style={{ textAlign: 'right', color: '#059669' }}>{money(finalPayAmount)}</strong>
            <span style={{ color: '#64748b' }}>{isPassportMode ? 'Hồ sơ Hộ chiếu & IDP:' : 'Hồ sơ CCCD & GPLX:'}</span><strong style={{ textAlign: 'right', color: '#059669' }}>Đã tải 2 mặt &amp; Lưu hồ sơ</strong>
            <span style={{ color: '#64748b' }}>Trạng thái:</span><strong style={{ textAlign: 'right', color: '#2563eb' }}>Đã xác nhận & Đã ký hợp đồng điện tử</strong>
          </div>
        </div>
        <button className="btn btn-primary" style={{ marginTop: 24, minWidth: 220 }} onClick={onClose}>▣ &nbsp; Xem Đơn Hàng Của Tôi</button>
      </div>
    </div>
  </div>;

  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 860, maxHeight: '92vh', overflowY: 'auto', padding: 0 }}>
      <div className="modal-header" style={{ padding: '20px 26px' }}><div><div className="modal-title">Đặt Thuê Xe Mô Tô: {bike.name}</div><div style={{ color: '#64748b', fontSize: 12 }}>Thời gian thuê và hồ sơ điện tử</div></div><button onClick={onClose} style={{ border: 0, background: 'none', fontSize: 24, color: '#94a3b8' }}>×</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', borderBottom: '1px solid #e2e8f0' }}>{steps.map((label, index) => <div key={label} style={{ padding: '14px 6px', textAlign: 'center', color: index === step ? '#1463ff' : index < step ? '#0f9f75' : '#94a3b8', fontWeight: 700, fontSize: 12, borderBottom: index === step ? '2px solid #1463ff' : '2px solid transparent' }}>{index + 1}. {label}</div>)}</div>
      <div className={`rental-wizard-body step-${step}`} style={{ padding: 28 }}>
        <RentalPricingContext.Provider value={{ rentalType, setRentalType, monthlyPrice, couponCode, setCouponCode, couponPercent, discountAmount, subtotalBeforeDiscount, promotions, showPromoPicker, setShowPromoPicker, depositTierLabel, requiresFullPlusDeposit, matchedPromoExhausted }}>
        {step === 0 && <>
          <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 14, padding: 16, marginBottom: 16 }}>
            Xe <strong>{bike.name}</strong> hỗ trợ cả khách Việt Nam (CCCD + GPLX) và khách Quốc tế (Passport + IDP 1968).
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#334155', marginBottom: 6 }}>Đối tượng khách thuê</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => switchCustomerOrigin('domestic')}
                  style={{
                    padding: '10px 10px',
                    borderRadius: 10,
                    border: customerOrigin === 'domestic' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    background: customerOrigin === 'domestic' ? '#eff6ff' : '#ffffff',
                    color: customerOrigin === 'domestic' ? '#1d4ed8' : '#475569',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>🇻🇳 Khách Việt Nam</div>
                  <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.85, marginTop: 2 }}>CCCD &amp; GPLX VN</div>
                </button>
                <button
                  type="button"
                  onClick={() => switchCustomerOrigin('international')}
                  style={{
                    padding: '10px 10px',
                    borderRadius: 10,
                    border: customerOrigin === 'international' ? '2px solid #7c3aed' : '1px solid #cbd5e1',
                    background: customerOrigin === 'international' ? '#f5f3ff' : '#ffffff',
                    color: customerOrigin === 'international' ? '#6d28d9' : '#475569',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>🌍 Khách Quốc tế</div>
                  <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.85, marginTop: 2 }}>Passport &amp; IDP 1968</div>
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#334155', marginBottom: 6 }}>Phạm vi di chuyển dự kiến</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => switchTripScope('city')}
                  style={{
                    padding: '10px 10px',
                    borderRadius: 10,
                    border: tripScope === 'city' ? '2px solid #059669' : '1px solid #cbd5e1',
                    background: tripScope === 'city' ? '#ecfdf5' : '#ffffff',
                    color: tripScope === 'city' ? '#047857' : '#475569',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>🏙️ Nội thành Đà Nẵng</div>
                  <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.85, marginTop: 2 }}>Bán kính &lt; 50 km</div>
                </button>
                <button
                  type="button"
                  onClick={() => switchTripScope('touring')}
                  style={{
                    padding: '10px 10px',
                    borderRadius: 10,
                    border: tripScope === 'touring' ? '2px solid #d97706' : '1px solid #cbd5e1',
                    background: tripScope === 'touring' ? '#fffbeb' : '#ffffff',
                    color: tripScope === 'touring' ? '#b45309' : '#475569',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div>🏔️ Đi phượt / Liên tỉnh</div>
                  <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.85, marginTop: 2 }}>Đèo Hải Vân, Huế, Hội An...</div>
                </button>
              </div>
            </div>
          </div>

          {(customerOrigin === 'international' || tripScope === 'touring') && (
            <div style={{ background: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: 12, padding: '12px 15px', marginBottom: 16, fontSize: 12.5, color: '#92400e', lineHeight: 1.55 }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>
                🛡️ Chính sách cọc thế chân &amp; Cứu hộ 24/7 cho chuyến đi an toàn
              </div>
              <div>
                • <strong>Tiền cọc thế chân:</strong> <strong>{money(deposit)}</strong> ({depositTierLabel}). Tiền cọc được <strong>hoàn trả 100%</strong> ngay khi bàn giao lại xe nguyên vẹn.
              </div>
              <div>
                • <strong>Cứu hộ 24/7 (Không bỏ lại xe):</strong> Nếu xe gặp sự cố giữa đường (kể cả trên đèo Hải Vân/liên tỉnh), vui lòng bấm nút <strong>SOS Cứu hộ</strong> trên hệ thống để kỹ thuật viên đến sửa hoặc đổi xe tận nơi.
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}><label>Ngày nhận xe<input className="form-input" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></label><label>Ngày trả xe<input className="form-input" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></label></div><label style={{ display: 'block', marginTop: 16 }}>Địa điểm nhận xe<select className="form-input" value={pickupLocation} onChange={e => setPickupLocation(e.target.value)}><option>Sân bay Đà Nẵng</option><option>128 Bạch Đằng, Hải Châu</option><option>Giao tận khách sạn Hải Châu</option></select></label><div style={{ marginTop: 20 }}><strong>Dịch vụ &amp; trang bị đi kèm</strong>{[['insurance', 'Gói bảo hiểm thân vỏ & phụ tùng xe máy', 100000], ['delivery', 'Giao nhận xe tận nơi', 100000], ['gear', 'Bộ giáp bảo hộ phượt cao cấp', 80000]].map(([key, label, price]) => <label key={String(key)} style={{ display: 'flex', justifyContent: 'space-between', padding: 14, border: '1px solid #dbe3ef', borderRadius: 12, marginTop: 10 }}><span><input type="checkbox" checked={Boolean(services[key as keyof typeof services])} onChange={e => setServices({ ...services, [key]: e.target.checked })} /> {label}</span><strong>+{money(Number(price))}</strong></label>)}</div><div style={{ marginTop: 20 }}><strong>Phụ kiện thuê thêm</strong>{ACCESSORY_OPTIONS.map(item => <label key={item.key} style={{ display: 'flex', justifyContent: 'space-between', padding: 14, border: '1px solid #dbe3ef', borderRadius: 12, marginTop: 10 }}><span><input type="checkbox" checked={accessories[item.key]} onChange={e => setAccessories({ ...accessories, [item.key]: e.target.checked })} /> {item.name}</span><strong>+{money(item.price)}</strong></label>)}</div><textarea className="form-input" style={{ marginTop: 18 }} placeholder="Ghi chú cho bộ phận kỹ thuật & giao xe (VD: lộ trình đi phượt, giờ hạ cánh...)" value={note} onChange={e => setNote(e.target.value)} /><Summary bike={bike} days={days} serviceTotal={serviceTotal + accessoryTotal} total={rentalTotal} deposit={deposit} /><button className="btn btn-primary" style={{ float: 'right', marginTop: 18 }} onClick={createBooking} disabled={loading}>{loading ? 'Đang kiểm tra xe...' : isPassportMode ? 'Tiếp tục cung cấp Hộ chiếu & IDP →' : 'Tiếp tục cung cấp CCCD & Bằng lái →'}</button></>}
        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: '10px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>Loại giấy tờ định danh:</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => switchCustomerOrigin('domestic')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: !isPassportMode ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                    background: !isPassportMode ? '#eff6ff' : '#ffffff',
                    color: !isPassportMode ? '#1d4ed8' : '#475569',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🇻🇳 CCCD &amp; GPLX Việt Nam
                </button>
                <button
                  type="button"
                  onClick={() => switchCustomerOrigin('international')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: isPassportMode ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                    background: isPassportMode ? '#f5f3ff' : '#ffffff',
                    color: isPassportMode ? '#6d28d9' : '#475569',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🌍 Hộ chiếu (Passport) &amp; IDP 1968
                </button>
              </div>
            </div>

            {!editingDocs && hasSavedValidProfile ? (
              <>
                <div style={{ background: '#ecfdf5', border: '1.5px solid #6ee7b7', borderRadius: 14, padding: '16px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#065f46', marginBottom: 4 }}>
                      ✓ Hồ sơ {isPassportMode ? 'Hộ chiếu & IDP Quốc tế' : 'CCCD & GPLX'} đã được cập nhật sẵn trong tài khoản
                    </div>
                    <div style={{ fontSize: 12.5, color: '#047857' }}>
                      Bạn có thể dùng ngay hồ sơ này để ký hợp đồng điện tử mà không cần nhập lại.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingDocs(true)}
                    style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid #10b981', background: '#ffffff', color: '#047857', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Cập nhật / Đổi giấy tờ
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>{isPassportMode ? 'Số Hộ chiếu (Passport)' : 'Số CCCD'}</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a', fontFamily: 'monospace', marginTop: 2 }}>{cccd}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>{isPassportMode ? 'Số Bằng lái Quốc tế (IDP)' : 'Số GPLX'}</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a', fontFamily: 'monospace', marginTop: 2 }}>{license}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Hạng bằng lái</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#1463ff', marginTop: 2 }}>Hạng {licenseClass}</div>
                  </div>
                </div>

                {isPassportMode && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 12, padding: 12, fontSize: 12.5 }}>
                    <div><span style={{ color: '#64748b' }}>Quốc tịch:</span> <strong style={{ color: '#0f172a' }}>{nationality || 'Quốc tế'}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Khách sạn lưu trú:</span> <strong style={{ color: '#0f172a' }}>{hotelAddress}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Liên hệ khẩn cấp:</span> <strong style={{ color: '#0f172a' }}>{emergencyContact}</strong></div>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                  {[
                    { label: isPassportMode ? 'Trang thông tin Hộ chiếu' : 'Mặt trước CCCD', src: files.cccdFront },
                    { label: isPassportMode ? 'Trang Visa / Nhập cảnh' : 'Mặt sau CCCD', src: files.cccdBack },
                    { label: isPassportMode ? 'Mặt trước IDP 1968' : 'Mặt trước GPLX', src: files.licenseFront },
                    { label: isPassportMode ? 'Mặt sau IDP / Bằng gốc' : 'Mặt sau GPLX', src: files.licenseBack },
                  ].map(doc => (
                    <div key={doc.label} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 8, background: '#ffffff' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 6 }}>{doc.label}</div>
                      <img
                        src={doc.src?.startsWith('data:') ? doc.src : resolveMediaUrl(doc.src)}
                        alt={doc.label}
                        style={{ width: '100%', height: 78, objectFit: 'cover', borderRadius: 7, display: 'block' }}
                      />
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div style={{ background: isPassportMode ? '#f5f3ff' : '#fffbeb', border: `1px solid ${isPassportMode ? '#c4b5fd' : '#fcd34d'}`, borderRadius: 12, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: isPassportMode ? '#5b21b6' : '#92400e' }}>
                      {isPassportMode
                        ? 'Hoàn thiện hồ sơ Khách Quốc tế (Passport & Bằng lái Quốc tế IDP)'
                        : 'Hoàn thiện hồ sơ định danh CCCD & GPLX'}
                    </div>
                    <div style={{ fontSize: 12.5, color: isPassportMode ? '#6d28d9' : '#b45309', marginTop: 2 }}>
                      {isPassportMode
                        ? 'Vui lòng nhập số Hộ chiếu (6-9 ký tự), số IDP 1968, địa chỉ khách sạn lưu trú, liên hệ khẩn cấp (WhatsApp/Email) và tải lên 4 ảnh rõ nét.'
                        : <>Vui lòng nhập đúng <strong>12 chữ số</strong> CCCD, <strong>12 chữ số</strong> GPLX và tải lên ảnh 2 mặt rõ nét. Hồ sơ sẽ được lưu tự động cho các lần thuê sau.</>}
                    </div>
                  </div>
                  {hasSavedValidProfile && (
                    <button
                      type="button"
                      onClick={() => setEditingDocs(false)}
                      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #d97706', background: '#ffffff', color: '#92400e', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Dùng lại hồ sơ cũ
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 140px', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                      <label style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>
                        {isPassportMode ? 'Số Hộ chiếu (Passport) *' : 'Số CCCD *'}
                      </label>
                      {!isPassportMode ? (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: cccd.length === CCCD_LENGTH ? '#059669' : '#d97706' }}>
                          {cccd.length}/{CCCD_LENGTH} {cccd.length === CCCD_LENGTH ? '✓' : ''}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: !validatePassport(cccd, true) ? '#059669' : '#d97706' }}>
                          {cccd.length}/6-9 {!validatePassport(cccd, true) ? '✓' : ''}
                        </span>
                      )}
                    </div>
                    <input
                      className="form-input"
                      type={isPassportMode ? 'text' : 'tel'}
                      inputMode={isPassportMode ? 'text' : 'numeric'}
                      maxLength={isPassportMode ? 9 : CCCD_LENGTH}
                      placeholder={isPassportMode ? 'VD: P12345678' : 'VD: 048200001234'}
                      value={cccd}
                      onChange={e => setCccd(isPassportMode ? sanitizePassportInput(e.target.value) : sanitizeCccdInput(e.target.value))}
                      style={{
                        borderColor:
                          cccd.length > 0 && (isPassportMode ? Boolean(validatePassport(cccd, true)) : cccd.length < CCCD_LENGTH)
                            ? '#f59e0b'
                            : undefined,
                      }}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                      <label style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>
                        {isPassportMode ? 'Số Bằng lái Quốc tế (IDP) *' : 'Số GPLX *'}
                      </label>
                      {!isPassportMode ? (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: license.length === GPLX_LENGTH ? '#059669' : '#d97706' }}>
                          {license.length}/{GPLX_LENGTH} {license.length === GPLX_LENGTH ? '✓' : ''}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: !validateIdp(license, true) ? '#059669' : '#d97706' }}>
                          {license.length}/6-15 {!validateIdp(license, true) ? '✓' : ''}
                        </span>
                      )}
                    </div>
                    <input
                      className="form-input"
                      type={isPassportMode ? 'text' : 'tel'}
                      inputMode={isPassportMode ? 'text' : 'numeric'}
                      maxLength={isPassportMode ? 15 : GPLX_LENGTH}
                      placeholder={isPassportMode ? 'VD: IDP-480912' : 'VD: 480123456789'}
                      value={license}
                      onChange={e => setLicense(isPassportMode ? sanitizeIdpInput(e.target.value) : sanitizeGplxInput(e.target.value))}
                      style={{
                        borderColor:
                          license.length > 0 && (isPassportMode ? Boolean(validateIdp(license, true)) : license.length < GPLX_LENGTH)
                            ? '#f59e0b'
                            : undefined,
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#334155', marginBottom: 5 }}>Hạng bằng *</label>
                    <select className="form-input" value={licenseClass} onChange={e => setLicenseClass(e.target.value)}>
                      <option value="A1">Hạng A1</option>
                      <option value="A2">Hạng A2</option>
                      <option value="B1">Hạng B1</option>
                      <option value="B2">Hạng B2</option>
                      {isPassportMode && <option value="IDP-A">IDP Hạng A (Moto)</option>}
                    </select>
                  </div>
                </div>

                {isPassportMode && (
                  <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#334155', marginBottom: 5 }}>Quốc tịch</label>
                      <input
                        className="form-input"
                        placeholder="VD: Australia, USA..."
                        value={nationality}
                        onChange={e => setNationality(e.target.value)}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#334155', marginBottom: 5 }}>Khách sạn / Homestay lưu trú *</label>
                      <input
                        className="form-input"
                        placeholder="VD: Sala Danang Beach Hotel, 36 Lâm Hoành..."
                        value={hotelAddress}
                        onChange={e => setHotelAddress(e.target.value)}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#334155', marginBottom: 5 }}>Liên hệ khẩn cấp (WhatsApp/Email) *</label>
                      <input
                        className="form-input"
                        placeholder="VD: +61 412 345 678 / email..."
                        value={emergencyContact}
                        onChange={e => setEmergencyContact(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>
                    {isPassportMode
                      ? 'Hình ảnh Hộ chiếu, Visa & Bằng lái Quốc tế (4 ảnh bắt buộc)'
                      : 'Hình ảnh giấy tờ định danh (4 ảnh bắt buộc)'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <Upload label={isPassportMode ? 'Trang thông tin Hộ chiếu (Passport)' : 'Mặt trước CCCD'} value={files.cccdFront} onChange={file => readFile('cccdFront', file)} />
                    <Upload label={isPassportMode ? 'Trang Visa / Dấu nhập cảnh VN' : 'Mặt sau CCCD'} value={files.cccdBack} onChange={file => readFile('cccdBack', file)} />
                    <Upload label={isPassportMode ? 'Mặt trước Bằng lái Quốc tế (IDP)' : 'Mặt trước GPLX'} value={files.licenseFront} onChange={file => readFile('licenseFront', file)} />
                    <Upload label={isPassportMode ? 'Mặt sau IDP / Bằng lái gốc' : 'Mặt sau GPLX'} value={files.licenseBack} onChange={file => readFile('licenseBack', file)} />
                  </div>
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setStep(0)}>← Quay lại</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={!editingDocs && hasSavedValidProfile ? () => setStep(2) : saveDocuments}
                disabled={loading}
              >
                {loading
                  ? 'Đang lưu hồ sơ...'
                  : !editingDocs && hasSavedValidProfile
                  ? 'Sử dụng hồ sơ này & Tiếp tục ký hợp đồng →'
                  : 'Lưu hồ sơ & Tiếp tục ký hợp đồng →'}
              </button>
            </div>
          </div>
        )}
        {step === 2 && (
          <>
            <div style={{ maxHeight: 440, overflowY: 'auto', borderRadius: 12 }}>
              <StandardRentalContractDocument
                mode="populated"
                data={buildDraftContractData()}
                compact
              />
            </div>

            {/* Checkbox accept */}
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 16, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              <input type="checkbox" checked={acceptedTerms} onChange={e => setAcceptedTerms(e.target.checked)} style={{ marginTop: 2, width: 16, height: 16, accentColor: '#00bfa5' }} />
              <span>Tôi đã đọc, hiểu rõ và đồng ý với toàn bộ điều khoản Hợp đồng cho thuê xe máy điện tử này.</span>
            </label>

            {/* Signature canvas */}
            <div style={{ marginTop: 20 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>Chữ ký điện tử của Bên B</div>
              <canvas
                ref={canvasRef}
                width={760}
                height={160}
                style={{ width: '100%', border: '2px dashed #cbd5e1', borderRadius: 12, background: '#fafafa', touchAction: 'none', cursor: 'crosshair' }}
                onPointerDown={e => {
                  const ctx = canvasRef.current?.getContext('2d');
                  const rect = e.currentTarget.getBoundingClientRect();
                  ctx?.beginPath();
                  ctx?.moveTo(e.clientX - rect.left, e.clientY - rect.top);
                }}
                onPointerMove={e => { if (e.buttons === 1) draw(e); }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 13 }}
                    onClick={() => setStep(1)}
                  >
                    ← Quay lại
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 13 }}
                    onClick={() => { canvasRef.current?.getContext('2d')?.clearRect(0, 0, 760, 160); setSigned(false); setDraftSignature(''); }}
                  >
                    Xóa chữ ký
                  </button>
                </div>
                <button
                  className="btn btn-primary"
                  disabled={!signed || !acceptedTerms || loading}
                  onClick={signContract}
                  style={{ minWidth: 220 }}
                >
                  {loading ? 'Đang xử lý...' : 'Ký Hợp Đồng & Tiếp Tục →'}
                </button>
              </div>
            </div>
          </>
        )}
        {step === 3 && (
          <div style={{ maxWidth: 640, margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <h3 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', margin: '0 0 6px 0' }}>
                📱 Quét Mã VietQR Thanh Toán Đơn Đặt Xe
              </h3>
              <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
                Đơn đặt xe chỉ được xác nhận sau khi bạn hoàn tất quét mã thanh toán trong thời hạn 30 giây
              </p>
            </div>

            {/* Payment Mode: High-risk rentals MUST pay 100% rental + refundable security deposit */}
            {requiresFullPlusDeposit ? (
              <div style={{ padding: '14px 16px', borderRadius: 12, border: '2px solid #d97706', background: '#fffbeb', marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: '#92400e' }}>
                    🔒 Bắt buộc thanh toán 100% tiền thuê + Cọc thế chân
                  </div>
                  <span style={{ fontSize: 11, background: '#d97706', color: '#fff', padding: '2px 8px', borderRadius: 6, fontWeight: 700 }}>
                    {customerOrigin === 'international' ? 'Khách Quốc tế' : 'Đi phượt đường dài'}
                  </span>
                </div>
                <div style={{ fontSize: 22, fontWeight: 900, color: '#b45309', marginTop: 6 }}>
                  {money(finalPayAmount)}
                </div>
                <div style={{ fontSize: 12, color: '#92400e', marginTop: 4, lineHeight: 1.5 }}>
                  Bao gồm <strong>{money(rentalTotal)}</strong> tiền thuê xe &amp; dịch vụ + <strong>{money(deposit)}</strong> tiền cọc thế chân (hoàn trả 100% khi trả xe nguyên vẹn).
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
                <button
                  type="button"
                  onClick={() => setPaymentMode('full')}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: paymentMode === 'full' ? '2px solid #059669' : '1px solid #cbd5e1',
                    background: paymentMode === 'full' ? '#ecfdf5' : '#ffffff',
                    color: paymentMode === 'full' ? '#047857' : '#475569',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5 }}>Thanh toán trọn gói</div>
                    <span style={{ fontSize: 10.5, background: '#059669', color: '#fff', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>Bao gồm phụ kiện</span>
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#059669', marginTop: 4 }}>
                    {money(rentalTotal)}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                    Tiền xe + dịch vụ &amp; tất cả phụ kiện
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMode('deposit')}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: paymentMode === 'deposit' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    background: paymentMode === 'deposit' ? '#eff6ff' : '#ffffff',
                    color: paymentMode === 'deposit' ? '#1d4ed8' : '#475569',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>Đặt cọc trước giữ xe</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: '#2563eb', marginTop: 4 }}>
                    {money(deposit)}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                    Thanh toán phần còn lại khi nhận xe
                  </div>
                </button>
              </div>
            )}

            <VietQrPaymentBox
              bookingId={booking?._id}
              bookingCode={booking?.bookingCode || bike.name}
              amount={finalPayAmount}
              type={requiresFullPlusDeposit || paymentMode === 'full' ? 'rental_fee' : 'deposit'}
              accentColor={requiresFullPlusDeposit ? '#d97706' : paymentMode === 'full' ? '#059669' : '#2563eb'}
              qrSize={250}
              confirmLabel={`Tôi Đã Chuyển Khoản ${money(finalPayAmount)}`}
              confirmLoading={loading}
              onConfirmPayment={payDeposit}
              extraContentAfterCard={
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 18px', fontSize: 13, marginBottom: 18 }}>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: 10, fontSize: 13.5 }}>
                    📋 Bảng Kê Chi Tiết Số Tiền Đặt Xe
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ color: '#475569' }}>Tiền thuê xe ({bike.name} • {days} ngày):</span>
                    <strong>{money(rentalBase)}</strong>
                  </div>

                  {selectedAccessoriesList.length > 0 ? (
                    <div style={{ margin: '8px 0', padding: '8px 12px', background: '#eff6ff', borderRadius: 8, border: '1px solid #dbeafe' }}>
                      <div style={{ fontWeight: 700, color: '#1e40af', marginBottom: 4 }}>
                        Phụ kiện đi kèm ({selectedAccessoriesList.length} món):
                      </div>
                      {selectedAccessoriesList.map((item) => (
                        <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#334155', marginLeft: 6 }}>
                          <span>+ {item.name}:</span>
                          <strong>+{money(item.price)}</strong>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#1e40af', fontWeight: 700, borderTop: '1px dashed #bfdbfe', marginTop: 6, paddingTop: 4 }}>
                        <span>Tổng tiền phụ kiện:</span>
                        <span>+{money(accessoryTotal)}</span>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 12, marginBottom: 6 }}>
                      <span>Phụ kiện đi kèm:</span>
                      <span>Không chọn (0 đ)</span>
                    </div>
                  )}

                  {serviceTotal > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ color: '#475569' }}>Dịch vụ bổ sung:</span>
                      <strong>+{money(serviceTotal)}</strong>
                    </div>
                  )}

                  {discountAmount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#059669', marginBottom: 6 }}>
                      <span>Ưu đãi voucher ({couponCode}):</span>
                      <strong>-{money(discountAmount)}</strong>
                    </div>
                  )}

                  {requiresFullPlusDeposit && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#b45309', marginBottom: 6, fontWeight: 700 }}>
                      <span>Tiền cọc thế chân (Hoàn 100% khi trả xe nguyên vẹn):</span>
                      <strong>+{money(deposit)}</strong>
                    </div>
                  )}

                  <div style={{ borderTop: '2px solid #cbd5e1', marginTop: 10, paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a' }}>
                      {requiresFullPlusDeposit ? 'TỔNG THANH TOÁN NGAY (TIỀN THUÊ + CỌC):' : 'TỔNG CỘNG ĐƠN ĐẶT XE:'}
                    </span>
                    <span style={{ fontSize: 18, fontWeight: 900, color: requiresFullPlusDeposit ? '#b45309' : '#059669' }}>
                      {money(requiresFullPlusDeposit ? rentalTotal + deposit : rentalTotal)}
                    </span>
                  </div>
                </div>
              }
            />
          </div>
        )}
        {step === 4 && <div style={{ textAlign: 'center', padding: 30 }}><div style={{ fontSize: 32, fontWeight: 900, color: '#0f9f75' }}>OK</div><h2>Đặt xe & đặt cọc thành công!</h2><p>Mã đơn hàng: <strong>{booking?.bookingCode}</strong></p><p>Hồ sơ CCCD & GPLX đã lưu · Hợp đồng đã ký · Cọc đã thanh toán</p><button className="btn btn-primary" onClick={onClose}>Xem đơn hàng của tôi</button></div>}
        </RentalPricingContext.Provider>
      </div>
    </div>
  </div>;
}

function Upload({ label, value, onChange }: { label: string; value?: string; onChange: (file?: File) => void }) {
  const previewSrc = value ? (value.startsWith('data:') ? value : resolveMediaUrl(value)) : '';
  return (
    <label
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        padding: previewSrc ? 8 : '16px 12px',
        borderRadius: 12,
        border: previewSrc ? '1.5px solid #10b981' : '1.5px dashed #cbd5e1',
        background: previewSrc ? '#f0fdf4' : '#f8fafc',
        cursor: 'pointer',
        minHeight: 126,
        position: 'relative',
        transition: 'all 0.15s ease',
      }}
    >
      <input
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => onChange(e.target.files?.[0])}
      />
      {previewSrc ? (
        <div style={{ width: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#065f46' }}>✓ {label}</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: 6 }}>Đổi ảnh</span>
          </div>
          <img
            src={previewSrc}
            alt={label}
            style={{ width: '100%', height: 92, objectFit: 'cover', borderRadius: 8, display: 'block' }}
          />
        </div>
      ) : (
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 34, height: 34, borderRadius: '50%', background: '#e0e7ff', color: '#2563eb', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800, marginBottom: 6 }}>
            +
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b' }}>{label} *</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Nhấn để tải ảnh rõ nét (JPG, PNG)</div>
        </div>
      )}
    </label>
  );
}
function Summary({ bike, days, serviceTotal, total, deposit }: { bike: Bike; days: number; serviceTotal: number; total: number; deposit: number }) {
  const pricing = useContext(RentalPricingContext);
  const promos: any[] = pricing.promotions || [];
  return <div style={{ background: '#f8fafc', border: '1px solid #dbe3ef', borderRadius: 12, padding: 16, marginTop: 18, lineHeight: 1.8 }}>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
      <button type="button" className={pricing.rentalType === 'daily' ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => pricing.setRentalType('daily')}>Gói theo ngày<br /><small>{money(bike.pricePerDay)}/ngày</small></button>
      <button type="button" className={pricing.rentalType === 'monthly' ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => pricing.setRentalType('monthly')}>Gói theo tháng<br /><small>{money(pricing.monthlyPrice)}/30 ngày · tiết kiệm 20%</small></button>
    </div>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
      <input
        className="form-input"
        style={{ flex: 1, minWidth: 180 }}
        value={pricing.couponCode}
        onChange={e => pricing.setCouponCode(e.target.value.toUpperCase())}
        placeholder="Nhập mã giảm giá (VD: WELCOME10...)"
      />
      <button
        type="button"
        onClick={() => pricing.setShowPromoPicker(!pricing.showPromoPicker)}
        style={{
          padding: '10px 14px',
          borderRadius: 10,
          border: '1.5px solid #2563eb',
          background: pricing.showPromoPicker ? '#2563eb' : '#eff6ff',
          color: pricing.showPromoPicker ? '#ffffff' : '#1d4ed8',
          fontWeight: 700,
          fontSize: 12.5,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        🎁 Khuyến mãi ({promos.length})
      </button>
      {pricing.discountAmount > 0 && (
        <span style={{ color: '#059669', fontSize: 12.5, fontWeight: 800, whiteSpace: 'nowrap' }}>
          -{money(pricing.discountAmount)}
        </span>
      )}
    </div>

    {pricing.showPromoPicker && (
      <div style={{ background: '#ffffff', border: '1px solid #bfdbfe', borderRadius: 12, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#1e3a8a', marginBottom: 8 }}>
          Chọn mã khuyến mãi đang áp dụng ({promos.length} mã)
        </div>
        {promos.length === 0 ? (
          <div style={{ fontSize: 12.5, color: '#64748b' }}>Hiện chưa có mã khuyến mãi nào đang mở.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 210, overflowY: 'auto' }}>
            {promos.map((p: any) => {
              const isSelected = String(pricing.couponCode || '').toUpperCase() === String(p.code).toUpperCase();
              const used = Number(p.usedCount || 0);
              const limit = Number(p.usageLimit || 0);
              const isExhausted = Boolean(p.isExhausted || (limit > 0 && used >= limit));
              const typeOk = !p.rentalType || p.rentalType === 'all' || p.rentalType === pricing.rentalType;
              const minOk = !p.minOrderAmount || pricing.subtotalBeforeDiscount >= Number(p.minOrderAmount);
              const canUse = !isExhausted && typeOk && minOk;
              const discLabel = p.discountType === 'fixed'
                ? `Giảm ${money(Number(p.discountValue || 0))}`
                : `Giảm ${p.discountValue}%${p.maxDiscount > 0 ? ` (tối đa ${money(Number(p.maxDiscount))})` : ''}`;
              return (
                <div
                  key={p._id || p.code}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '9px 12px',
                    borderRadius: 10,
                    border: isExhausted ? '1px solid #fecaca' : isSelected ? '1.5px solid #10b981' : '1px solid #e2e8f0',
                    background: isExhausted ? '#fef2f2' : isSelected ? '#ecfdf5' : '#f8fafc',
                    opacity: canUse ? 1 : 0.72,
                  }}
                >
                  <div style={{ lineHeight: 1.4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800, fontSize: 12.5, color: isExhausted ? '#dc2626' : '#1d4ed8', background: isExhausted ? '#fee2e2' : '#dbeafe', padding: '2px 7px', borderRadius: 6 }}>
                        {p.code}
                      </span>
                      <strong style={{ fontSize: 12.5, color: '#0f172a' }}>{p.title}</strong>
                      <span style={{ fontSize: 11.5, fontWeight: 800, color: '#ea580c' }}>{discLabel}</span>
                      {limit > 0 && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: isExhausted ? '#dc2626' : '#047857', background: isExhausted ? '#fee2e2' : '#dcfce7', padding: '1px 7px', borderRadius: 999 }}>
                          {isExhausted ? `Đã hết lượt (${used}/${limit} vé)` : `Đã dùng ${used}/${limit} vé`}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: isExhausted ? '#dc2626' : '#64748b', marginTop: 2 }}>
                      {isExhausted
                        ? 'Mã khuyến mãi này đã hết lượt sử dụng.'
                        : !typeOk
                        ? `Chỉ áp dụng cho gói thuê theo ${p.rentalType === 'monthly' ? 'tháng' : 'ngày'}`
                        : !minOk
                        ? `Áp dụng cho đơn từ ${money(Number(p.minOrderAmount))}`
                        : (p.description || 'Đủ điều kiện áp dụng ngay cho đơn này')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isExhausted || (!canUse && !isSelected)}
                    onClick={() => {
                      if (isExhausted) return;
                      if (isSelected) {
                        pricing.setCouponCode('');
                        toast('Đã bỏ áp dụng mã khuyến mãi.');
                      } else {
                        pricing.setCouponCode(p.code);
                        pricing.setShowPromoPicker(false);
                        toast.success(`Đã áp dụng mã ${p.code}!`);
                      }
                    }}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: 'none',
                      background: isExhausted ? '#cbd5e1' : isSelected ? '#dc2626' : canUse ? '#10b981' : '#cbd5e1',
                      color: '#ffffff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: !isExhausted && (canUse || isSelected) ? 'pointer' : 'not-allowed',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isExhausted ? 'Hết lượt' : isSelected ? 'Bỏ chọn' : 'Áp dụng'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    )}

    {pricing.matchedPromoExhausted && (
      <div style={{ fontSize: 12, fontWeight: 700, color: '#dc2626', marginBottom: 6 }}>
        ⚠️ Mã khuyến mãi {pricing.couponCode} đã hết lượt sử dụng và không thể áp dụng.
      </div>
    )}
    <div>Tiền thuê xe ({days} ngày): <strong style={{ float: 'right' }}>{money(pricing.rentalType === 'monthly' ? pricing.monthlyPrice * Math.max(1, Math.ceil(days / 30)) : bike.pricePerDay * days)}</strong></div>
    <div>Dịch vụ &amp; phụ kiện: <strong style={{ float: 'right' }}>{money(serviceTotal)}</strong></div>
    {pricing.discountAmount > 0 && (
      <div style={{ color: '#059669' }}>Giảm giá khuyến mãi ({pricing.couponCode}): <strong style={{ float: 'right' }}>-{money(pricing.discountAmount)}</strong></div>
    )}
    <div style={{ margin: '8px 0', borderTop: '1px solid #cbd5e1' }} /* taste-skill-ignore */ />
    <div style={{ fontSize: 17, fontWeight: 800 }}>Tổng chi phí thuê: <strong style={{ float: 'right', color: '#1463ff' }}>{money(total)}</strong></div>
    <div>Tiền cọc thế chân: <strong style={{ float: 'right', color: '#1463ff' }}>{money(deposit)}</strong></div>
    {pricing.requiresFullPlusDeposit && (
      <div style={{ fontSize: 15.5, fontWeight: 900, color: '#b45309', marginTop: 4, paddingTop: 6, borderTop: '1px dashed #fcd34d' }}>
        Tổng thanh toán khi đặt (Tiền thuê + Cọc): <strong style={{ float: 'right' }}>{money(total + deposit)}</strong>
      </div>
    )}
    {pricing.depositTierLabel && (
      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2, lineHeight: 1.4 }}>{pricing.depositTierLabel}</div>
    )}
  </div>;
}
