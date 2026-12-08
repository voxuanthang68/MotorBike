'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { PHONE_MAX_LENGTH, CCCD_LENGTH, GPLX_LENGTH, sanitizePhoneInput, sanitizeCccdInput, sanitizeGplxInput } from '@/lib/phone';
import { handleImageError, PHOTO_IMAGE_FALLBACK, resolveMediaUrl, resolveVehicleImage } from '@/lib/media';
import StandardRentalContractDocument, {
  buildStandardContractTerms,
  mapContractToStandardData,
} from '@/components/contract/StandardRentalContractDocument';
import HandoverProtocolModal from '@/components/booking/HandoverProtocolModal';
import VietQrPaymentBox from '@/components/payment/VietQrPaymentBox';
import {
  Search,
  Plus,
  RotateCcw,
  Filter,
  Eye,
  FileText,
  Printer,
  Calendar,
  X,
  Camera,
  CheckCircle,
  AlertTriangle,
  Clock,
  Car,
  User,
  Phone,
  DollarSign,
  PenTool,
  Check,
  Copy,
  Trash2
} from 'lucide-react';

export default function ContractsDashboardPage() {
  const queryClient = useQueryClient();

  // Search & Filter state
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [driverFilter, setDriverFilter] = useState('all');
  const [minPriceFilter, setMinPriceFilter] = useState('0');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [hasDebtFilter, setHasDebtFilter] = useState(false);
  const [isOverdueFilter, setIsOverdueFilter] = useState(false);

  // Active filters applied to query
  const [appliedFilters, setAppliedFilters] = useState<any>({});

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState<any | null>(null);
  const [showReturnModal, setShowReturnModal] = useState<any | null>(null);
  const [returnPayMethod, setReturnPayMethod] = useState<'cash' | 'qr'>('cash');
  const [returnCashConfirmed, setReturnCashConfirmed] = useState(false);
  const [returnQrPaidSession, setReturnQrPaidSession] = useState<any | null>(null);
  const [showEditModal, setShowEditModal] = useState<any | null>(null);
  const [showImagesModal, setShowImagesModal] = useState<any | null>(null);
  const [showSignModal, setShowSignModal] = useState<any | null>(null);
  const [handoverContract, setHandoverContract] = useState<any | null>(null);
  const [extendContract, setExtendContract] = useState<any | null>(null);
  const [extendDays, setExtendDays] = useState<string>('1');
  const [extendCustomFee, setExtendCustomFee] = useState<string>('');
  const [extendNote, setExtendNote] = useState<string>('');
  const [deleteTargetContract, setDeleteTargetContract] = useState<any | null>(null);

  // Fetch live permissions from Role Permission Matrix
  const { data: myPermissionsData } = useQuery({
    queryKey: ['my-permissions'],
    queryFn: async () => {
      try {
        const res = await api.get('/permissions/me');
        return res.data?.permissions || {};
      } catch {
        return {};
      }
    },
    staleTime: 10000,
  });
  const canDeleteContract = Boolean(myPermissionsData?.contracts?.delete);

  // E-sign state
  const contractCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawingContract, setIsDrawingContract] = useState(false);
  const [hasDrawnContract, setHasDrawnContract] = useState(false);
  const [contractSignRole, setContractSignRole] = useState<'customer' | 'staff'>('staff');

  // Form states for creating a new contract
  const toLocalDateTimeInput = (date: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  const [createCustomerMode, setCreateCustomerMode] = useState<'existing' | 'walkin'>('existing');
  const [createCustomerId, setCreateCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInCccd, setWalkInCccd] = useState('');
  const [walkInLicense, setWalkInLicense] = useState('');
  const [walkInAddress, setWalkInAddress] = useState('');
  const [createVehicleId, setCreateVehicleId] = useState('');
  const [createDriverId, setCreateDriverId] = useState('');
  const [createStartDate, setCreateStartDate] = useState(() => toLocalDateTimeInput(new Date()));
  const [createEndDate, setCreateEndDate] = useState(() => toLocalDateTimeInput(new Date(Date.now() + 86400000)));
  const [createPricePerDay, setCreatePricePerDay] = useState(130000);
  const [createDeposit, setCreateDeposit] = useState(500000);
  const [createPaidAmount, setCreatePaidAmount] = useState(0);
  const [createNotes, setCreateNotes] = useState('');

  // Return vehicle form state
  const [returnActualDate, setReturnActualDate] = useState(new Date().toISOString().slice(0, 16));
  const [returnFinalPayment, setReturnFinalPayment] = useState(0);
  const [returnNote, setReturnNote] = useState('');

  // Fetch contracts with filters
  const { data: contractsData, isLoading } = useQuery({
    queryKey: ['contracts', appliedFilters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (appliedFilters.search) params.append('search', appliedFilters.search);
      if (appliedFilters.status && appliedFilters.status !== 'all') params.append('status', appliedFilters.status);
      if (appliedFilters.startDate) params.append('startDate', appliedFilters.startDate);
      if (appliedFilters.endDate) params.append('endDate', appliedFilters.endDate);
      if (appliedFilters.vehicleId && appliedFilters.vehicleId !== 'all') params.append('vehicleId', appliedFilters.vehicleId);
      if (appliedFilters.driverId && appliedFilters.driverId !== 'all') params.append('driverId', appliedFilters.driverId);
      if (appliedFilters.minAmount && Number(appliedFilters.minAmount) > 0) params.append('minAmount', appliedFilters.minAmount);
      if (appliedFilters.maxAmount) params.append('maxAmount', appliedFilters.maxAmount);
      if (appliedFilters.hasDebt) params.append('hasDebt', 'true');
      if (appliedFilters.isOverdue) params.append('isOverdue', 'true');

      try {
        const res = await api.get(`/contracts?${params.toString()}`);
        return res.data?.data || [];
      } catch (err) {
        return [];
      }
    },
    refetchInterval: 30000,
  });

  // Fetch vehicles for dropdown
  const { data: vehiclesData } = useQuery({
    queryKey: ['vehicles-list'],
    queryFn: async () => {
      try {
        const res = await api.get('/vehicles?limit=100');
        return res.data?.data || [];
      } catch {
        return [];
      }
    }
  });

  // Fetch users/customers for dropdown
  const { data: customersData } = useQuery({
    queryKey: ['customers-list'],
    queryFn: async () => {
      try {
        const res = await api.get('/customers?limit=100');
        return res.data?.data || [];
      } catch {
        return [];
      }
    }
  });

  // Fetch staff/drivers for dropdown
  const { data: staffData } = useQuery({
    queryKey: ['staff-list'],
    queryFn: async () => {
      try {
        const res = await api.get('/users?limit=100');
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        return list.filter((u: any) => u.role && u.role !== 'customer');
      } catch {
        return [];
      }
    }
  });

  const vehicles = useMemo(() => (Array.isArray(vehiclesData) ? vehiclesData : []), [vehiclesData]);
  const customers = useMemo(() => (Array.isArray(customersData) ? customersData : []), [customersData]);
  const staffDrivers = useMemo(() => (Array.isArray(staffData) ? staffData : []), [staffData]);

  const contracts = useMemo(() => (Array.isArray(contractsData) ? contractsData : []), [contractsData]);

  const openCreateContractModal = () => {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86400000);
    setCreateStartDate(toLocalDateTimeInput(now));
    setCreateEndDate(toLocalDateTimeInput(tomorrow));
    if (vehicles.length > 0) {
      setCreateVehicleId(vehicles[0]._id);
      setCreatePricePerDay(vehicles[0].pricePerDay || 130000);
      setCreateDeposit(vehicles[0].deposit || 500000);
    }
    if (customers.length > 0) {
      setCreateCustomerMode('existing');
      setCreateCustomerId(customers[0]._id);
    } else {
      setCreateCustomerMode('walkin');
      setCreateCustomerId('');
    }
    setShowCreateModal(true);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('create') === '1') {
      setShowCreateModal(true);
      window.history.replaceState({}, '', '/dashboard/contracts');
    }
  }, []);

  useEffect(() => {
    if (!showCreateModal) return;
    if (!createVehicleId && vehicles.length > 0) {
      setCreateVehicleId(vehicles[0]._id);
      setCreatePricePerDay(vehicles[0].pricePerDay || 130000);
      setCreateDeposit(vehicles[0].deposit || 500000);
    }
    if (customersData !== undefined) {
      if (customers.length > 0 && createCustomerMode === 'existing' && !createCustomerId) {
        setCreateCustomerId(customers[0]._id);
      } else if (customers.length === 0 && createCustomerMode === 'existing') {
        setCreateCustomerMode('walkin');
      }
    }
  }, [showCreateModal, vehicles, customers, customersData, createVehicleId, createCustomerId, createCustomerMode]);

  // Handle filter submit
  const handleApplyFilter = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAppliedFilters({
      search: searchInput,
      status: statusFilter,
      startDate: startDateFilter,
      endDate: endDateFilter,
      vehicleId: vehicleFilter,
      driverId: driverFilter,
      minAmount: minPriceFilter,
      maxAmount: maxPriceFilter,
      hasDebt: hasDebtFilter,
      isOverdue: isOverdueFilter,
    });
  };

  // Reset filters
  const handleResetFilter = () => {
    setSearchInput('');
    setStatusFilter('all');
    setStartDateFilter('');
    setEndDateFilter('');
    setVehicleFilter('all');
    setDriverFilter('all');
    setMinPriceFilter('0');
    setMaxPriceFilter('');
    setHasDebtFilter(false);
    setIsOverdueFilter(false);
    setAppliedFilters({});
  };

  // Create contract mutation
  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post('/contracts', payload);
      return res.data?.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowCreateModal(false);
      setWalkInName('');
      setWalkInPhone('');
      setWalkInCccd('');
      setWalkInLicense('');
      setWalkInAddress('');
      setCreateNotes('');
      toast.success('Tạo hợp đồng thành công! Hợp đồng mới đã được thêm vào danh sách.');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể tạo hợp đồng.');
    }
  });

  // Return vehicle mutation
  const returnMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      const res = await api.put(`/contracts/${id}/return`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowReturnModal(null);
      toast.success('Xác nhận trả xe và hoàn tất hợp đồng thành công!');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Trả xe thất bại.');
    }
  });

  // Cancel contract mutation
  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/contracts/${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Đã hủy hợp đồng.');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Hủy hợp đồng thất bại.');
    }
  });

  // Delete contract permanently mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/contracts/${id}?permanent=true`);
      return res.data;
    },
    onSuccess: (_, id) => {
      if (showDetailModal?._id === id) setShowDetailModal(null);
      setDeleteTargetContract(null);
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Đã xóa hợp đồng thành công!');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Xóa hợp đồng thất bại.');
    }
  });

  // Sign contract mutation
  const signContractMutation = useMutation({
    mutationFn: async ({ contractId, contractCode, signature, role }: { contractId: string; contractCode?: string; signature: string; role: 'customer' | 'staff' }) => {
      const payload = role === 'customer' 
        ? { customerSignature: signature } 
        : { staffSignature: signature };
      const idToUse = contractId || contractCode;
      const res = await api.put(`/contracts/${idToUse}/sign`, payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Ký hợp đồng điện tử thành công! Hợp đồng chính thức có hiệu lực.');
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowSignModal(null);
      setHasDrawnContract(false);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Lưu chữ ký hợp đồng thất bại.');
    }
  });

  const handoverMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      const res = await api.put(`/contracts/${id}/handover`, data);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Bàn giao xe thành công! Ảnh xe và chữ ký 2 bên đã được lưu.');
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setHandoverContract(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Bàn giao xe thất bại.');
    },
  });

  const extendMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: any }) => {
      const res = await api.put(`/contracts/${id}/extend`, payload);
      return res.data;
    },
    onSuccess: (res: any) => {
      toast.success(res?.message || 'Đã cập nhật gia hạn hợp đồng!');
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setExtendContract(null);
      setExtendDays('1');
      setExtendCustomFee('');
      setExtendNote('');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể xử lý gia hạn hợp đồng.');
    },
  });

  const sendToInspectionMutation = useMutation({
    mutationFn: async (bookingId: string) => {
      const res = await api.put(`/bookings/${bookingId}/customer-return`, {
        note: 'Khách đã mang xe đến trả tại quầy — Lễ tân chuyển sang Kỹ thuật viên kiểm tra tình trạng xe',
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã chuyển xe sang Kỹ thuật viên kiểm tra! Vui lòng chờ KTV nghiệm thu trước khi hoàn tất.');
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      queryClient.invalidateQueries({ queryKey: ['contracts-today'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowReturnModal((prev: any) => {
        if (!prev) return prev;
        const nextBooking =
          prev.booking && typeof prev.booking === 'object'
            ? { ...prev.booking, returnStatus: 'customer_returned' }
            : prev.booking;
        return { ...prev, booking: nextBooking, _localReturnStatus: 'customer_returned' };
      });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể chuyển xe sang Kỹ thuật viên kiểm tra.');
    },
  });

  const startDrawingContract = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = contractCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
    setIsDrawingContract(true);
    setHasDrawnContract(true);
  };

  const drawContract = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawingContract) return;
    const canvas = contractCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const clearContractCanvas = () => {
    const canvas = contractCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnContract(false);
  };

  // Format dates
  const formatDate = (dateStr: string | Date | undefined, showTime = true) => {
    if (!dateStr) return '---';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '---';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    if (!showTime) return `${day}/${month}/${year}`;
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${mins}`;
  };

  const formatMoney = (val: number | undefined | null) => {
    return Number(val || 0).toLocaleString('vi-VN');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!createVehicleId) {
      toast.error('Vui lòng chọn xe thuê!');
      return;
    }
    if (createCustomerMode === 'existing' && !createCustomerId) {
      toast.error('Vui lòng chọn khách hàng hoặc chuyển sang "Khách mới"!');
      return;
    }
    if (createCustomerMode === 'walkin' && (!walkInName.trim() || !walkInPhone.trim())) {
      toast.error('Vui lòng nhập họ tên và số điện thoại khách thuê!');
      return;
    }

    const start = new Date(createStartDate);
    const end = new Date(createEndDate);
    if (!createStartDate || !createEndDate || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      toast.error('Vui lòng chọn thời gian nhận và trả xe hợp lệ!');
      return;
    }
    if (end.getTime() <= start.getTime()) {
      toast.error('Thời gian trả xe dự kiến phải sau thời gian nhận xe!');
      return;
    }

    const diffDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
    const safeDailyPrice = Math.max(0, Number(createPricePerDay) || 0);
    const safeDeposit = Math.max(0, Number(createDeposit) || 0);
    const safePaidAmount = Math.max(0, Number(createPaidAmount) || 0);
    const total = diffDays * safeDailyPrice;

    const selCust = createCustomerMode === 'existing' ? customers.find((c: any) => c._id === createCustomerId) : null;
    const selVeh = vehicles.find((v: any) => v._id === createVehicleId);

    const customerInfoPayload = createCustomerMode === 'existing'
      ? {
          fullName: selCust?.fullName || 'Khách hàng',
          phone: selCust?.phone || '0901234567',
          email: selCust?.email || '',
          cccd: selCust?.cccd || '',
          drivingLicense: selCust?.drivingLicense || '',
          drivingLicenseClass: selCust?.drivingLicenseClass || '',
          address: selCust?.address || '',
        }
      : {
          fullName: walkInName.trim(),
          phone: walkInPhone.trim(),
          email: '',
          cccd: walkInCccd.trim(),
          drivingLicense: walkInLicense.trim(),
          drivingLicenseClass: 'A1',
          address: walkInAddress.trim(),
        };

    const vehicleInfoPayload = {
      name: selVeh?.name || 'Xe thuê',
      licensePlate: selVeh?.licensePlate || '',
      brand: selVeh?.brand || '',
      model: selVeh?.model || '',
      type: selVeh?.type || '',
      color: selVeh?.color || '',
      engineNumber: selVeh?.engineCC ? `${selVeh.engineCC}cc` : '',
    };

    createMutation.mutate({
      customerId: createCustomerMode === 'existing' ? createCustomerId : undefined,
      vehicleId: createVehicleId,
      customerInfo: customerInfoPayload,
      vehicleInfo: vehicleInfoPayload,
      driverId: createDriverId || undefined,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      rentalDays: diffDays,
      pricePerDay: safeDailyPrice,
      depositAmount: safeDeposit,
      totalPayable: total,
      paidAmount: safePaidAmount,
      termsAndConditions: buildStandardContractTerms(
        mapContractToStandardData({
          customerInfo: customerInfoPayload,
          vehicleInfo: vehicleInfoPayload,
          startDate: start.toISOString(),
          endDate: end.toISOString(),
          rentalDays: diffDays,
          pricePerDay: safeDailyPrice,
          depositAmount: safeDeposit,
          totalPayable: total,
          paidAmount: safePaidAmount,
        })
      ),
      notes: createNotes
    });
  };

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!showReturnModal) return;
    const linkedBookingId =
      typeof showReturnModal.booking === 'object' ? showReturnModal.booking?._id : showReturnModal.booking;
    const rStatus =
      showReturnModal._localReturnStatus ||
      (typeof showReturnModal.booking === 'object' ? showReturnModal.booking?.returnStatus : undefined) ||
      'not_returned';
    const rep = showReturnModal.repairSummary;
    if (linkedBookingId && rStatus !== 'inspected') {
      toast.error('Vui lòng chuyển xe sang Kỹ thuật viên kiểm tra xong trước khi hoàn tất trả xe!');
      return;
    }
    if (rep && ['waiting_quote', 'waiting_approval'].includes(rep.status)) {
      toast.error('Đang chờ khách hàng xác nhận báo giá thay thế phụ tùng trên Portal!');
      return;
    }
    const dueAmount = Math.max(0, Number(returnFinalPayment) || 0);
    if (dueAmount > 0) {
      if (returnPayMethod === 'cash' && !returnCashConfirmed) {
        toast.error(`Vui lòng tích xác nhận đã thu đủ ${formatMoney(dueAmount)} đ tiền mặt từ khách!`);
        return;
      }
      if (returnPayMethod === 'qr' && !returnQrPaidSession) {
        toast.error(`Khách chưa hoàn tất chuyển khoản VietQR ${formatMoney(dueAmount)} đ!`);
        return;
      }
    }
    const approvedRepairFee =
      rep && ['customer_approved', 'in_progress', 'waiting_acceptance', 'completed'].includes(rep.status)
        ? Number(rep.actualCost ?? rep.totalEstimatedCost ?? 0)
        : 0;
    returnMutation.mutate({
      id: showReturnModal._id,
      data: {
        actualReturnDate: returnActualDate,
        finalPaymentAmount: dueAmount,
        damageFee: approvedRepairFee,
        paymentMethod: returnPayMethod,
        qrSessionId: returnQrPaidSession?._id,
        returnNote: returnNote
      }
    });
  };

  return (
    <div style={{ padding: '24px 32px', background: '#f8fafc', minHeight: '100vh', color: '#0f172a' }}>
      
      {/* 1. Header Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.3px' }}>
          Hợp đồng thuê xe
        </h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ position: 'relative', width: '280px' }}>
            <Search style={{ width: '15px', height: '15px', color: '#94a3b8', position: 'absolute', left: '12px', top: '10px' }} />
            <input
              type="text"
              placeholder="Tìm xe, khách, hợp đồng, tài xế..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleApplyFilter(); }}
              style={{
                width: '100%',
                padding: '8px 12px 8px 34px',
                fontSize: '13px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: '#ffffff',
                outline: 'none',
              }}
            />
          </div>

          <button
            type="button"
            onClick={openCreateContractModal}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#2563eb',
              color: '#ffffff',
              padding: '9px 18px',
              borderRadius: '6px',
              fontSize: '13.5px',
              fontWeight: 700,
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <Plus style={{ width: '16px', height: '16px' }} />
            <span>Tạo hợp đồng</span>
          </button>
        </div>
      </div>

      {/* 2. Filter Card */}
      <form
        onSubmit={handleApplyFilter}
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '20px',
          marginBottom: '20px',
        }}
      >
        {/* Row 1 of Filters */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '14px', alignItems: 'end', marginBottom: '16px' }}>
          
          {/* Tìm kiếm */}
          <div style={{ minWidth: '180px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Tìm kiếm
            </label>
            <input
              type="text"
              placeholder="Mã HĐ, biển số, tên khách, SĐT..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '12.5px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: '#ffffff',
                outline: 'none',
              }}
            />
          </div>

          {/* Trạng thái */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Trạng thái
            </label>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '12.5px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: '#ffffff',
                outline: 'none',
              }}
            >
              <option value="all">-- Tất cả --</option>
              <option value="active">Đang thuê</option>
              <option value="completed">Đã trả (Hoàn tất)</option>
              <option value="overdue">Quá hạn</option>
              <option value="pending_signature">Chờ ký</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </div>

          {/* Từ ngày nhận */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Từ ngày nhận
            </label>
            <input
              type="date"
              value={startDateFilter}
              onChange={e => setStartDateFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '12.5px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: '#ffffff',
                outline: 'none',
              }}
            />
          </div>

          {/* Đến ngày nhận */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Đến ngày nhận
            </label>
            <input
              type="date"
              value={endDateFilter}
              onChange={e => setEndDateFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '12.5px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: '#ffffff',
                outline: 'none',
              }}
            />
          </div>

          {/* Xe */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Xe
            </label>
            <select
              value={vehicleFilter}
              onChange={e => setVehicleFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '12.5px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: '#ffffff',
                outline: 'none',
              }}
            >
              <option value="all">Tất cả xe</option>
              {vehicles.map((v: any) => (
                <option key={v._id} value={v._id}>
                  {v.licensePlate} - {v.name}
                </option>
              ))}
            </select>
          </div>

        </div>

        {/* Row 2 of Filters */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
            {/* Checkbox Chỉ hợp đồng còn nợ */}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={hasDebtFilter}
                onChange={e => setHasDebtFilter(e.target.checked)}
                style={{ width: '15px', height: '15px', accentColor: '#2563eb' }}
              />
              <span>Chỉ hợp đồng còn nợ</span>
            </label>

            {/* Checkbox Chỉ hợp đồng quá hạn */}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isOverdueFilter}
                onChange={e => setIsOverdueFilter(e.target.checked)}
                style={{ width: '15px', height: '15px', accentColor: '#2563eb' }}
              />
              <span>Chỉ hợp đồng quá hạn</span>
            </label>
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="submit"
              style={{
                padding: '7px 18px',
                fontSize: '13px',
                fontWeight: 700,
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                color: '#0f172a',
                cursor: 'pointer',
              }}
            >
              Lọc
            </button>

            <button
              type="button"
              onClick={handleResetFilter}
              style={{
                padding: '7px 18px',
                fontSize: '13px',
                fontWeight: 600,
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                color: '#64748b',
                cursor: 'pointer',
              }}
            >
              Xoá bộ lọc
            </button>
          </div>

        </div>
      </form>

      {/* 3. Data Table */}
      <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <div className="spinner" style={{ margin: '0 auto 14px', width: '28px', height: '28px' }} />
            <div>Đang tải dữ liệu hợp đồng...</div>
          </div>
        ) : contracts.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <FileText style={{ width: '40px', height: '40px', margin: '0 auto 12px', color: '#cbd5e1' }} />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>Không có hợp đồng nào phù hợp</div>
            <div style={{ fontSize: '13px' }}>Hãy thử xóa bộ lọc hoặc bấm nút &quot;+ Tạo hợp đồng&quot; ở trên.</div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '11.5px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  <th style={{ padding: '10px 6px', textAlign: 'center', width: '38px' }}>STT</th>
                  <th style={{ padding: '10px 8px' }}>Mã HĐ</th>
                  <th style={{ padding: '10px 8px' }}>Xe thuê</th>
                  <th style={{ padding: '10px 8px' }}>Khách hàng</th>
                  <th style={{ padding: '10px 8px' }}>Thời gian thuê</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Tổng tiền</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Còn lại</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>Trạng thái</th>
                  <th style={{ padding: '10px 10px', textAlign: 'right', width: '240px' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {contracts.map((c: any, idx: number) => {
                  const isOverdue = c.isOverdue || (c.status === 'active' && new Date(c.endDate) < new Date());
                  const remainingDebt = Number(c.remainingDebt ?? Math.max(0, (c.totalPayable || 0) - ((c.depositAmount || 0) + (c.paidAmount || 0))));
                  const pendingExt = c.pendingExtension?.requestedEndDate ? c.pendingExtension : c.booking?.pendingExtension;

                  return (
                    <tr
                      key={c._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                      onMouseLeave={e => e.currentTarget.style.background = '#ffffff'}
                    >
                      {/* 0. STT */}
                      <td style={{ padding: '10px 6px', verticalAlign: 'middle', textAlign: 'center', fontWeight: 700, color: '#64748b' }}>
                        {idx + 1}
                      </td>

                      {/* 1. Mã HĐ */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>
                          {c.contractCode || `HD${c._id.slice(-4).toUpperCase()}`}
                        </div>
                        {isOverdue && c.status === 'active' && (
                          <span
                            style={{
                              display: 'inline-block',
                              marginTop: '3px',
                              padding: '2px 6px',
                              background: '#fee2e2',
                              color: '#dc2626',
                              borderRadius: '4px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                            }}
                          >
                            Quá hạn
                          </span>
                        )}
                      </td>

                      {/* 2. Xe */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>
                          {c.vehicleInfo?.licensePlate || c.vehicle?.licensePlate || 'Chưa gán xe'}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px', maxWidth: '130px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {c.vehicleInfo?.name || c.vehicle?.name || '---'}
                        </div>
                      </td>

                      {/* 3. Khách hàng */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a', maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {c.customerInfo?.fullName || c.customer?.fullName || 'Khách lẻ'}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                          {c.customerInfo?.phone || c.customer?.phone || '---'}
                        </div>
                      </td>

                      {/* 4. Thời gian thuê */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap', color: '#334155', fontSize: '11.5px' }}>
                        <div style={{ fontWeight: 600 }}>Nhận: {formatDate(c.startDate)}</div>
                        <div style={{ color: '#64748b', marginTop: '2px' }}>
                          Trả: {formatDate(c.actualReturnDate || c.endDate)}
                          {(c.actualReturnDate || c.status === 'completed') ? ' (thực tế)' : ''}
                        </div>
                      </td>

                      {/* 5. Tổng tiền */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: '#0f172a' }}>
                        {formatMoney(c.totalPayable || c.totalRentalFee)}
                      </td>

                      {/* 6. Còn lại */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 800 }}>
                        <span style={{ color: remainingDebt > 0 ? '#dc2626' : '#059669' }}>
                          {formatMoney(remainingDebt)}
                        </span>
                      </td>

                      {/* 7. Trạng thái */}
                      <td style={{ padding: '10px 8px', verticalAlign: 'middle', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {c.status === 'completed' ? (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#f1f5f9', color: '#475569' }}>
                            Đã trả
                          </span>
                        ) : c.status === 'active' ? (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#eff6ff', color: '#2563eb' }}>
                            Đang thuê
                          </span>
                        ) : c.status === 'confirmed' ? (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8' }}>
                            Chờ giao xe
                          </span>
                        ) : c.status === 'pending_approval' ? (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#fef3c7', color: '#b45309' }}>
                            Chờ duyệt
                          </span>
                        ) : c.status === 'pending_signature' ? (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#fefce8', color: '#ca8a04' }}>
                            Chờ ký
                          </span>
                        ) : c.status === 'cancelled' || c.status === 'terminated' ? (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#fef2f2', color: '#991b1b' }}>
                            Đã hủy
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700, background: '#f8fafc', color: '#64748b' }}>
                            {c.status}
                          </span>
                        )}
                        {pendingExt?.requestedEndDate && (
                          <div style={{ marginTop: '4px' }}>
                            <span style={{ display: 'inline-flex', padding: '2px 8px', borderRadius: '9999px', fontSize: '10.5px', fontWeight: 700, background: '#fffbeb', color: '#b45309', border: '1px solid #fcd34d' }}>
                              ⏱ Xin gia hạn +{pendingExt.extraDays} ngày
                            </span>
                          </div>
                        )}
                      </td>

                      {/* 9. Thao tác Action Buttons */}
                      <td style={{ padding: '10px 10px', verticalAlign: 'middle', textAlign: 'right', width: '240px', minWidth: '210px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', justifyContent: 'flex-end', alignItems: 'center', fontSize: '11.5px', fontWeight: 700 }}>
                          
                          {/* Chi tiết */}
                          <button
                            type="button"
                            onClick={() => setShowDetailModal(c)}
                            style={{
                              padding: '5px 9px',
                              borderRadius: '6px',
                              border: '1px solid #bfdbfe',
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: '11.5px',
                            }}
                          >
                            Chi tiết
                          </button>

                          {/* Duyệt & Ký số (chưa ký số hoặc đang chờ duyệt/chờ ký) */}
                          {(c.status === 'pending_signature' || c.status === 'pending_approval' || !c.customerSignature || !c.staffSignature) && c.status !== 'completed' && c.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setContractSignRole('staff');
                                setHasDrawnContract(false);
                                setShowSignModal(c);
                              }}
                              style={{
                                padding: '5px 9px',
                                background: '#059669',
                                color: '#ffffff',
                                borderRadius: '6px',
                                border: 'none',
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '11.5px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <CheckCircle style={{ width: '13px', height: '13px' }} />
                              <span>Duyệt &amp; Ký</span>
                            </button>
                          )}

                          {/* Giao xe (mở thẳng biên bản giao xe ảnh & ký ngay tại đây) */}
                          {c.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => setHandoverContract(c)}
                              style={{
                                padding: '5px 9px',
                                background: '#2563eb',
                                color: '#ffffff',
                                borderRadius: '6px',
                                border: 'none',
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '11.5px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <Camera style={{ width: '13px', height: '13px' }} />
                              <span>Giao xe (Ảnh &amp; Ký)</span>
                            </button>
                          )}

                          {/* Gia hạn / Duyệt gia hạn */}
                          {(c.status === 'active' || c.status === 'confirmed') && (
                            <button
                              type="button"
                              onClick={() => {
                                setExtendContract(c);
                                setExtendDays(String(pendingExt?.extraDays || 1));
                                setExtendCustomFee('');
                                setExtendNote('');
                              }}
                              style={{
                                padding: '5px 9px',
                                borderRadius: '6px',
                                border: pendingExt?.requestedEndDate ? 'none' : '1px solid #c7d2fe',
                                background: pendingExt?.requestedEndDate ? '#d97706' : '#eef2ff',
                                color: pendingExt?.requestedEndDate ? '#ffffff' : '#4338ca',
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '11.5px',
                              }}
                            >
                              {pendingExt?.requestedEndDate ? '⏱ Duyệt gia hạn' : '⏱ Gia hạn'}
                            </button>
                          )}

                          {/* Trả xe (nếu chưa hoàn thành) */}
                          {c.status === 'active' && (() => {
                            const rStatus = (typeof c.booking === 'object' ? c.booking?.returnStatus : undefined) || 'not_returned';
                            const rep = c.repairSummary;
                            const isWaitingTech = rStatus === 'customer_returned' || rStatus === 'tech_accepted';
                            const isWaitingCustApprove = rStatus === 'inspected' && rep && ['waiting_quote', 'waiting_approval'].includes(rep.status);
                            const isReadyToSettle = rStatus === 'inspected' && !isWaitingCustApprove;
                            const isRepairApproved = rep && ['customer_approved', 'in_progress', 'waiting_acceptance', 'completed'].includes(rep.status);
                            const approvedRepairFee = isRepairApproved ? Number(rep.actualCost ?? rep.totalEstimatedCost ?? 0) : 0;

                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowReturnModal(c);
                                  setReturnActualDate(new Date().toISOString().slice(0, 16));
                                  setReturnFinalPayment(remainingDebt + approvedRepairFee);
                                  setReturnPayMethod('cash');
                                  setReturnCashConfirmed(false);
                                  setReturnQrPaidSession(null);
                                }}
                                style={{
                                  padding: '5px 9px',
                                  borderRadius: '6px',
                                  border: 'none',
                                  background: isWaitingTech
                                    ? '#d97706'
                                    : isWaitingCustApprove
                                    ? '#ea580c'
                                    : isReadyToSettle
                                    ? '#059669'
                                    : '#2563eb',
                                  color: '#ffffff',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  fontSize: '11.5px',
                                }}
                              >
                                {isWaitingTech
                                  ? 'Chờ KTV kiểm tra'
                                  : isWaitingCustApprove
                                  ? 'Chờ khách duyệt thay thế'
                                  : isReadyToSettle
                                  ? 'Quyết toán & Trả xe'
                                  : 'Trả xe'}
                              </button>
                            );
                          })()}

                          {/* Sửa (chỉ cho hợp đồng chưa kết thúc) */}
                          {c.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => setShowEditModal(c)}
                              style={{
                                padding: '5px 9px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                background: '#f8fafc',
                                color: '#334155',
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '11.5px',
                              }}
                            >
                              Sửa
                            </button>
                          )}

                          {/* Huỷ (nếu đang thuê hoặc chờ ký) */}
                          {c.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Bạn có chắc muốn hủy hợp đồng ${c.contractCode}? Xe sẽ được mở lại sẵn sàng.`)) {
                                  cancelMutation.mutate(c._id);
                                }
                              }}
                              style={{
                                padding: '5px 9px',
                                borderRadius: '6px',
                                border: '1px solid #fcd34d',
                                background: '#fffbeb',
                                color: '#b45309',
                                cursor: 'pointer',
                                fontWeight: 700,
                                fontSize: '11.5px',
                              }}
                            >
                              Huỷ
                            </button>
                          )}

                          {/* In */}
                          <button
                            type="button"
                            onClick={() => {
                              setShowDetailModal(c);
                              setTimeout(() => window.print(), 300);
                            }}
                            style={{
                              padding: '5px 9px',
                              borderRadius: '6px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#334155',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: '11.5px',
                            }}
                          >
                            In
                          </button>

                          {/* Ảnh */}
                          <button
                            type="button"
                            onClick={() => setShowImagesModal(c)}
                            style={{
                              padding: '5px 9px',
                              borderRadius: '6px',
                              border: '1px solid #ddd6fe',
                              background: '#f5f3ff',
                              color: '#6d28d9',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: '11.5px',
                            }}
                          >
                            Ảnh
                          </button>

                          {/* Xóa (chỉ hiển thị nếu có quyền delete theo ma trận phân quyền) */}
                          {canDeleteContract && (
                            <button
                              type="button"
                              onClick={() => setDeleteTargetContract(c)}
                              disabled={deleteMutation.isPending}
                              title={`Xóa hợp đồng ${c.contractCode}`}
                              style={{
                                background: '#fef2f2',
                                border: '1px solid #fecaca',
                                color: '#dc2626',
                                cursor: 'pointer',
                                padding: '5px 9px',
                                borderRadius: '6px',
                                fontWeight: 700,
                                fontSize: '11.5px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <Trash2 style={{ width: '12px', height: '12px' }} />
                              <span>Xóa</span>
                            </button>
                          )}

                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================
          MODAL: TẠO HỢP ĐỒNG MỚI
          ======================================================== */}
      {showCreateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '680px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>Tạo hợp đồng thuê xe mới</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}
              >
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <button
                  type="button"
                  onClick={() => setCreateCustomerMode('existing')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: createCustomerMode === 'existing' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                    background: createCustomerMode === 'existing' ? '#eff6ff' : '#ffffff',
                    color: createCustomerMode === 'existing' ? '#1d4ed8' : '#475569',
                  }}
                >
                  Khách hàng có sẵn ({customers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCreateCustomerMode('walkin')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: createCustomerMode === 'walkin' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                    background: createCustomerMode === 'walkin' ? '#eff6ff' : '#ffffff',
                    color: createCustomerMode === 'walkin' ? '#1d4ed8' : '#475569',
                  }}
                >
                  + Nhập khách mới trực tiếp
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                {createCustomerMode === 'existing' ? (
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                      Khách hàng thuê xe *
                    </label>
                    <select
                      value={createCustomerId}
                      onChange={e => setCreateCustomerId(e.target.value)}
                      required
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    >
                      <option value="">-- Chọn khách hàng --</option>
                      {customers.map((cust: any) => (
                        <option key={cust._id} value={cust._id}>
                          {cust.fullName} - {cust.phone}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                      Họ và tên khách thuê *
                    </label>
                    <input
                      type="text"
                      value={walkInName}
                      onChange={e => setWalkInName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      required
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Xe thuê *
                  </label>
                  <select
                    value={createVehicleId}
                    onChange={e => {
                      const vId = e.target.value;
                      setCreateVehicleId(vId);
                      const sel = vehicles.find((v: any) => v._id === vId);
                      if (sel) {
                        setCreatePricePerDay(sel.pricePerDay || 130000);
                        setCreateDeposit(sel.deposit || 500000);
                      }
                    }}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  >
                    <option value="">-- Chọn xe --</option>
                    {vehicles.map((v: any) => (
                      <option key={v._id} value={v._id}>
                        {v.licensePlate} - {v.name} ({formatMoney(v.pricePerDay)}/ngày)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {createCustomerMode === 'walkin' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px', padding: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                      Số điện thoại *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={PHONE_MAX_LENGTH}
                      pattern="0[0-9]{9}"
                      value={walkInPhone}
                      onChange={e => setWalkInPhone(sanitizePhoneInput(e.target.value))}
                      placeholder="0905123456"
                      required
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                      Số CCCD / Hộ chiếu
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={CCCD_LENGTH}
                      value={walkInCccd}
                      onChange={e => setWalkInCccd(sanitizeCccdInput(e.target.value))}
                      placeholder="048200001234"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                      Số GPLX
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={GPLX_LENGTH}
                      value={walkInLicense}
                      onChange={e => setWalkInLicense(sanitizeGplxInput(e.target.value))}
                      placeholder="480123456789"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                      Địa chỉ thường trú
                    </label>
                    <input
                      type="text"
                      value={walkInAddress}
                      onChange={e => setWalkInAddress(e.target.value)}
                      placeholder="Quận/Huyện, Tỉnh/TP"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                    />
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Thời gian nhận xe *
                  </label>
                  <input
                    type="datetime-local"
                    value={createStartDate}
                    onChange={e => setCreateStartDate(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Thời gian trả xe dự kiến *
                  </label>
                  <input
                    type="datetime-local"
                    value={createEndDate}
                    onChange={e => setCreateEndDate(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Đơn giá thuê / ngày (đ)
                  </label>
                  <input
                    type="number"
                    value={createPricePerDay}
                    onChange={e => setCreatePricePerDay(Number(e.target.value))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Tiền cọc giữ xe (đ)
                  </label>
                  <input
                    type="number"
                    value={createDeposit}
                    onChange={e => setCreateDeposit(Number(e.target.value))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    Đã thanh toán trước (đ)
                  </label>
                  <input
                    type="number"
                    value={createPaidAmount}
                    onChange={e => setCreatePaidAmount(Number(e.target.value))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Ghi chú điều khoản / phụ kiện bàn giao
                </label>
                <textarea
                  rows={2}
                  value={createNotes}
                  onChange={e => setCreateNotes(e.target.value)}
                  placeholder="Kèm 2 mũ bảo hiểm, 1 lít xăng, bàn giao tại khách sạn..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{ padding: '9px 18px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  style={{ padding: '9px 22px', background: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
                >
                  {createMutation.isPending ? 'Đang tạo...' : 'Lưu hợp đồng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: TRẢ XE & HOÀN TẤT HỢP ĐỒNG
          ======================================================== */}
      {showReturnModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowReturnModal(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              maxWidth: '540px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '24px',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>
                Xác nhận trả xe: {showReturnModal.contractCode}
              </h2>
              <button onClick={() => setShowReturnModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <form onSubmit={handleReturnSubmit}>
              <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '14px', fontSize: '13px' }}>
                <div style={{ marginBottom: '4px' }}>Xe: <strong>{showReturnModal.vehicleInfo?.name} ({showReturnModal.vehicleInfo?.licensePlate})</strong></div>
                <div style={{ marginBottom: '4px' }}>Khách hàng: <strong>{showReturnModal.customerInfo?.fullName}</strong></div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #cbd5e1' }}>
                  <div>Tổng tiền HĐ: <strong>{formatMoney(showReturnModal.totalPayable || showReturnModal.totalRentalFee)} đ</strong></div>
                  <div>Đã cọc / Đã thu: <strong style={{ color: '#059669' }}>{formatMoney((showReturnModal.depositAmount || 0) + (showReturnModal.paidAmount || 0))} đ</strong></div>
                </div>
              </div>

              {/* KIỂM TRA KỸ THUẬT & BÁO GIÁ THAY THẾ PHỤ TÙNG */}
              {(() => {
                const linkedBookingId =
                  typeof showReturnModal.booking === 'object' ? showReturnModal.booking?._id : showReturnModal.booking;
                if (!linkedBookingId) return null;
                const rStatus =
                  showReturnModal._localReturnStatus ||
                  (typeof showReturnModal.booking === 'object' ? showReturnModal.booking?.returnStatus : undefined) ||
                  'not_returned';
                const rep = showReturnModal.repairSummary;
                const isWaitingTech = rStatus === 'customer_returned' || rStatus === 'tech_accepted';
                const isWaitingCustApprove = rStatus === 'inspected' && rep && ['waiting_quote', 'waiting_approval'].includes(rep.status);
                const isRepairApproved = rep && ['customer_approved', 'in_progress', 'waiting_acceptance', 'completed'].includes(rep.status);

                if (rStatus === 'not_returned') {
                  return (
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
                  );
                }

                if (isWaitingTech) {
                  return (
                    <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#b45309', marginBottom: '4px' }}>
                        ⏳ Đang chờ Kỹ thuật viên kiểm tra xe...
                      </div>
                      <div style={{ fontSize: '12px', color: '#78350f', lineHeight: 1.5 }}>
                        {rStatus === 'tech_accepted'
                          ? 'KTV đã tiếp nhận xe và đang kiểm tra 8 hạng mục. Vui lòng đợi KTV hoàn tất mới bấm Hoàn tất trả xe.'
                          : 'Đã gửi sang màn hình Kỹ thuật viên (/technician). Vui lòng đợi KTV tiếp nhận và kiểm tra xong.'}
                      </div>
                    </div>
                  );
                }

                if (isWaitingCustApprove) {
                  return (
                    <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#9a3412', marginBottom: '4px' }}>
                        ⚠️ Phát hiện hư hỏng — Đang chờ khách xác nhận thay thế phụ tùng
                      </div>
                      <div style={{ fontSize: '12px', color: '#7c2d12', lineHeight: 1.5 }}>
                        Phiếu <strong>{rep.code}</strong> ({rep.proposedSolution}) • Dự kiến:{' '}
                        <strong>{formatMoney(rep.totalEstimatedCost)} đ</strong>. Đang chờ khách bấm <strong>Đồng ý sửa chữa</strong> trên Portal.
                      </div>
                    </div>
                  );
                }

                if (isRepairApproved) {
                  const approvedFee = Number(rep.actualCost ?? rep.totalEstimatedCost ?? 0);
                  return (
                    <div style={{ background: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '8px', padding: '12px 14px', marginBottom: '14px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#1d4ed8', marginBottom: '6px' }}>
                        ✅ Khách đã xác nhận thay thế phụ tùng ({rep.code}) — Đã cộng +{formatMoney(approvedFee)} đ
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
                              {p.partName || p.name} ×{p.quantity || 1} ({formatMoney(p.totalPrice || p.unitPrice)} đ)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 14px', marginBottom: '14px', fontSize: '12.5px', color: '#065f46', fontWeight: 700 }}>
                    ✅ Kỹ thuật viên đã kiểm tra xe đạt yêu cầu. Lễ tân có thể thu tiền và hoàn tất trả xe.
                  </div>
                );
              })()}

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Thời gian trả xe thực tế *
                </label>
                <input
                  type="datetime-local"
                  value={returnActualDate}
                  onChange={e => setReturnActualDate(e.target.value)}
                  required
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Thu thêm tiền còn nợ / phụ phí phát sinh (đ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={returnFinalPayment}
                  onChange={e => {
                    setReturnFinalPayment(Math.max(0, Number(e.target.value) || 0));
                    setReturnCashConfirmed(false);
                    setReturnQrPaidSession(null);
                  }}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13.5px', fontWeight: 700, color: returnFinalPayment > 0 ? '#dc2626' : '#059669', boxSizing: 'border-box' }}
                />
              </div>

              {/* PHẦN THANH TOÁN THU TIỀN (TIỀN MẶT HOẶC VIETQR) */}
              {returnFinalPayment > 0 ? (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#991b1b' }}>
                      Thanh toán thu tiền khách còn nợ:
                    </span>
                    <strong style={{ fontSize: '15px', color: '#dc2626' }}>
                      {formatMoney(returnFinalPayment)} đ
                    </strong>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setReturnPayMethod('cash')}
                      style={{
                        flex: 1,
                        padding: '8px 10px',
                        borderRadius: '6px',
                        border: returnPayMethod === 'cash' ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        background: returnPayMethod === 'cash' ? '#eff6ff' : '#ffffff',
                        color: returnPayMethod === 'cash' ? '#1d4ed8' : '#334155',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      💵 Thu tiền mặt tại quầy
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnPayMethod('qr')}
                      style={{
                        flex: 1,
                        padding: '8px 10px',
                        borderRadius: '6px',
                        border: returnPayMethod === 'qr' ? '1.5px solid #059669' : '1px solid #cbd5e1',
                        background: returnPayMethod === 'qr' ? '#ecfdf5' : '#ffffff',
                        color: returnPayMethod === 'qr' ? '#047857' : '#334155',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      📱 Quét mã VietQR
                    </button>
                  </div>

                  {returnPayMethod === 'cash' ? (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: 700, color: '#991b1b', cursor: 'pointer', padding: '8px 10px', background: '#ffffff', borderRadius: '6px', border: '1px solid #fecaca' }}>
                      <input
                        type="checkbox"
                        checked={returnCashConfirmed}
                        onChange={(e) => setReturnCashConfirmed(e.target.checked)}
                      />
                      <span>Xác nhận đã thu đủ {formatMoney(returnFinalPayment)} đ tiền mặt từ khách</span>
                    </label>
                  ) : (
                    <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '10px' }}>
                      <VietQrPaymentBox
                        bookingId={typeof showReturnModal.booking === 'object' ? showReturnModal.booking?._id : showReturnModal.booking}
                        bookingCode={showReturnModal.contractCode}
                        amount={returnFinalPayment}
                        type="rental_fee"
                        accentColor="#059669"
                        qrSize={200}
                        confirmLabel={`Xác nhận đã nhận ${formatMoney(returnFinalPayment)} đ`}
                        onConfirmPayment={async (session) => {
                          setReturnQrPaidSession(session);
                          toast.success(`Đã nhận đủ ${formatMoney(returnFinalPayment)} đ qua VietQR!`);
                        }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px 12px', marginBottom: '16px', fontSize: '12.5px', fontWeight: 700, color: '#065f46' }}>
                  ✅ Khách đã thanh toán đủ hợp đồng (0 đ công nợ).
                </div>
              )}

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Ghi chú kiểm tra xe lúc nhận lại
                </label>
                <textarea
                  rows={2}
                  value={returnNote}
                  onChange={e => setReturnNote(e.target.value)}
                  placeholder="Xe nguyên vẹn, đã hoàn trả lại giấy tờ và cọc..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowReturnModal(null)}
                  style={{ padding: '9px 18px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Đóng
                </button>
                {(() => {
                  const linkedBookingId =
                    typeof showReturnModal.booking === 'object' ? showReturnModal.booking?._id : showReturnModal.booking;
                  const rStatus =
                    showReturnModal._localReturnStatus ||
                    (typeof showReturnModal.booking === 'object' ? showReturnModal.booking?.returnStatus : undefined) ||
                    'not_returned';
                  const rep = showReturnModal.repairSummary;
                  const needKtvFirst = Boolean(linkedBookingId && rStatus !== 'inspected');
                  const waitingCustRepair = Boolean(rep && ['waiting_quote', 'waiting_approval'].includes(rep.status));
                  const paymentBlocked =
                    (returnFinalPayment > 0 && returnPayMethod === 'cash' && !returnCashConfirmed) ||
                    (returnFinalPayment > 0 && returnPayMethod === 'qr' && !returnQrPaidSession);
                  const isDisabled = returnMutation.isPending || needKtvFirst || waitingCustRepair || paymentBlocked;

                  return (
                    <button
                      type="submit"
                      disabled={isDisabled}
                      style={{
                        padding: '9px 22px',
                        background: isDisabled ? '#94a3b8' : '#059669',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '6px',
                        fontWeight: 700,
                        cursor: isDisabled ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {returnMutation.isPending
                        ? 'Đang xử lý...'
                        : needKtvFirst
                        ? 'Chờ KTV kiểm tra xe xong...'
                        : waitingCustRepair
                        ? 'Chờ khách xác nhận thay thế...'
                        : 'Xác nhận thu tiền & Hoàn tất trả xe'}
                    </button>
                  );
                })()}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: XEM CHI TIẾT & IN HỢP ĐỒNG
          ======================================================== */}
      {showDetailModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.7)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowDetailModal(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '820px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '36px',
              color: '#0f172a'
            }}
          >
            {/* Header modal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '16px', marginBottom: '24px' }}>
              <div>
                <div style={{ fontSize: '18px', fontWeight: 800 }}>
                  Hợp đồng thuê xe máy: {showDetailModal.contractCode}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Ngày lập: {formatDate(showDetailModal.createdAt || showDetailModal.startDate)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                {canDeleteContract && (
                  <button
                    type="button"
                    onClick={() => setDeleteTargetContract(showDetailModal)}
                    style={{ padding: '8px 14px', background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', borderRadius: '6px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Trash2 style={{ width: '15px', height: '15px' }} />
                    <span>Xóa hợp đồng</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ padding: '8px 16px', background: '#f1f5f9', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer style={{ width: '16px', height: '16px' }} />
                  <span>In hợp đồng</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDetailModal(null)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  aria-label="Đóng"
                >
                  <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
                </button>
              </div>
            </div>

            {/* Formal Contract Paper Body */}
            <StandardRentalContractDocument
              mode="populated"
              data={mapContractToStandardData(showDetailModal)}
            />
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: XEM ẢNH BÀN GIAO XE
          ======================================================== */}
      {showImagesModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.7)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowImagesModal(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '640px',
              width: '100%',
              padding: '24px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>
                Ảnh bàn giao xe: {showImagesModal.contractCode}
              </h2>
              <button onClick={() => setShowImagesModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                  1. Ảnh xe lúc bàn giao (Giao xe)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                  {showImagesModal.checkInImages?.length > 0 ? (
                    showImagesModal.checkInImages.map((img: any, i: number) => (
                      <div key={i} style={{ height: '110px', borderRadius: '6px', background: '#f1f5f9', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                        <img src={resolveMediaUrl(img, PHOTO_IMAGE_FALLBACK)} alt={`Ảnh bàn giao ${i + 1}`} onError={handleImageError(PHOTO_IMAGE_FALLBACK)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </div>
                    ))
                  ) : (
                    <div style={{ height: '110px', borderRadius: '6px', background: '#f1f5f9', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                      <img
                        src={resolveVehicleImage(showImagesModal.vehicle)}
                        alt="Xe bàn giao"
                        onError={handleImageError()}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {showImagesModal.checkOutImages?.length > 0 && (
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
                    2. Ảnh xe lúc nhận lại (Trả xe)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                    {showImagesModal.checkOutImages.map((img: any, i: number) => (
                      <div key={i} style={{ height: '110px', borderRadius: '6px', background: '#f1f5f9', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                        <img src={resolveMediaUrl(img, PHOTO_IMAGE_FALLBACK)} alt={`Ảnh trả xe ${i + 1}`} onError={handleImageError(PHOTO_IMAGE_FALLBACK)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ background: '#f8fafc', padding: '12px 14px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '12.5px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>Số km bàn giao: <strong>{showImagesModal.checkInOdometer || 15000} km</strong></div>
                  <div>Số km lúc trả: <strong>{showImagesModal.checkOutOdometer || 'Chưa trả xe'} {showImagesModal.checkOutOdometer ? 'km' : ''}</strong></div>
                  <div>Ghi chú giao: <strong>{showImagesModal.checkInNote || 'Xe nguyên vẹn, 2 mũ bảo hiểm'}</strong></div>
                  <div>Ghi chú trả: <strong>{showImagesModal.checkOutNote || '---'}</strong></div>
                </div>
              </div>
            </div>

            <div style={{ marginTop: '20px', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => setShowImagesModal(null)}
                style={{ padding: '8px 18px', background: '#0f172a', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: SỬA THÔNG TIN HỢP ĐỒNG
          ======================================================== */}
      {showEditModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setShowEditModal(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              maxWidth: '520px',
              width: '100%',
              padding: '24px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>
                Chỉnh sửa hợp đồng: {showEditModal.contractCode}
              </h2>
              <button onClick={() => setShowEditModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.put(`/contracts/${showEditModal._id}`, {
                  totalPayable: showEditModal.totalPayable,
                  depositAmount: showEditModal.depositAmount,
                  paidAmount: showEditModal.paidAmount,
                  notes: showEditModal.notes
                });
                queryClient.invalidateQueries({ queryKey: ['contracts'] });
                queryClient.invalidateQueries({ queryKey: ['dashboard'] });
                setShowEditModal(null);
                toast.success('Cập nhật hợp đồng thành công!');
              } catch (err: any) {
                toast.error(err.response?.data?.message || 'Cập nhật thất bại.');
              }
            }}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Tổng tiền (đ)</label>
                <input
                  type="number"
                  value={showEditModal.totalPayable || 0}
                  onChange={e => setShowEditModal({ ...showEditModal, totalPayable: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Tiền cọc (đ)</label>
                <input
                  type="number"
                  value={showEditModal.depositAmount || 0}
                  onChange={e => setShowEditModal({ ...showEditModal, depositAmount: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Đã thanh toán (đ)</label>
                <input
                  type="number"
                  value={showEditModal.paidAmount || 0}
                  onChange={e => setShowEditModal({ ...showEditModal, paidAmount: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Ghi chú</label>
                <textarea
                  rows={2}
                  value={showEditModal.notes || ''}
                  onChange={e => setShowEditModal({ ...showEditModal, notes: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowEditModal(null)}
                  style={{ padding: '8px 16px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', background: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: KÝ ĐIỆN TỬ SỐ (E-SIGNATURE)
          ======================================================== */}
      {showSignModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '540px',
              padding: '24px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div>
                <div style={{ fontSize: '17px', fontWeight: 800, color: '#0f172a' }}>
                  Ký hợp đồng điện tử #{showSignModal.contractCode}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Chữ ký số có giá trị pháp lý theo Luật Giao dịch điện tử Việt Nam
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setShowSignModal(null); setHasDrawnContract(false); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                aria-label="Đóng"
              >
                <X style={{ width: '20px', height: '20px', color: '#64748b' }} />
              </button>
            </div>

            {/* Quick summary */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '12px 14px', marginBottom: '14px', fontSize: '12.5px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div><span style={{ color: '#64748b' }}>Khách hàng: </span><strong>{showSignModal.customerInfo?.fullName || showSignModal.customer?.fullName}</strong></div>
                <div><span style={{ color: '#64748b' }}>SĐT: </span><strong>{showSignModal.customerInfo?.phone || showSignModal.customer?.phone || '---'}</strong></div>
                <div><span style={{ color: '#64748b' }}>Xe: </span><strong>{showSignModal.vehicleInfo?.licensePlate || showSignModal.vehicle?.licensePlate}</strong></div>
                <div><span style={{ color: '#64748b' }}>Tổng tiền: </span><strong style={{ color: '#dc2626' }}>{formatMoney(showSignModal.totalPayable)} đ</strong></div>
              </div>
            </div>

            {/* Trạng thái chữ ký Bên B (Khách hàng đã ký khi đọc & đặt xe) */}
            {showSignModal.customerSignature ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  marginBottom: '14px',
                }}
              >
                <div>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#065f46' }}>
                    ✓ Khách hàng (Bên B) đã ký hợp đồng điện tử
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#047857', marginTop: '2px' }}>
                    Lễ tân chỉ cần ký xác nhận phần Đại diện cửa hàng (Bên A) bên dưới.
                  </div>
                </div>
                <img
                  src={showSignModal.customerSignature}
                  alt="Chữ ký khách hàng"
                  style={{ height: '44px', maxWidth: '120px', objectFit: 'contain', background: '#ffffff', border: '1px solid #d1fae5', borderRadius: '6px', padding: '2px 6px' }}
                />
              </div>
            ) : (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  marginBottom: '14px',
                  fontSize: '12px',
                  color: '#92400e',
                  fontWeight: 600,
                }}
              >
                ⚠️ Khách hàng (Bên B) chưa ký điện tử. Bạn có thể ký duyệt phần Đại diện (Bên A) bên dưới hoặc gửi link ký cho khách.
              </div>
            )}

            {/* Canvas signature pad — Chỉ ký phần Đại diện cửa hàng (Bên A) */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#1d4ed8' }}>
                  ✍️ Chữ ký Đại diện cửa hàng / Lễ tân (Bên A) *
                </label>
                <button
                  type="button"
                  onClick={clearContractCanvas}
                  style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '12px', cursor: 'pointer', fontWeight: 600 }}
                >
                  Xóa ký lại
                </button>
              </div>

              <div
                style={{
                  border: '2px dashed #94a3b8',
                  borderRadius: '8px',
                  background: '#fafafa',
                  overflow: 'hidden',
                  touchAction: 'none',
                }}
              >
                <canvas
                  ref={contractCanvasRef}
                  width={490}
                  height={150}
                  style={{ width: '100%', height: '150px', cursor: 'crosshair', display: 'block' }}
                  onMouseDown={startDrawingContract}
                  onMouseMove={drawContract}
                  onMouseUp={() => setIsDrawingContract(false)}
                  onMouseLeave={() => setIsDrawingContract(false)}
                  onTouchStart={startDrawingContract}
                  onTouchMove={drawContract}
                  onTouchEnd={() => setIsDrawingContract(false)}
                />
              </div>
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '6px' }}>
                Ký bằng ngón tay trên màn hình cảm ứng hoặc dùng chuột máy tính.
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '10px' }}>
              {!showSignModal.customerSignature && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/portal`);
                    toast.success('Đã sao chép link ký hợp đồng gửi cho khách!');
                  }}
                  style={{
                    padding: '9px 14px',
                    fontSize: '13px',
                    fontWeight: 600,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    color: '#0f172a',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Copy style={{ width: '14px', height: '14px' }} />
                  <span>Link gửi khách</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => { setShowSignModal(null); setHasDrawnContract(false); }}
                style={{
                  padding: '9px 16px',
                  fontSize: '13px',
                  fontWeight: 600,
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '6px',
                  color: '#475569',
                  cursor: 'pointer',
                  marginLeft: 'auto',
                }}
              >
                Hủy
              </button>

              <button
                type="button"
                onClick={() => {
                  const canvas = contractCanvasRef.current;
                  if (!canvas || !hasDrawnContract) {
                    toast.error('Vui lòng vẽ chữ ký vào ô!');
                    return;
                  }
                  const signature = canvas.toDataURL('image/png');
                  signContractMutation.mutate({
                    contractId: showSignModal._id,
                    contractCode: showSignModal.contractCode,
                    signature,
                    role: 'staff',
                  });
                }}
                disabled={signContractMutation.isPending}
                style={{
                  padding: '9px 20px',
                  fontSize: '13px',
                  fontWeight: 700,
                  background: '#2563eb',
                  border: 'none',
                  borderRadius: '6px',
                  color: '#ffffff',
                  cursor: 'pointer',
                }}
              >
                {signContractMutation.isPending ? 'Đang lưu...' : 'Xác nhận ký số'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: XÁC NHẬN XÓA HỢP ĐỒNG
          ======================================================== */}
      {deleteTargetContract && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={() => setDeleteTargetContract(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              maxWidth: '440px',
              width: '100%',
              padding: '24px',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.2)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: '#fef2f2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Trash2 style={{ width: '18px', height: '18px' }} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#0f172a' }}>
                  Xác nhận xóa hợp đồng
                </h3>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Mã hợp đồng: <strong style={{ color: '#0f172a' }}>{deleteTargetContract.contractCode}</strong>
                </div>
              </div>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', fontSize: '13px', color: '#334155', marginBottom: '14px' }}>
              <div>Khách thuê: <strong>{deleteTargetContract.customerInfo?.fullName || deleteTargetContract.customer?.fullName || 'Khách hàng'}</strong></div>
              <div style={{ marginTop: '4px' }}>
                Phương tiện: <strong>{deleteTargetContract.vehicleInfo?.name || deleteTargetContract.vehicle?.name || 'Xe'}</strong>
                {(deleteTargetContract.vehicleInfo?.licensePlate || deleteTargetContract.vehicle?.licensePlate) && (
                  <span> ({deleteTargetContract.vehicleInfo?.licensePlate || deleteTargetContract.vehicle?.licensePlate})</span>
                )}
              </div>
            </div>

            <p style={{ fontSize: '12.5px', color: '#dc2626', margin: '0 0 18px', lineHeight: 1.5 }}>
              Hành động này sẽ xóa vĩnh viễn hợp đồng khỏi hệ thống và không thể khôi phục.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setDeleteTargetContract(null)}
                style={{ padding: '8px 16px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', color: '#334155' }}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTargetContract._id)}
                style={{ padding: '8px 18px', background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
              >
                {deleteMutation.isPending ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Gia hạn hợp đồng (Duyệt yêu cầu / Gia hạn trực tiếp) */}
      {extendContract && (() => {
        const pendingExt = extendContract.pendingExtension?.requestedEndDate
          ? extendContract.pendingExtension
          : extendContract.booking?.pendingExtension;
        const currentEnd = new Date(extendContract.endDate);
        const safeDays = Math.min(60, Math.max(1, Number(extendDays) || 1));
        const previewEnd = pendingExt?.requestedEndDate
          ? new Date(pendingExt.requestedEndDate)
          : new Date(currentEnd.getTime() + safeDays * 86400000);
        const dailyRate = Number(extendContract.pricePerDay || extendContract.booking?.pricePerDay || extendContract.vehicle?.pricePerDay || 0);
        const autoExtraFee = pendingExt?.requestedEndDate
          ? Number(pendingExt.extraFee || 0)
          : safeDays * dailyRate;
        const displayFee = extendCustomFee !== '' ? Math.max(0, Number(extendCustomFee) || 0) : autoExtraFee;

        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.55)',
              zIndex: 1050,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
            onClick={() => setExtendContract(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#ffffff',
                borderRadius: '12px',
                width: '100%',
                maxWidth: '500px',
                padding: '24px',
                boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
                color: '#0f172a',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                    {pendingExt?.requestedEndDate ? '⏱ Duyệt yêu cầu gia hạn thuê xe' : '⏱ Gia hạn hợp đồng thuê xe'}
                  </h3>
                  <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px' }}>
                    {extendContract.contractCode} • {extendContract.vehicleInfo?.licensePlate || extendContract.vehicle?.licensePlate} • {extendContract.customerInfo?.fullName || extendContract.customer?.fullName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExtendContract(null)}
                  style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#64748b' }}
                >
                  ×
                </button>
              </div>

              {pendingExt?.requestedEndDate ? (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fcd34d',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    marginBottom: '14px',
                    fontSize: '13px',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#b45309', marginBottom: '4px' }}>
                    Khách hàng đã gửi yêu cầu gia hạn +{pendingExt.extraDays} ngày
                  </div>
                  {pendingExt.note && (
                    <div style={{ color: '#78350f', fontSize: '12.5px' }}>Ghi chú khách: &ldquo;{pendingExt.note}&rdquo;</div>
                  )}
                </div>
              ) : (
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    Số ngày gia hạn thêm *
                  </label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                    {[1, 2, 3, 5, 7].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setExtendDays(String(d))}
                        style={{
                          padding: '5px 11px',
                          borderRadius: '6px',
                          border: Number(extendDays) === d ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                          background: Number(extendDays) === d ? '#eff6ff' : '#ffffff',
                          color: Number(extendDays) === d ? '#1d4ed8' : '#334155',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        +{d} ngày
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Nhập số ngày (1 - 60)"
                    value={extendDays}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, '');
                      if (raw === '') {
                        setExtendDays('');
                        return;
                      }
                      const num = Math.min(60, Number(raw));
                      setExtendDays(String(num));
                    }}
                    onBlur={() => {
                      if (!extendDays || Number(extendDays) < 1) setExtendDays('1');
                    }}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              )}

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '12px 14px',
                  marginBottom: '14px',
                  fontSize: '13px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Hạn trả cũ:</span>
                  <strong>{formatDate(currentEnd)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Hạn trả mới:</span>
                  <strong style={{ color: '#1d4ed8' }}>{formatDate(previewEnd)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px dashed #cbd5e1' }}>
                  <span style={{ color: '#64748b' }}>Phí gia hạn cộng thêm vào HĐ:</span>
                  <strong style={{ color: '#dc2626', fontSize: '14px' }}>+{formatMoney(displayFee)} đ</strong>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Điều chỉnh phí gia hạn (để trống = tự động {formatMoney(autoExtraFee)} đ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={String(autoExtraFee)}
                    value={extendCustomFee}
                    onChange={(e) => setExtendCustomFee(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Ghi chú / Lý do (nếu từ chối)
                  </label>
                  <textarea
                    rows={2}
                    value={extendNote}
                    onChange={(e) => setExtendNote(e.target.value)}
                    placeholder="VD: Đã kiểm tra lịch xe trống, duyệt gia hạn..."
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setExtendContract(null)}
                  style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Đóng
                </button>
                {pendingExt?.requestedEndDate ? (
                  <>
                    <button
                      type="button"
                      disabled={extendMutation.isPending}
                      onClick={() =>
                        extendMutation.mutate({
                          id: extendContract._id,
                          payload: { action: 'reject', rejectReason: extendNote || 'Xe đã có lịch đặt khác' },
                        })
                      }
                      style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Từ chối
                    </button>
                    <button
                      type="button"
                      disabled={extendMutation.isPending}
                      onClick={() =>
                        extendMutation.mutate({
                          id: extendContract._id,
                          payload: {
                            action: 'approve',
                            customExtraFee: extendCustomFee !== '' ? Number(extendCustomFee) : undefined,
                            note: extendNote,
                          },
                        })
                      }
                      style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: '#059669', color: '#ffffff', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      {extendMutation.isPending ? 'Đang xử lý...' : '✓ Duyệt gia hạn'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={extendMutation.isPending}
                    onClick={() =>
                      extendMutation.mutate({
                        id: extendContract._id,
                        payload: {
                          action: 'direct',
                          extraDays: safeDays,
                          customExtraFee: extendCustomFee !== '' ? Number(extendCustomFee) : undefined,
                          note: extendNote,
                        },
                      })
                    }
                    style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#ffffff', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {extendMutation.isPending ? 'Đang xử lý...' : 'Xác nhận gia hạn'}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Handover Protocol Modal (Mở trực tiếp khi bấm Giao xe) */}
      <HandoverProtocolModal
        isOpen={Boolean(handoverContract)}
        vehiclePlate={handoverContract?.vehicleInfo?.licensePlate || handoverContract?.vehicle?.licensePlate || ''}
        vehicleName={handoverContract?.vehicleInfo?.name || handoverContract?.vehicle?.name || 'Xe thuê'}
        customerName={handoverContract?.customerInfo?.fullName || handoverContract?.customer?.fullName || 'Khách hàng'}
        customerPhone={handoverContract?.customerInfo?.phone || handoverContract?.customer?.phone || ''}
        initialOdometer={Number(handoverContract?.checkInOdometer || handoverContract?.vehicle?.odometer || 0)}
        initialImages={
          (handoverContract?.vehicle?.mainImage || handoverContract?.vehicle?.images?.[0])
            ? [resolveMediaUrl(handoverContract.vehicle.mainImage || handoverContract.vehicle.images[0])]
            : []
        }
        accessories={
          Array.isArray(handoverContract?.accessories) && handoverContract.accessories.length > 0
            ? handoverContract.accessories
            : (handoverContract?.booking?.accessories || [])
        }
        isSubmitting={handoverMutation.isPending}
        onClose={() => setHandoverContract(null)}
        onConfirm={(payload) => {
          if (!handoverContract) return;
          handoverMutation.mutate({
            id: handoverContract._id,
            data: payload,
          });
        }}
      />

    </div>
  );
}
