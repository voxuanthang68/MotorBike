'use client';

import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { displayCleanInt, parseCleanInt, sanitizeIntegerInput } from '@/lib/phone';
import StandardRentalContractDocument, { mapContractToStandardData } from '@/components/contract/StandardRentalContractDocument';
import HandoverProtocolModal from '@/components/booking/HandoverProtocolModal';
import VietQrPaymentBox, { QrSessionData } from '@/components/payment/VietQrPaymentBox';
import { handleImageError, PHOTO_IMAGE_FALLBACK, resolveMediaUrl, resolveVehicleImage } from '@/lib/media';
import {
  Phone,
  Camera,
  FileText,
  X,
  CheckCircle,
  Calendar,
  Clock,
  Car,
  User as UserIcon,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';

interface TodayTasksProps {
  standalone?: boolean;
}

export default function TodayTasks({ standalone = false }: TodayTasksProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'overdue' | 'pickup' | 'return'>('overdue');

  // Modals state
  const [returnModalContract, setReturnModalContract] = useState<any | null>(null);
  const [handoverModalContract, setHandoverModalContract] = useState<any | null>(null);
  const [detailModalContract, setDetailModalContract] = useState<any | null>(null);
  const [imagesModalContract, setImagesModalContract] = useState<any | null>(null);

  // Return form state
  const [returnDate, setReturnDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [returnOdometer, setReturnOdometer] = useState<number | string>('');
  const [returnExtraFee, setReturnExtraFee] = useState<number>(0);
  const [returnNote, setReturnNote] = useState('');
  const [returnPaymentMethod, setReturnPaymentMethod] = useState<'cash' | 'qr'>('cash');
  const [returnDebtSettled, setReturnDebtSettled] = useState(false);
  const [returnQrPaidSession, setReturnQrPaidSession] = useState<QrSessionData | null>(null);

  // Fetch real Contracts from DB
  const {
    data: contractsData,
    isLoading: contractsLoading,
    refetch: refetchContracts,
  } = useQuery({
    queryKey: ['contracts-today'],
    queryFn: async () => {
      try {
        const res = await api.get('/contracts');
        return res.data?.data || [];
      } catch (err: any) {
        console.error('Lỗi tải danh sách hợp đồng thật:', err);
        return [];
      }
    },
    refetchInterval: 10000,
  });

  // Fetch real Bookings from DB
  const {
    data: bookingsData,
    isLoading: bookingsLoading,
    refetch: refetchBookings,
  } = useQuery({
    queryKey: ['bookings-today'],
    queryFn: async () => {
      try {
        const res = await api.get('/bookings?limit=100');
        return res.data?.data || [];
      } catch (err: any) {
        console.error('Lỗi tải danh sách đặt xe thật:', err);
        return [];
      }
    },
    refetchInterval: 10000,
  });

  // Format currency
  const formatMoney = (val?: number | null) => {
    const num = Number(val || 0);
    return `${num.toLocaleString('vi-VN')} đ`;
  };

  // Format short date
  const formatDate = (dateStr?: string | Date) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1)
      .toString()
      .padStart(2, '0')}/${d.getFullYear()} ${d.getHours().toString().padStart(2, '0')}:${d
      .getMinutes()
      .toString()
      .padStart(2, '0')}`;
  };

  // Process REAL tasks
  const { overdueList, pickupList, returnList } = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    const contracts: any[] = Array.isArray(contractsData) ? contractsData : [];
    const bookings: any[] = Array.isArray(bookingsData) ? bookingsData : [];

    const overdue: any[] = [];
    const pickup: any[] = [];
    const toReturn: any[] = [];

    // 1. Process real contracts
    const handledBookingIds = new Set<string>();
    contracts.forEach((c) => {
      const bookingObj = typeof c.booking === 'object' ? c.booking : null;
      const bookingId = bookingObj?._id ? String(bookingObj._id) : c.booking ? String(c.booking) : '';
      if (bookingId) handledBookingIds.add(bookingId);

      // Skip already completed, cancelled, terminated, returned contracts or deleted vehicles
      if (['completed', 'cancelled', 'terminated'].includes(c.status)) return;
      if (c.actualReturnDate || c.checkOutTime) return;
      if (bookingObj && ['completed', 'cancelled'].includes(bookingObj.status)) return;
      if (c.vehicle && typeof c.vehicle === 'object' && c.vehicle.isActive === false) return;

      const end = c.endDate ? new Date(c.endDate) : null;

      // Real Debt calculation
      const total = Number(c.totalPayable ?? c.totalRentalFee ?? 0);
      const paid = Number(c.paidAmount ?? 0);
      const deposit = Number(c.depositAmount ?? 0);
      const debt = Number(c.remainingDebt ?? Math.max(0, total - (paid + deposit)));

      // PENDING PICKUP / HANDOVER: pending approval/signature/confirmed or active not yet handed over
      if (
        ['pending_signature', 'pending_approval', 'confirmed', 'draft'].includes(c.status) ||
        (c.status === 'active' && !c.checkInTime)
      ) {
        pickup.push({
          ...c,
          taskType: 'pickup',
          remainingDebt: debt,
        });
      }
      // OVERDUE: Contract is active, handed over, AND end date is in the past
      else if (c.status === 'active' && end && end < now) {
        const diffMs = now.getTime() - end.getTime();
        const diffHours = Math.max(1, Math.round(diffMs / (1000 * 60 * 60)));
        overdue.push({
          ...c,
          taskType: 'overdue',
          overdueHours: diffHours,
          remainingDebt: debt,
        });
      }
      // DUE FOR RETURN: Contract is active AND end date is today or upcoming
      else if (c.status === 'active' && end && end >= now) {
        const isToday = end >= todayStart && end <= todayEnd;
        toReturn.push({
          ...c,
          taskType: 'return',
          isTodayReturn: isToday,
          remainingDebt: debt,
        });
      }
    });

    // 2. Process real bookings without a contract
    bookings.forEach((b) => {
      if (['completed', 'cancelled'].includes(b.status)) return;
      if (b.checkOutTime) return;
      if (b.vehicle && typeof b.vehicle === 'object' && b.vehicle.isActive === false) return;

      const hasContract = handledBookingIds.has(String(b._id)) || contracts.some(
        (c) =>
          (c.booking?._id && String(c.booking._id) === String(b._id)) ||
          (c.booking && String(c.booking) === String(b._id)) ||
          (c.contractCode && b.contractCode && c.contractCode === b.contractCode)
      );
      if (hasContract) return;

      const finalPrice = Number(b.finalPrice ?? b.totalPrice ?? 0);
      const dep = Number(b.deposit ?? 0);
      const debt = Math.max(0, finalPrice - dep);
      const end = b.endDate ? new Date(b.endDate) : null;
      const baseItem = {
        _id: b._id,
        isBookingOnly: true,
        contractCode: b.bookingCode || `BK-${b._id.slice(-5).toUpperCase()}`,
        customerInfo: {
          fullName: b.customer?.fullName || b.customerName || 'Khách đặt xe',
          phone: b.customer?.phone || b.customerPhone || '',
          email: b.customer?.email,
        },
        vehicle: b.vehicle,
        vehicleInfo: {
          name: b.vehicle?.name || 'Phương tiện thuê',
          licensePlate: b.vehicle?.licensePlate || 'Chưa gắn biển',
          brand: b.vehicle?.brand || '',
          model: b.vehicle?.model || '',
        },
        startDate: b.startDate,
        endDate: b.endDate,
        accessories: Array.isArray(b.accessories) ? b.accessories : [],
        totalPayable: finalPrice,
        remainingDebt: debt,
        checkInOdometer: b.checkInOdometer,
        checkInNote: b.checkInNote,
        checkInImages: b.checkInImages,
        checkInCustomerSignature: b.checkInCustomerSignature,
        checkInStaffSignature: b.checkInSignature,
        returnStatus: b.returnStatus || 'not_returned',
        repairSummary: b.repairSummary || null,
        inspectionSummary: b.inspectionSummary || null,
        booking: b,
        status: b.status,
      };

      if (['pending', 'confirmed'].includes(b.status)) {
        pickup.push({ ...baseItem, taskType: 'pickup' });
      } else if (b.status === 'overdue' || (b.status === 'active' && end && end < now)) {
        const diffHours = end ? Math.max(1, Math.round((now.getTime() - end.getTime()) / (1000 * 60 * 60))) : 1;
        overdue.push({ ...baseItem, taskType: 'overdue', overdueHours: diffHours });
      } else if (b.status === 'active' && end && end >= now) {
        const isToday = end >= todayStart && end <= todayEnd;
        toReturn.push({ ...baseItem, taskType: 'return', isTodayReturn: isToday });
      }
    });

    // Sort overdue by most overdue first
    overdue.sort((a, b) => (b.overdueHours || 0) - (a.overdueHours || 0));

    // Sort returns so today's returns are top
    toReturn.sort((a, b) => {
      if (a.isTodayReturn && !b.isTodayReturn) return -1;
      if (!a.isTodayReturn && b.isTodayReturn) return 1;
      return new Date(a.endDate).getTime() - new Date(b.endDate).getTime();
    });

    return { overdueList: overdue, pickupList: pickup, returnList: toReturn };
  }, [contractsData, bookingsData]);

  // Return vehicle mutation (calls real backend API)
  const returnMutation = useMutation({
    mutationFn: async ({
      id,
      isBookingOnly,
      paymentMethod,
      collectedAmount,
      qrSessionId,
      data,
    }: {
      id: string;
      isBookingOnly?: boolean;
      paymentMethod?: 'cash' | 'qr';
      collectedAmount?: number;
      qrSessionId?: string;
      data: any;
    }) => {
      if (isBookingOnly) {
        if ((collectedAmount || 0) > 0) {
          await api.post('/payments', {
            booking: id,
            amount: collectedAmount,
            type: 'rental_fee',
            method: paymentMethod === 'qr' ? 'qr' : 'cash',
            qrSessionId,
            note: 'Thu tiền công nợ khi nhận lại xe',
          });
        }
        const res = await api.put(`/bookings/${id}/status`, { status: 'completed', note: data?.returnNote });
        return res.data;
      }
      const res = await api.put(`/contracts/${id}/return`, data);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Nhận lại xe thành công! Hợp đồng đã hoàn tất.');
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setReturnModalContract(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể xác nhận trả xe');
    },
  });

  // Send vehicle to Technician for 8-point inspection before settling return
  const sendToInspectionMutation = useMutation({
    mutationFn: async (bookingId: string) => {
      const res = await api.put(`/bookings/${bookingId}/customer-return`, {
        note: 'Khách đã mang xe đến trả tại quầy — Lễ tân chuyển sang Kỹ thuật viên kiểm tra tình trạng xe',
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã chuyển xe sang Kỹ thuật viên kiểm tra! Vui lòng chờ KTV nghiệm thu trước khi hoàn tất.');
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setReturnModalContract((prev: any) => {
        if (!prev) return prev;
        const nextBooking =
          prev.booking && typeof prev.booking === 'object'
            ? { ...prev.booking, returnStatus: 'customer_returned' }
            : prev.booking;
        return { ...prev, returnStatus: 'customer_returned', booking: nextBooking, _localReturnStatus: 'customer_returned' };
      });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể chuyển xe sang Kỹ thuật viên kiểm tra.');
    },
  });

  // Handover vehicle mutation (calls real backend API)
  const handoverMutation = useMutation({
    mutationFn: async ({ id, isBookingOnly, data }: { id: string; isBookingOnly?: boolean; data: any }) => {
      if (isBookingOnly) {
        const res = await api.put(`/bookings/${id}/status`, { status: 'active', ...data });
        return res.data;
      }
      const res = await api.put(`/contracts/${id}/handover`, data);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Bàn giao xe thành công! Ảnh xe và chữ ký xác nhận của 2 bên đã được lưu.');
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setHandoverModalContract(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể giao xe');
    },
  });

  const handleCopyPhone = (phone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (phone) {
      navigator.clipboard?.writeText(phone);
      toast.success(`Đã sao chép SĐT: ${phone}`);
    }
  };

  const currentDisplayList =
    activeTab === 'overdue' ? overdueList : activeTab === 'pickup' ? pickupList : returnList;

  const currentSectionTitle =
    activeTab === 'overdue'
      ? `Quá hạn chưa trả xe (${overdueList.length})`
      : activeTab === 'pickup'
      ? `Cần giao xe (${pickupList.length})`
      : `Cần nhận xe (${returnList.length})`;

  return (
    <div
      style={{
        padding: standalone ? '28px 36px' : '0',
        background: standalone ? '#f8fafc' : 'transparent',
        minHeight: standalone ? '100vh' : 'auto',
        color: '#0f172a',
        fontFamily: 'inherit',
      }}
    >
      {/* 1. Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <h1
            style={{
              fontSize: '22px',
              fontWeight: 800,
              color: '#0f172a',
              margin: 0,
              letterSpacing: '-0.3px',
            }}
          >
            Việc hôm nay
          </h1>
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              background: '#e0f2fe',
              color: '#0369a1',
              padding: '3px 10px',
              borderRadius: '9999px',
            }}
          >
            Dữ liệu thời gian thực
          </span>
        </div>

        <button
          onClick={() => {
            refetchContracts();
            refetchBookings();
            toast.success('Đã làm mới dữ liệu từ hệ thống');
          }}
          disabled={contractsLoading || bookingsLoading}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            padding: '7px 14px',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 600,
            color: '#475569',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <RefreshCw
            style={{
              width: '14px',
              height: '14px',
              animation: contractsLoading || bookingsLoading ? 'spin 1s linear infinite' : 'none',
            }}
          />
          Làm mới
        </button>
      </div>

      {/* 2. Top Summary Metric Cards (3 Cards) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Card 1: Cần giao xe */}
        <div
          onClick={() => setActiveTab('pickup')}
          style={{
            background: '#ffffff',
            borderRadius: '8px',
            borderTop: activeTab === 'pickup' ? '2px solid #2563eb' : '1px solid #e2e8f0',
            borderRight: activeTab === 'pickup' ? '2px solid #2563eb' : '1px solid #e2e8f0',
            borderBottom: activeTab === 'pickup' ? '2px solid #2563eb' : '1px solid #e2e8f0',
            borderLeft: '4px solid #1d4ed8',
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            cursor: 'pointer',
            boxShadow:
              activeTab === 'pickup'
                ? '0 4px 12px rgba(37, 99, 235, 0.12)'
                : '0 1px 3px rgba(0,0,0,0.02)',
            transition: 'all 0.15s ease',
          }}
        >
          <div
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: '#475569',
              letterSpacing: '0.3px',
              textTransform: 'uppercase',
            }}
          >
            CẦN GIAO XE
          </div>
          <div
            style={{
              fontSize: '28px',
              fontWeight: 800,
              color: '#0f172a',
              margin: '8px 0 4px 0',
              lineHeight: 1.1,
            }}
          >
            {pickupList.length}
          </div>
          <div style={{ fontSize: '12px', color: '#64748b' }}>Hôm nay</div>
        </div>

        {/* Card 2: Cần nhận xe */}
        <div
          onClick={() => setActiveTab('return')}
          style={{
            background: '#ffffff',
            borderRadius: '8px',
            borderTop: activeTab === 'return' ? '2px solid #2563eb' : '1px solid #e2e8f0',
            borderRight: activeTab === 'return' ? '2px solid #2563eb' : '1px solid #e2e8f0',
            borderBottom: activeTab === 'return' ? '2px solid #2563eb' : '1px solid #e2e8f0',
            borderLeft: '4px solid #1d4ed8',
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            cursor: 'pointer',
            boxShadow:
              activeTab === 'return'
                ? '0 4px 12px rgba(37, 99, 235, 0.12)'
                : '0 1px 3px rgba(0,0,0,0.02)',
            transition: 'all 0.15s ease',
          }}
        >
          <div
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: '#475569',
              letterSpacing: '0.3px',
              textTransform: 'uppercase',
            }}
          >
            CẦN NHẬN XE
          </div>
          <div
            style={{
              fontSize: '28px',
              fontWeight: 800,
              color: '#0f172a',
              margin: '8px 0 4px 0',
              lineHeight: 1.1,
            }}
          >
            {returnList.length}
          </div>
          <div style={{ fontSize: '12px', color: '#64748b' }}>Đến hạn trả</div>
        </div>

        {/* Card 3: Quá hạn */}
        <div
          onClick={() => setActiveTab('overdue')}
          style={{
            background: '#ffffff',
            borderRadius: '8px',
            borderTop: activeTab === 'overdue' ? '2px solid #ef4444' : '1px solid #e2e8f0',
            borderRight: activeTab === 'overdue' ? '2px solid #ef4444' : '1px solid #e2e8f0',
            borderBottom: activeTab === 'overdue' ? '2px solid #ef4444' : '1px solid #e2e8f0',
            borderLeft: '4px solid #1d4ed8',
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            cursor: 'pointer',
            boxShadow:
              activeTab === 'overdue'
                ? '0 4px 12px rgba(239, 68, 68, 0.12)'
                : '0 1px 3px rgba(0,0,0,0.02)',
            transition: 'all 0.15s ease',
          }}
        >
          <div
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: '#475569',
              letterSpacing: '0.3px',
              textTransform: 'uppercase',
            }}
          >
            QUÁ HẠN
          </div>
          <div
            style={{
              fontSize: '28px',
              fontWeight: 800,
              color: overdueList.length > 0 ? '#dc2626' : '#0f172a',
              margin: '8px 0 4px 0',
              lineHeight: 1.1,
            }}
          >
            {overdueList.length}
          </div>
          <div style={{ fontSize: '12px', color: '#64748b' }}>Chưa trả xe</div>
        </div>
      </div>

      {/* 3. Section Title */}
      <div style={{ marginBottom: '16px' }}>
        <h2
          style={{
            fontSize: '15px',
            fontWeight: 700,
            color: '#0f172a',
            margin: 0,
          }}
        >
          {currentSectionTitle}
        </h2>
      </div>

      {/* 4. List of REAL Task Cards */}
      {currentDisplayList.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '8px',
            border: '1px solid #e2e8f0',
            padding: '48px 20px',
            textAlign: 'center',
            color: '#64748b',
          }}
        >
          <CheckCircle style={{ width: '40px', height: '40px', color: '#10b981', margin: '0 auto 10px' }} />
          <div style={{ fontSize: '15px', fontWeight: 600, color: '#0f172a' }}>
            Không có xe nào trong danh mục này
          </div>
          <p style={{ fontSize: '13px', margin: '4px 0 0 0' }}>
            Toàn bộ dữ liệu phương tiện và hợp đồng trong mục này đã được xử lý xong.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {currentDisplayList.map((item: any, idx: number) => {
            const isOverdue = item.taskType === 'overdue';
            const isPickup = item.taskType === 'pickup';
            const isReturn = item.taskType === 'return';

            // Real data extraction
            const licensePlate =
              item.vehicleInfo?.licensePlate ||
              item.vehicle?.licensePlate ||
              'Chưa gắn biển';
            const vehicleName =
              item.vehicleInfo?.name ||
              item.vehicle?.name ||
              `${item.vehicleInfo?.brand || ''} ${item.vehicleInfo?.model || ''}`.trim() ||
              'Xe máy';
            const contractCode = item.contractCode || `HĐ-${String(idx + 1).padStart(4, '0')}`;
            const customerName =
              item.customerInfo?.fullName ||
              item.customer?.fullName ||
              'Khách hàng';
            const customerPhone =
              item.customerInfo?.phone || item.customer?.phone || '';
            const debt = Number(item.remainingDebt || 0);

            // Left stripe color
            const borderLeftColor = isOverdue ? '#ef4444' : isPickup ? '#2563eb' : '#10b981';

            // Overdue display text
            const overdueBadgeText =
              (item.overdueHours || 0) >= 48
                ? `Trễ ${Math.floor(item.overdueHours / 24)} ngày`
                : `Trễ ${item.overdueHours || 1} giờ`;

            return (
              <div
                key={item._id || idx}
                style={{
                  background: '#ffffff',
                  borderRadius: '8px',
                  borderTop: '1px solid #e2e8f0',
                  borderRight: '1px solid #e2e8f0',
                  borderBottom: '1px solid #e2e8f0',
                  borderLeft: `4px solid ${borderLeftColor}`,
                  padding: '20px 24px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  transition: 'box-shadow 0.15s ease',
                }}
              >
                {/* Row 1: License Plate, Model, Badge */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: '12px',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: '17px',
                        fontWeight: 800,
                        color: '#0f172a',
                        letterSpacing: '-0.2px',
                        lineHeight: 1.2,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <span style={{ fontSize: '12px', fontWeight: 800, background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '6px' }}>
                        STT #{idx + 1}
                      </span>
                      <span>{licensePlate}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '13px',
                        color: '#64748b',
                        marginTop: '3px',
                      }}
                    >
                      {vehicleName} • {contractCode}
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div>
                    {isOverdue && (
                      <span
                        style={{
                          background: '#fef2f2',
                          color: '#dc2626',
                          border: '1px solid #fee2e2',
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                      >
                        {overdueBadgeText}
                      </span>
                    )}
                    {isPickup && (
                      <span
                        style={{
                          background: '#eff6ff',
                          color: '#1d4ed8',
                          border: '1px solid #dbeafe',
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                      >
                        {item.isBookingOnly ? 'Đơn đặt mới' : 'Chờ giao xe'}
                      </span>
                    )}
                    {isReturn && (
                      <span
                        style={{
                          background: '#ecfdf5',
                          color: '#047857',
                          border: '1px solid #d1fae5',
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                      >
                        {item.isTodayReturn ? 'Đến hạn trả hôm nay' : `Hạn trả: ${formatDate(item.endDate)}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 2: Customer Name, Phone */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '10px',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '14.5px',
                      fontWeight: 600,
                      color: '#0f172a',
                    }}
                  >
                    {customerName}
                  </div>

                  {customerPhone ? (
                    <a
                      href={`tel:${customerPhone}`}
                      onClick={(e) => handleCopyPhone(customerPhone, e)}
                      title="Bấm để gọi hoặc sao chép SĐT"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        padding: '4px 12px',
                        borderRadius: '9999px',
                        fontSize: '13px',
                        fontWeight: 700,
                        color: '#0f172a',
                        textDecoration: 'none',
                        cursor: 'pointer',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <Phone style={{ width: '13px', height: '13px', color: '#be185d' }} />
                      <span>{customerPhone}</span>
                    </a>
                  ) : (
                    <span style={{ fontSize: '12px', color: '#94a3b8' }}>Chưa có SĐT</span>
                  )}
                </div>

                {/* Row 3: Real Debt Info */}
                <div style={{ marginBottom: '18px' }}>
                  {debt > 0 ? (
                    <span
                      style={{
                        fontSize: '13.5px',
                        fontWeight: 700,
                        color: '#dc2626',
                      }}
                    >
                      Khách còn nợ {formatMoney(debt)}
                    </span>
                  ) : (
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: 600,
                        color: '#059669',
                      }}
                    >
                      Đã thanh toán đủ
                    </span>
                  )}
                </div>

                {/* Row 4: Action Buttons (3 Buttons) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '12px',
                  }}
                >
                  {/* Button 1: Nhận lại xe OR Giao xe */}
                  {isPickup ? (
                    <button
                      onClick={() => {
                        setHandoverModalContract(item);
                      }}
                      style={{
                        background: '#2563eb',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '10px 14px',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textAlign: 'center',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      Giao xe
                    </button>
                  ) : (() => {
                    const rStatus =
                      item.returnStatus ||
                      (typeof item.booking === 'object' ? item.booking?.returnStatus : undefined) ||
                      'not_returned';
                    const rep = item.repairSummary;
                    const isWaitingTech = rStatus === 'customer_returned' || rStatus === 'tech_accepted';
                    const isWaitingCustApprove = rStatus === 'inspected' && rep && ['waiting_quote', 'waiting_approval'].includes(rep.status);
                    const isReadyToSettle = rStatus === 'inspected' && !isWaitingCustApprove;
                    const isRepairApproved = rep && ['customer_approved', 'in_progress', 'waiting_acceptance', 'completed'].includes(rep.status);
                    const approvedRepairFee = isRepairApproved ? Number(rep.actualCost ?? rep.totalEstimatedCost ?? 0) : 0;

                    return (
                      <button
                        onClick={() => {
                          setReturnDate(new Date().toISOString().slice(0, 16));
                          setReturnOdometer(
                            item.inspectionSummary?.returnOdometer ||
                              (item.checkInOdometer || 15000) + 120
                          );
                          setReturnExtraFee((item.remainingDebt || 0) + approvedRepairFee);
                          setReturnPaymentMethod('cash');
                          setReturnDebtSettled(false);
                          setReturnQrPaidSession(null);
                          setReturnNote('');
                          setReturnModalContract(item);
                        }}
                        style={{
                          background: isWaitingTech
                            ? '#d97706'
                            : isWaitingCustApprove
                            ? '#ea580c'
                            : isReadyToSettle
                            ? '#059669'
                            : '#2563eb',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '10px 14px',
                          fontSize: '13.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          textAlign: 'center',
                          transition: 'background 0.15s ease',
                        }}
                      >
                        {isWaitingTech
                          ? 'Chờ KTV kiểm tra'
                          : isWaitingCustApprove
                          ? 'Chờ khách duyệt thay thế'
                          : isReadyToSettle
                          ? 'Quyết toán & Nhận xe'
                          : 'Nhận lại xe'}
                      </button>
                    );
                  })()}

                  {/* Button 2: Chi tiết */}
                  <button
                    onClick={() => setDetailModalContract(item)}
                    style={{
                      background: '#ffffff',
                      color: '#0f172a',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '10px 14px',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    Chi tiết
                  </button>

                  {/* Button 3: Ảnh xe */}
                  <button
                    onClick={() => setImagesModalContract(item)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      background: '#ffffff',
                      color: '#0f172a',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '10px 14px',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    <Camera style={{ width: '15px', height: '15px', color: '#475569' }} />
                    Ảnh xe
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================
          MODAL 1: NHẬN LẠI XE (TRẢ XE & HOÀN TẤT)
          ======================================================== */}
      {returnModalContract && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setReturnModalContract(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '520px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#0f172a' }}>
                Nhận lại xe: {returnModalContract.vehicleInfo?.licensePlate || 'Xe thuê'}
              </h3>
              <button
                onClick={() => setReturnModalContract(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}
              >
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <div
              style={{
                background: '#f8fafc',
                padding: '12px 16px',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                marginBottom: '16px',
                fontSize: '13px',
              }}
            >
              <div style={{ marginBottom: '4px' }}>
                Hợp đồng: <strong>{returnModalContract.contractCode}</strong> • Khách:{' '}
                <strong>{returnModalContract.customerInfo?.fullName}</strong>
              </div>
              <div style={{ color: '#dc2626', fontWeight: 700 }}>
                Số tiền khách còn nợ:{' '}
                {formatMoney(returnModalContract.remainingDebt || 0)}
              </div>
            </div>

            {(() => {
              const linkedBookingId = returnModalContract.isBookingOnly
                ? returnModalContract._id
                : (typeof returnModalContract.booking === 'object' ? returnModalContract.booking?._id : returnModalContract.booking);
              const rStatus =
                returnModalContract._localReturnStatus ||
                returnModalContract.returnStatus ||
                (typeof returnModalContract.booking === 'object' ? returnModalContract.booking?.returnStatus : undefined) ||
                'not_returned';
              const rep = returnModalContract.repairSummary;
              const isWaitingTech = rStatus === 'customer_returned' || rStatus === 'tech_accepted';
              const isWaitingCustApprove = rStatus === 'inspected' && rep && ['waiting_quote', 'waiting_approval'].includes(rep.status);
              const isRepairApproved = rep && ['customer_approved', 'in_progress', 'waiting_acceptance', 'completed'].includes(rep.status);
              const approvedRepairFee = isRepairApproved ? Number(rep.actualCost ?? rep.totalEstimatedCost ?? 0) : 0;

              const needKtvFirst = Boolean(linkedBookingId && rStatus !== 'inspected');
              const waitingCustRepair = Boolean(isWaitingCustApprove);

              const debtAmount = Math.max(0, Number(returnModalContract.remainingDebt || 0)) + approvedRepairFee;
              const collectedAmount = Number(returnExtraFee) || 0;
              const stillOwes = Math.max(0, debtAmount - collectedAmount);
              const needsDebtSettlement = debtAmount > 0;
              const canCompleteReturn =
                !needKtvFirst &&
                !waitingCustRepair &&
                (!needsDebtSettlement || (collectedAmount >= debtAmount && returnDebtSettled));

              return (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (needKtvFirst) {
                      toast.error('Vui lòng chuyển xe sang Kỹ thuật viên kiểm tra xong trước khi hoàn tất nhận xe!');
                      return;
                    }
                    if (waitingCustRepair) {
                      toast.error('Đang chờ khách hàng xác nhận báo giá thay thế phụ tùng trên Portal!');
                      return;
                    }
                    if (needsDebtSettlement && collectedAmount < debtAmount) {
                      toast.error(`Khách còn thiếu ${formatMoney(stillOwes)}. Vui lòng thu đủ công nợ trước khi nhận lại xe!`);
                      return;
                    }
                    if (needsDebtSettlement && !returnDebtSettled) {
                      toast.error('Vui lòng xác nhận đã thu đủ tiền nợ (Tiền mặt hoặc VietQR) trước khi hoàn tất trả xe!');
                      return;
                    }
                    returnMutation.mutate({
                      id: returnModalContract._id,
                      isBookingOnly: Boolean(returnModalContract.isBookingOnly),
                      paymentMethod: returnPaymentMethod,
                      collectedAmount,
                      qrSessionId: returnQrPaidSession?._id,
                      data: {
                        actualReturnDate: returnDate,
                        checkOutOdometer: returnOdometer ? Number(returnOdometer) : undefined,
                        returnNote: returnNote,
                        damageFee: approvedRepairFee,
                        finalPaymentAmount: collectedAmount,
                      },
                    });
                  }}
                >
                  {/* KIỂM TRA KỸ THUẬT & BÁO GIÁ THAY THẾ PHỤ TÙNG */}
                  {linkedBookingId && (
                    rStatus === 'not_returned' ? (
                      <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#92400e', marginBottom: '4px' }}>
                          Bước 1: Chuyển xe sang Kỹ thuật viên kiểm tra trước khi hoàn tất
                        </div>
                        <div style={{ fontSize: '12px', color: '#78350f', marginBottom: '10px', lineHeight: 1.5 }}>
                          Xe chưa được KTV kiểm tra 8 hạng mục. Vui lòng chuyển sang KTV kiểm định trước — nếu có hư hỏng cần thay thế phụ tùng, khách sẽ xác nhận trên Portal và hệ thống tự cộng tiền vào đây.
                        </div>
                        <button
                          type="button"
                          disabled={sendToInspectionMutation.isPending}
                          onClick={() => sendToInspectionMutation.mutate(linkedBookingId)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: '6px',
                            border: 'none',
                            background: '#d97706',
                            color: '#ffffff',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {sendToInspectionMutation.isPending ? 'Đang chuyển KTV...' : '🔧 Chuyển sang Kỹ thuật viên kiểm tra ngay'}
                        </button>
                      </div>
                    ) : isWaitingTech ? (
                      <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#b45309', marginBottom: '4px' }}>
                          ⏳ Đang chờ Kỹ thuật viên kiểm tra xe...
                        </div>
                        <div style={{ fontSize: '12px', color: '#78350f', lineHeight: 1.5 }}>
                          {rStatus === 'tech_accepted'
                            ? 'KTV đã tiếp nhận xe và đang kiểm tra 8 hạng mục. Vui lòng đợi KTV hoàn tất mới bấm Hoàn tất nhận xe.'
                            : 'Đã gửi sang màn hình Kỹ thuật viên (/technician). Vui lòng đợi KTV tiếp nhận và kiểm tra xong.'}
                        </div>
                      </div>
                    ) : waitingCustRepair ? (
                      <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#9a3412', marginBottom: '4px' }}>
                          ⚠️ Phát hiện hư hỏng — Đang chờ khách xác nhận thay thế phụ tùng
                        </div>
                        <div style={{ fontSize: '12px', color: '#7c2d12', lineHeight: 1.5 }}>
                          Phiếu <strong>{rep.code}</strong> ({rep.proposedSolution}) • Dự kiến:{' '}
                          <strong>{formatMoney(rep.totalEstimatedCost)}</strong>. Đang chờ khách bấm <strong>Đồng ý sửa chữa</strong> trên Portal.
                        </div>
                      </div>
                    ) : isRepairApproved ? (
                      <div style={{ background: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: '#1d4ed8', marginBottom: '6px' }}>
                          ✅ Khách đã xác nhận thay thế phụ tùng ({rep.code}) — Đã cộng +{formatMoney(approvedRepairFee)}
                        </div>
                        {Array.isArray(rep.parts) && rep.parts.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {rep.parts.map((p: any, idx: number) => (
                              <span
                                key={idx}
                                style={{
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  background: '#ffffff',
                                  border: '1px solid #bfdbfe',
                                  color: '#1e3a8a',
                                  padding: '3px 8px',
                                  borderRadius: '999px',
                                }}
                              >
                                {p.partName || p.name} ×{p.quantity || 1} ({formatMoney(p.totalPrice || p.unitPrice)})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 14px', marginBottom: '14px', fontSize: '12.5px', color: '#065f46', fontWeight: 700 }}>
                        ✅ Kỹ thuật viên đã kiểm tra xe đạt yêu cầu. Lễ tân có thể thu tiền và hoàn tất nhận xe.
                      </div>
                    )
                  )}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                      Thời gian nhận xe thực tế *
                    </label>
                    <input
                      type="datetime-local"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      required
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '13px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                        Số km lúc nhận lại (km)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="VD: 15450"
                        value={displayCleanInt(returnOdometer)}
                        onChange={(e) => setReturnOdometer(sanitizeIntegerInput(e.target.value, 7))}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          fontSize: '13px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                        Thu tiền nợ &amp; phụ phí (đ) {needsDebtSettlement ? '*' : ''}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={displayCleanInt(returnExtraFee)}
                        onChange={(e) => {
                          setReturnExtraFee(parseCleanInt(e.target.value, 9));
                          setReturnDebtSettled(false);
                          setReturnQrPaidSession(null);
                        }}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '6px',
                          border: needsDebtSettlement && stillOwes > 0 ? '1.5px solid #dc2626' : '1px solid #cbd5e1',
                          fontSize: '13px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>

                  {/* MANDATORY DEBT SETTLEMENT PANEL WHEN CUSTOMER OWES MONEY */}
                  {needsDebtSettlement && (
                    <div
                      style={{
                        marginBottom: '16px',
                        padding: '14px',
                        borderRadius: '10px',
                        border: returnDebtSettled && stillOwes === 0 ? '1.5px solid #10b981' : '1.5px solid #fca5a5',
                        background: returnDebtSettled && stillOwes === 0 ? '#ecfdf5' : '#fef2f2',
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 800, color: returnDebtSettled && stillOwes === 0 ? '#065f46' : '#b91c1c', marginBottom: '8px' }}>
                        {returnDebtSettled && stillOwes === 0
                          ? `✓ Đã xác nhận thu đủ ${formatMoney(collectedAmount)} công nợ`
                          : `🔒 Bắt buộc thanh toán đủ công nợ (${formatMoney(debtAmount)}) trước khi nhận xe`}
                      </div>

                      {stillOwes > 0 ? (
                        <div style={{ fontSize: '12.5px', color: '#dc2626', fontWeight: 600 }}>
                          Số tiền nhập thu hiện tại còn thiếu <strong>{formatMoney(stillOwes)}</strong>. Vui lòng nhập tối thiểu{' '}
                          <button
                            type="button"
                            onClick={() => setReturnExtraFee(debtAmount)}
                            style={{ border: 'none', background: '#fee2e2', color: '#b91c1c', fontWeight: 800, padding: '2px 7px', borderRadius: '5px', cursor: 'pointer' }}
                          >
                            {formatMoney(debtAmount)}
                          </button>
                          .
                        </div>
                      ) : (
                        <>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setReturnPaymentMethod('cash');
                                setReturnDebtSettled(false);
                                setReturnQrPaidSession(null);
                              }}
                              style={{
                                padding: '8px 10px',
                                borderRadius: '8px',
                                border: returnPaymentMethod === 'cash' ? '2px solid #059669' : '1px solid #cbd5e1',
                                background: returnPaymentMethod === 'cash' ? '#ffffff' : '#f8fafc',
                                color: returnPaymentMethod === 'cash' ? '#047857' : '#475569',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              💵 Thu tiền mặt tại quầy
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReturnPaymentMethod('qr');
                                setReturnDebtSettled(false);
                                setReturnQrPaidSession(null);
                              }}
                              style={{
                                padding: '8px 10px',
                                borderRadius: '8px',
                                border: returnPaymentMethod === 'qr' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                                background: returnPaymentMethod === 'qr' ? '#ffffff' : '#f8fafc',
                                color: returnPaymentMethod === 'qr' ? '#1d4ed8' : '#475569',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              📱 Quét mã VietQR
                            </button>
                          </div>

                          {returnPaymentMethod === 'cash' ? (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={returnDebtSettled}
                                onChange={(e) => setReturnDebtSettled(e.target.checked)}
                                style={{ width: '16px', height: '16px', accentColor: '#059669' }}
                              />
                              <span>Tôi xác nhận đã nhận đủ {formatMoney(collectedAmount)} tiền mặt từ khách hàng</span>
                            </label>
                          ) : returnDebtSettled ? (
                            <div style={{ fontSize: '12.5px', color: '#047857', fontWeight: 700 }}>
                              ✓ Khách đã quét mã VietQR thanh toán {formatMoney(collectedAmount)} thành công.
                            </div>
                          ) : (
                            <div style={{ marginTop: '8px', background: '#ffffff', borderRadius: '10px', padding: '10px', border: '1px solid #bfdbfe' }}>
                              <VietQrPaymentBox
                                bookingId={returnModalContract.booking?._id || returnModalContract.booking || returnModalContract._id}
                                bookingCode={returnModalContract.contractCode}
                                amount={collectedAmount}
                                type="rental_fee"
                                accentColor="#2563eb"
                                qrSize={180}
                                confirmLabel={`Xác nhận đã nhận ${formatMoney(collectedAmount)} qua QR`}
                                onConfirmPayment={async (qrSession) => {
                                  setReturnQrPaidSession(qrSession);
                                  setReturnDebtSettled(true);
                                  toast.success(`Đã xác nhận thu đủ ${formatMoney(collectedAmount)} qua VietQR!`);
                                }}
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  <div style={{ marginBottom: '18px' }}>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                      Ghi chú kiểm tra xe lúc nhận lại
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Xe sạch sẽ, phanh tốt, đã thanh toán đủ nợ..."
                      value={returnNote}
                      onChange={(e) => setReturnNote(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '13px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setReturnModalContract(null)}
                      style={{
                        padding: '9px 16px',
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={returnMutation.isPending || !canCompleteReturn}
                      style={{
                        padding: '9px 20px',
                        background: canCompleteReturn ? '#059669' : '#94a3b8',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '6px',
                        fontSize: '13px',
                        fontWeight: 700,
                        cursor: canCompleteReturn ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {returnMutation.isPending
                        ? 'Đang lưu...'
                        : needKtvFirst
                        ? 'Chờ KTV kiểm tra xe xong...'
                        : waitingCustRepair
                        ? 'Chờ khách xác nhận thay thế...'
                        : needsDebtSettlement && !canCompleteReturn
                        ? 'Cần thu đủ nợ trước khi trả xe'
                        : 'Xác nhận nhận lại xe'}
                    </button>
                  </div>
                </form>
              );
            })()}
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 2: BIÊN BẢN BÀN GIAO XE (GIAO XE CHO KHÁCH)
          ======================================================== */}
      <HandoverProtocolModal
        isOpen={Boolean(handoverModalContract)}
        vehiclePlate={handoverModalContract?.vehicleInfo?.licensePlate || handoverModalContract?.vehicle?.licensePlate || 'Xe bàn giao'}
        vehicleName={handoverModalContract?.vehicleInfo?.name || handoverModalContract?.vehicle?.name || ''}
        customerName={handoverModalContract?.customerInfo?.fullName || 'Khách hàng'}
        customerPhone={handoverModalContract?.customerInfo?.phone || ''}
        initialOdometer={Number(handoverModalContract?.vehicle?.odometer || handoverModalContract?.checkInOdometer || 0)}
        initialImages={
          handoverModalContract?.vehicle?.mainImage || handoverModalContract?.vehicle?.images?.[0]
            ? [resolveVehicleImage(handoverModalContract.vehicle)]
            : []
        }
        accessories={
          Array.isArray(handoverModalContract?.accessories) && handoverModalContract.accessories.length > 0
            ? handoverModalContract.accessories
            : (handoverModalContract?.booking?.accessories || [])
        }
        isSubmitting={handoverMutation.isPending}
        onClose={() => setHandoverModalContract(null)}
        onConfirm={(data) => {
          if (!handoverModalContract) return;
          handoverMutation.mutate({
            id: handoverModalContract._id,
            isBookingOnly: Boolean(handoverModalContract.isBookingOnly),
            data,
          });
        }}
      />

      {/* ========================================================
          MODAL 3: XEM CHI TIẾT
          ======================================================== */}
      {detailModalContract && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setDetailModalContract(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '820px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                borderBottom: '1px solid #e2e8f0',
                paddingBottom: '12px',
              }}
            >
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#0f172a' }}>
                  Hợp đồng: {detailModalContract.contractCode}
                </h3>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  Biển số xe: {detailModalContract.vehicleInfo?.licensePlate || detailModalContract.vehicle?.licensePlate || '---'}
                </span>
              </div>
              <button
                onClick={() => setDetailModalContract(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}
              >
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <StandardRentalContractDocument
              mode="populated"
              data={mapContractToStandardData(detailModalContract)}
              compact
            />

            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button
                onClick={() => setDetailModalContract(null)}
                style={{
                  padding: '9px 20px',
                  background: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 4: ẢNH XE & BIÊN BẢN BÀN GIAO THỰC TẾ
          ======================================================== */}
      {imagesModalContract && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.7)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setImagesModalContract(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '620px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>
                Ảnh bàn giao xe: {imagesModalContract.vehicleInfo?.licensePlate || imagesModalContract.contractCode}
              </h3>
              <button
                onClick={() => setImagesModalContract(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}
              >
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Check-in images */}
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                  1. Ảnh xe lúc bàn giao (Giao xe)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                  {imagesModalContract.checkInImages?.length > 0 ? (
                    imagesModalContract.checkInImages.map((img: any, i: number) => (
                      <div
                        key={i}
                        style={{
                          height: '110px',
                          borderRadius: '6px',
                          background: '#f1f5f9',
                          overflow: 'hidden',
                          border: '1px solid #cbd5e1',
                        }}
                      >
                        <img
                          src={resolveMediaUrl(img, PHOTO_IMAGE_FALLBACK)}
                          alt={`Ảnh bàn giao ${i + 1}`}
                          onError={handleImageError(PHOTO_IMAGE_FALLBACK)}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                    ))
                  ) : imagesModalContract.vehicle?.mainImage || imagesModalContract.vehicle?.images?.[0] ? (
                    <div
                      style={{
                        height: '110px',
                        borderRadius: '6px',
                        background: '#f1f5f9',
                        overflow: 'hidden',
                        border: '1px solid #cbd5e1',
                      }}
                    >
                      <img
                        src={resolveVehicleImage(imagesModalContract.vehicle)}
                        alt="Xe thực tế"
                        onError={handleImageError()}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '24px',
                        textAlign: 'center',
                        color: '#94a3b8',
                        background: '#f8fafc',
                        borderRadius: '6px',
                        border: '1px dashed #cbd5e1',
                        gridColumn: '1 / -1',
                        fontSize: '12.5px',
                      }}
                    >
                      Chưa có hình ảnh bàn giao lúc nhận xe
                    </div>
                  )}
                </div>
              </div>

              {/* Check-out images if any */}
              {imagesModalContract.checkOutImages?.length > 0 && (
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                    2. Ảnh xe lúc nhận lại (Trả xe)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                    {imagesModalContract.checkOutImages.map((img: any, i: number) => (
                      <div
                        key={i}
                        style={{
                          height: '110px',
                          borderRadius: '6px',
                          background: '#f1f5f9',
                          overflow: 'hidden',
                          border: '1px solid #cbd5e1',
                        }}
                      >
                        <img
                          src={resolveMediaUrl(img, PHOTO_IMAGE_FALLBACK)}
                          alt={`Ảnh nhận lại ${i + 1}`}
                          onError={handleImageError(PHOTO_IMAGE_FALLBACK)}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Real Odometer & Condition notes */}
              <div
                style={{
                  background: '#f8fafc',
                  padding: '12px 14px',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12.5px',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    Số km bàn giao:{' '}
                    <strong>{imagesModalContract.checkInOdometer || 'Chưa ghi nhận'} {imagesModalContract.checkInOdometer ? 'km' : ''}</strong>
                  </div>
                  <div>
                    Số km lúc trả:{' '}
                    <strong>
                      {imagesModalContract.checkOutOdometer || 'Chưa trả xe'}{' '}
                      {imagesModalContract.checkOutOdometer ? 'km' : ''}
                    </strong>
                  </div>
                  <div>
                    Ghi chú giao:{' '}
                    <strong>{imagesModalContract.checkInNote || 'Không có ghi chú'}</strong>
                  </div>
                  <div>
                    Ghi chú trả: <strong>{imagesModalContract.checkOutNote || '---'}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setImagesModalContract(null)}
                style={{
                  padding: '8px 18px',
                  background: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
