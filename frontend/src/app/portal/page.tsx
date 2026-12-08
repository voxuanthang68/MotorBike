'use client';
import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import VietQrPaymentBox, { QrSessionData } from '@/components/payment/VietQrPaymentBox';
import StandardRentalContractDocument, { mapContractToStandardData } from '@/components/contract/StandardRentalContractDocument';
import { handleImageError, PHOTO_IMAGE_FALLBACK, resolveMediaUrl, resolveVehicleImage } from '@/lib/media';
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

function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch (e) {}
}

const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  pending: { label: 'Chờ duyệt', color: '#b45309', bg: '#fef3c7' },
  confirmed: { label: 'Đã đặt (Chờ nhận xe)', color: '#1d4ed8', bg: '#eff6ff' },
  active: { label: 'Đang thuê xe', color: '#15803d', bg: '#dcfce7' },
  completed: { label: 'Hoàn thành', color: '#475569', bg: '#f1f5f9' },
  cancelled: { label: 'Đã hủy', color: '#dc2626', bg: '#fee2e2' },
};

const getBookingDisplay = (b: any, relatedContract?: any) => {
  if (b.status === 'cancelled') {
    return { label: 'Đã hủy', color: '#dc2626', bg: '#fee2e2', step: 0 };
  }
  if (b.status === 'completed' || b.returnStatus === 'inspected') {
    return { label: 'Hoàn thành', color: '#475569', bg: '#f1f5f9', step: 4 };
  }
  if (b.returnStatus === 'tech_accepted') {
    return { label: 'KTV đã tiếp nhận kiểm tra', color: '#2563eb', bg: '#eff6ff', step: 3 };
  }
  if (b.returnStatus === 'customer_returned') {
    return { label: 'Đã trả xe (Chờ KTV tiếp nhận)', color: '#d97706', bg: '#fef3c7', step: 3 };
  }

  // Check if physical handover actually occurred (photos and timestamp recorded)
  const isHandedOver = Boolean(
    b.checkInTime ||
    (b.checkInImages && b.checkInImages.length > 0) ||
    relatedContract?.checkInTime ||
    (relatedContract?.checkInImages && relatedContract?.checkInImages.length > 0)
  );

  if (b.status === 'active' && isHandedOver) {
    return { label: 'Đang thuê xe', color: '#15803d', bg: '#dcfce7', step: 3 };
  }

  // If approved & signed by receptionist/admin
  const isApproved = Boolean(
    b.status === 'confirmed' ||
    b.assignedReceptionist ||
    relatedContract?.staffSignature
  );

  if (isApproved) {
    return { label: 'Đã đặt (Chờ nhận xe)', color: '#1d4ed8', bg: '#eff6ff', step: 2 };
  }

  // Newly placed booking waiting for approval or payment
  if (b.bookingSource === 'online' && b.paymentStatus === 'unpaid') {
    return {
      label: 'Chờ thanh toán',
      color: '#dc2626',
      bg: '#fee2e2',
      step: 0
    };
  }

  return {
    label: b.paymentStatus === 'fully_paid' ? 'Đã thanh toán - Chờ duyệt' : b.paymentStatus === 'deposit_paid' ? 'Đã cọc - Chờ duyệt' : 'Chờ duyệt',
    color: '#b45309',
    bg: '#fef3c7',
    step: 1
  };
};

// Sidebar menu items
const MENU_ITEMS = [
  { key: 'dashboard', icon: '🏠', label: 'Trang chủ' },
  { key: 'profile', icon: '👤', label: 'Hồ sơ cá nhân' },
  { key: 'notifications', icon: '🔔', label: 'Thông báo' },
  { key: 'favorites', icon: '❤️', label: 'Xe yêu thích' },
  { key: 'history', icon: '📋', label: 'Đơn thuê xe của tôi' },
  { key: 'contracts', icon: '📄', label: 'Hợp đồng của tôi' },
  { key: 'promotions', icon: '🎁', label: 'Khuyến mãi' },
  { key: 'feedback', icon: '💬', label: 'Gửi phản hồi' },
];

export default function CustomerPortalPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout, isAuthenticated, isLoading: authLoading, initialize, setUser } = useAuthStore();
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Modals
  const [contractModal, setContractModal] = useState<any | null>(null);
  const [signModal, setSignModal] = useState<any | null>(null);
  const [rescueModal, setRescueModal] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [showPortalNotifs, setShowPortalNotifs] = useState(false);
  const portalNotifRef = useRef<HTMLDivElement | null>(null);
  const [returnModalBooking, setReturnModalBooking] = useState<any | null>(null);
  const [customerReturnNote, setCustomerReturnNote] = useState('Khách xác nhận trả xe đúng hẹn tại cửa hàng');
  const [customerReturnOdo, setCustomerReturnOdo] = useState<string>('');
  const [extendModalBooking, setExtendModalBooking] = useState<any | null>(null);
  const [extendDays, setExtendDays] = useState<string>('1');
  const [extendNote, setExtendNote] = useState<string>('');
  const [qrPayBooking, setQrPayBooking] = useState<any | null>(null);
  const [qrPayMode, setQrPayMode] = useState<'full' | 'deposit'>('full');
  const [qrPayLoading, setQrPayLoading] = useState(false);

  // Canvas for Customer Digital Signature
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Rescue Ticket Form
  const [rescueSubject, setRescueSubject] = useState('');
  const [rescueDescription, setRescueDescription] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [chatAttachedImage, setChatAttachedImage] = useState<string | null>(null);
  const [chatLightboxImage, setChatLightboxImage] = useState<string | null>(null);
  const chatCameraInputRef = useRef<HTMLInputElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const portalChatBottomRef = useRef<HTMLDivElement | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [documentImages, setDocumentImages] = useState<Record<string, string>>({
    cccdFrontImage: user?.cccdFrontImage || '',
    cccdBackImage: user?.cccdBackImage || '',
    drivingLicenseFrontImage: user?.drivingLicenseFrontImage || '',
    drivingLicenseBackImage: user?.drivingLicenseBackImage || '',
  });
  const [profileDocType, setProfileDocType] = useState<'cccd' | 'passport'>(
    user?.documentType === 'passport' ? 'passport' : 'cccd'
  );
  const [profileAddress, setProfileAddress] = useState(user?.address || '');
  const [profileCccd, setProfileCccd] = useState(user?.cccd || '');
  const [profileLicense, setProfileLicense] = useState(user?.drivingLicense || '');
  const [profileLicenseClass, setProfileLicenseClass] = useState(user?.drivingLicenseClass || 'A1');
  const [profileNationality, setProfileNationality] = useState(user?.nationality || '');
  const [profileHotelAddress, setProfileHotelAddress] = useState(user?.hotelAddress || '');
  const [profileEmergencyContact, setProfileEmergencyContact] = useState(user?.emergencyContact || '');
  const [savingDocuments, setSavingDocuments] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    if (!user) return;
    const nextDocType: 'cccd' | 'passport' = user.documentType === 'passport' ? 'passport' : 'cccd';
    setProfileDocType(nextDocType);
    setProfileAddress(user.address || '');
    setProfileCccd(user.cccd || '');
    setProfileLicense(user.drivingLicense || '');
    setProfileLicenseClass(user.drivingLicenseClass || 'A1');
    setProfileNationality(user.nationality || '');
    setProfileHotelAddress(user.hotelAddress || '');
    setProfileEmergencyContact(user.emergencyContact || '');
    setDocumentImages({
      cccdFrontImage: user.cccdFrontImage || '',
      cccdBackImage: user.cccdBackImage || '',
      drivingLicenseFrontImage: user.drivingLicenseFrontImage || '',
      drivingLicenseBackImage: user.drivingLicenseBackImage || '',
    });
  }, [user]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('8bike_favorites');
      if (saved) setFavoriteIds(JSON.parse(saved));
    } catch (e) {}
  }, []);

  const { data: publicPromotions = [], isLoading: loadingPromos } = useQuery<any[]>({
    queryKey: ['portal-public-promotions'],
    queryFn: async () => {
      try {
        const res = await api.get('/promotions/public');
        return Array.isArray(res.data?.data) ? res.data.data : [];
      } catch {
        return [];
      }
    },
  });

  useEffect(() => {
    if (!showPortalNotifs) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (portalNotifRef.current && !portalNotifRef.current.contains(e.target as Node)) {
        setShowPortalNotifs(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showPortalNotifs]);

  // Protect route
  useEffect(() => {
    initialize().finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (authReady && !authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authReady, authLoading, isAuthenticated, router]);

  // Query my bookings
  const { data: bookingsData, isLoading: loadingBookings } = useQuery({
    queryKey: ['my-bookings'],
    queryFn: async () => {
      const res = await api.get('/bookings');
      return res.data;
    },
    enabled: !!isAuthenticated && !authLoading
  });

  // Query my contracts
  const { data: contractsData } = useQuery({
    queryKey: ['my-contracts'],
    queryFn: async () => {
      const res = await api.get('/contracts');
      return res.data;
    },
    enabled: !!isAuthenticated && !authLoading
  });

  // Query my repair quotes from technician
  const { data: myRepairsData } = useQuery({
    queryKey: ['my-repairs'],
    queryFn: async () => {
      const res = await api.get('/technician/my-repairs');
      return res.data;
    },
    enabled: !!isAuthenticated && !authLoading
  });

  // Query my support tickets with 3s polling for real-time staff replies
  const { data: ticketsData } = useQuery({
    queryKey: ['my-tickets'],
    queryFn: async () => {
      const res = await api.get('/tickets');
      return res.data;
    },
    enabled: !!isAuthenticated && !authLoading,
    refetchInterval: 3000,
  });

  // Real-time polling active ticket chat in portal
  useEffect(() => {
    if (!selectedTicket?._id) return;
    const interval = setInterval(async () => {
      try {
        const res = await api.get(`/tickets/${selectedTicket._id}`);
        const fresh = res.data?.data;
        if (fresh) {
          const oldLen = selectedTicket.messages?.length || 0;
          const newLen = fresh.messages?.length || 0;
          if (newLen > oldLen) {
            const lastMsg = fresh.messages[newLen - 1];
            const isMe = lastMsg.sender?._id === user?._id || lastMsg.sender?.role === 'customer';
            if (!isMe) {
              playNotificationSound();
              toast('🔔 Đội hỗ trợ Hải Châu vừa phản hồi!', { icon: '💬' });
            }
          }
          setSelectedTicket(fresh);
        }
      } catch (err) {}
    }, 3000);
    return () => clearInterval(interval);
  }, [selectedTicket?._id, user?._id, selectedTicket?.messages?.length]);

  // Scroll to bottom when message list changes
  useEffect(() => {
    if (selectedTicket) {
      setTimeout(() => {
        portalChatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [selectedTicket?.messages?.length]);

  const handleOpenPortalTicket = async (ticket: any) => {
    setSelectedTicket(ticket);
    try {
      api.put(`/tickets/${ticket._id}/mark-read`).catch(() => {});
      const res = await api.get(`/tickets/${ticket._id}`);
      if (res.data?.data) {
        setSelectedTicket(res.data.data);
      }
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
    } catch (err) {
      console.error(err);
    }
  };

  const { data: notificationsData } = useQuery({
    queryKey: ['my-notifications'],
    queryFn: async () => {
      const res = await api.get('/notifications');
      return res.data;
    },
    enabled: !!isAuthenticated && !authLoading,
    refetchInterval: 15000,
  });
  const notifications = notificationsData?.data || [];
  const unreadNotifications = notifications.filter((item: any) => !item.isRead).length;

  const markNotificationRead = async (id: string) => {
    await api.put(`/notifications/${id}/read`);
    queryClient.invalidateQueries({ queryKey: ['my-notifications'] });
  };

  const markAllNotificationsRead = async () => {
    await api.put('/notifications/read-all');
    queryClient.invalidateQueries({ queryKey: ['my-notifications'] });
  };

  const NotificationsPanel = () => (
    <div style={{ background: '#ffffff', borderRadius: '20px', border: '1px solid #e0e0e0', padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
        <div>
          <h2 style={{ margin: 0, color: '#172033' }}>Thông báo</h2>
          <p style={{ margin: '6px 0 0', color: '#8490a5', fontSize: '13px' }}>{unreadNotifications ? `${unreadNotifications} thông báo chưa đọc` : 'Bạn đã xem hết thông báo'}</p>
        </div>
        {unreadNotifications > 0 && <button onClick={markAllNotificationsRead} style={{ border: 0, background: 'transparent', color: TEAL, fontWeight: 700, cursor: 'pointer' }}>Đánh dấu tất cả đã đọc</button>}
      </div>
      {notifications.length === 0 ? (
        <div style={{ padding: '40px 20px', textAlign: 'center', color: '#9e9e9e' }}><div style={{ fontSize: '48px' }}>🔔</div><div style={{ fontWeight: 700, color: '#424242' }}>Không có thông báo mới</div><p style={{ fontSize: '14px' }}>Bạn sẽ nhận thông báo khi đơn thuê xe được tạo hoặc cập nhật.</p></div>
      ) : (
        <div style={{ display: 'grid', gap: '10px' }}>{notifications.map((item: any, idx: number) => <button key={item._id} onClick={() => markNotificationRead(item._id)} style={{ textAlign: 'left', border: '1px solid #e8edf4', borderRadius: '14px', padding: '15px', background: item.isRead ? '#fff' : '#eff8ff', cursor: 'pointer' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}><strong style={{ color: '#172033' }}>#{idx + 1} • {item.title}</strong>{!item.isRead && <span style={{ color: TEAL, fontSize: '12px', fontWeight: 700 }}>MỚI</span>}</div><div style={{ color: '#5f6b7a', fontSize: '14px', marginTop: '5px' }}>{item.message}</div><div style={{ color: '#9aa5b5', fontSize: '12px', marginTop: '8px' }}>{new Date(item.createdAt).toLocaleString('vi-VN')}</div></button>)}</div>
      )}
    </div>
  );

  const handlePortalQrPaymentConfirm = async (qrSession: QrSessionData) => {
    if (!qrPayBooking) return;
    setQrPayLoading(true);
    try {
      const paymentType = qrPayMode === 'deposit' ? 'deposit' : 'rental_fee';
      await api.post('/payments', {
        bookingId: qrPayBooking._id,
        type: paymentType,
        amount: qrSession.amount,
        method: 'qr',
        qrSessionId: qrSession._id,
        qrSessionCode: qrSession.sessionCode,
        referenceNumber: qrSession.transferContent,
        note: `Khách thanh toán ${qrPayMode === 'deposit' ? 'tiền cọc' : 'đơn thuê'} qua VietQR (${qrSession.sessionCode})`,
      });
      await queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      await queryClient.invalidateQueries({ queryKey: ['my-contracts'] });
      setQrPayBooking(null);
      toast.success('Thanh toán QR thành công!');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'Thanh toán chưa thành công.');
      throw err;
    } finally {
      setQrPayLoading(false);
    }
  };

  // Sign contract mutation
  const signMutation = useMutation({
    mutationFn: async ({ id, signature }: { id: string; signature: string }) => {
      return api.put(`/contracts/${id}/sign`, { customerSignature: signature });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['my-contracts'] });
      setSignModal(null);
      if (contractModal) {
        setContractModal(res.data.data);
      }
      toast.success('Ký hợp đồng điện tử thành công! Chúc bạn có chuyến đi an toàn.');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Ký hợp đồng thất bại!')
  });

  // Create rescue ticket mutation
  const rescueMutation = useMutation({
    mutationFn: async (payload: any) => {
      return api.post('/tickets', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      setRescueModal(false);
      setRescueSubject('');
      setRescueDescription('');
      toast.success('Đã gửi yêu cầu cứu hộ! Đội hỗ trợ Hải Châu sẽ gọi ngay.');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Có lỗi xảy ra!')
  });

  // Reply message mutation
  const replyMutation = useMutation({
    mutationFn: async ({ id, content, attachments }: { id: string; content: string; attachments?: string[] }) => {
      return api.post(`/tickets/${id}/reply`, { content, attachments });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      setSelectedTicket(res.data.data);
      setReplyMessage('');
      setChatAttachedImage(null);
      toast.success('Đã gửi phản hồi!');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Gửi thất bại!')
  });

  const customerReturnMutation = useMutation({
    mutationFn: async ({ id, note, checkOutOdometer }: { id: string; note: string; checkOutOdometer?: number }) => {
      return api.put(`/bookings/${id}/customer-return`, { note, checkOutOdometer });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['my-contracts'] });
      setReturnModalBooking(null);
      toast.success('Đã xác nhận trả xe! Kỹ thuật viên sẽ tiếp nhận kiểm tra ngay.');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Không thể gửi yêu cầu trả xe!')
  });

  const extendRequestMutation = useMutation({
    mutationFn: async ({ id, extraDays, note }: { id: string; extraDays: number; note: string }) => {
      const res = await api.post(`/bookings/${id}/extend-request`, { extraDays, note });
      return res.data;
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['my-contracts'] });
      setExtendModalBooking(null);
      setExtendDays('1');
      setExtendNote('');
      toast.success(res?.message || 'Đã gửi yêu cầu gia hạn thuê xe!');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể gửi yêu cầu gia hạn!');
    },
  });

  const repairFeedbackMutation = useMutation({
    mutationFn: async ({ id, approved, note }: { id: string; approved: boolean; note: string }) => {
      return api.put(`/technician/repairs/${id}/customer-feedback`, { approved, note });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-repairs'] });
      toast.success('Đã gửi phản hồi báo giá sửa chữa!');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Không thể phản hồi báo giá!')
  });

  const handleChatImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Kích thước ảnh tối đa 5MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setChatAttachedImage(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleChatGetLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Trình duyệt không hỗ trợ định vị GPS');
      return;
    }
    toast.loading('Đang lấy tọa độ GPS...', { id: 'chat-gps' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const mapsLink = `📍 Vị trí xe của tôi: https://maps.google.com/?q=${latitude},${longitude}`;
        setReplyMessage((prev) => (prev ? `${prev} - ${mapsLink}` : mapsLink));
        toast.success('Đã gắn tọa độ định vị xe!', { id: 'chat-gps' });
      },
      (err) => {
        toast.error('Không thể lấy vị trí GPS. Hãy bật định vị trên điện thoại.', { id: 'chat-gps' });
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Đã đăng xuất!');
    router.push('/login');
  };

  const handleDocumentFile = (field: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setDocumentImages(prev => ({ ...prev, [field]: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const handleAvatarUpload = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ảnh đại diện không được vượt quá 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setUploadingAvatar(true);
      try {
        const res = await api.put('/users/profile', { avatar: dataUrl });
        if (res.data?.data) setUser(res.data.data);
        toast.success('Đã cập nhật ảnh đại diện cá nhân!');
      } catch (error: any) {
        toast.error(error.response?.data?.message || 'Không thể cập nhật ảnh đại diện.');
      } finally {
        setUploadingAvatar(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const isProfilePassport = profileDocType === 'passport';
  const savedProfileDocType: 'cccd' | 'passport' = user?.documentType === 'passport' ? 'passport' : 'cccd';
  const isProfileVerified = Boolean(
    user &&
    (savedProfileDocType === 'passport'
      ? !validatePassport(user.cccd || '', true) &&
        !validateIdp(user.drivingLicense || '', true) &&
        Boolean(user.hotelAddress?.trim()) &&
        Boolean(user.emergencyContact?.trim())
      : !validateCccd(user.cccd || '', true) &&
        !validateGplx(user.drivingLicense || '', true)) &&
    user.cccdFrontImage &&
    user.cccdBackImage &&
    user.drivingLicenseFrontImage &&
    user.drivingLicenseBackImage
  );

  const saveDocuments = async () => {
    const idErr = isProfilePassport
      ? validatePassport(profileCccd, true)
      : validateCccd(profileCccd, true);
    if (idErr) return toast.error(idErr);

    const licenseErr = isProfilePassport
      ? validateIdp(profileLicense, true)
      : validateGplx(profileLicense, true);
    if (licenseErr) return toast.error(licenseErr);

    if (isProfilePassport) {
      if (!profileHotelAddress.trim()) {
        return toast.error('Vui lòng nhập địa chỉ Khách sạn / Homestay lưu trú.');
      }
      if (!profileEmergencyContact.trim()) {
        return toast.error('Vui lòng nhập liên hệ khẩn cấp (WhatsApp/Email/SĐT).');
      }
    }

    if (!documentImages.cccdFrontImage || !documentImages.cccdBackImage) {
      return toast.error(
        isProfilePassport
          ? 'Vui lòng tải lên đầy đủ ảnh Trang thông tin Hộ chiếu và Trang Visa/Nhập cảnh.'
          : 'Vui lòng tải lên đầy đủ ảnh CCCD mặt trước và mặt sau.'
      );
    }
    if (!documentImages.drivingLicenseFrontImage || !documentImages.drivingLicenseBackImage) {
      return toast.error(
        isProfilePassport
          ? 'Vui lòng tải lên đầy đủ ảnh 2 mặt Bằng lái Quốc tế (IDP).'
          : 'Vui lòng tải lên đầy đủ ảnh GPLX mặt trước và mặt sau.'
      );
    }

    setSavingDocuments(true);
    try {
      const res = await api.put('/users/profile', {
        address: profileAddress.trim(),
        documentType: profileDocType,
        nationality: isProfilePassport ? profileNationality.trim() : 'Việt Nam',
        hotelAddress: profileHotelAddress.trim(),
        emergencyContact: profileEmergencyContact.trim(),
        cccd: isProfilePassport ? sanitizePassportInput(profileCccd) : sanitizeCccdInput(profileCccd),
        drivingLicense: isProfilePassport ? sanitizeIdpInput(profileLicense) : sanitizeGplxInput(profileLicense),
        drivingLicenseClass: profileLicenseClass,
        ...documentImages,
      });
      setUser(res.data.data);
      toast.success(
        isProfilePassport
          ? 'Đã cập nhật hồ sơ Hộ chiếu & IDP thành công!'
          : 'Đã cập nhật hồ sơ CCCD & GPLX thành công!'
      );
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể lưu hồ sơ giấy tờ.');
    } finally {
      setSavingDocuments(false);
    }
  };

  // Drawing helpers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2563eb';
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!signModal) return;
    const sig = canvasRef.current?.toDataURL() || '';
    if (!sig) {
      toast.error('Vui lòng vẽ chữ ký vào ô!');
      return;
    }
    signMutation.mutate({ id: signModal._id, signature: sig });
  };

  const handleRescueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const currentBooking = activeBookings[0];
    rescueMutation.mutate({
      subject: rescueSubject || 'Cần cứu hộ xe gấp trên đường',
      description: rescueDescription,
      priority: 'urgent',
      category: 'vehicle_issue',
      bookingId: currentBooking?._id,
      vehicleId: currentBooking?.vehicle?._id || currentBooking?.vehicle,
    });
  };

  const bookings = bookingsData?.data || [];
  const contracts = contractsData?.data || [];
  const tickets = ticketsData?.data || [];

  const activeBookings = bookings.filter((b: any) => b.status === 'active' || b.status === 'confirmed');
  const completedBookings = bookings.filter((b: any) => b.status === 'completed');

  // Color constants - Synchronized with XTMotoBike Royal Blue theme
  const TEAL = '#2563eb';
  const TEAL_DARK = '#1d4ed8';
  const TEAL_LIGHT = '#eff6ff';
  const TEAL_BG = '#dbeafe';

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f5f5f5', fontFamily: "'Inter', 'Outfit', -apple-system, sans-serif" }}>
      
      {/* ==================== LEFT SIDEBAR ==================== */}
      <aside
        style={{
          width: sidebarCollapsed ? '80px' : '280px',
          background: '#ffffff',
          borderRight: '1px solid #e0e0e0',
          display: 'flex',
          flexDirection: 'column',
          position: 'fixed',
          top: 0,
          left: 0,
          bottom: 0,
          zIndex: 100,
          transition: 'width 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          overflow: 'hidden',
        }}
      >
        {/* Logo / Brand */}
        <div
          style={{
            padding: sidebarCollapsed ? '20px 16px' : '24px 24px 20px',
            borderBottom: '1px solid #f0f0f0',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
          }}
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '14px',
              background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '22px',
              flexShrink: 0,
              boxShadow: `0 4px 14px ${TEAL}40`,
            }}
          >
            🏍️
          </div>
          {!sidebarCollapsed && (
            <div>
              <div style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a', lineHeight: 1.2 }}>
                XT<span style={{ color: TEAL }}>MotoBike</span>
              </div>
              <div style={{ fontSize: '11px', color: '#9e9e9e', fontWeight: 500 }}>Hải Châu • Đà Nẵng</div>
            </div>
          )}
        </div>

        {/* User Profile Card */}
        {!sidebarCollapsed && (
          <div
            style={{
              margin: '16px',
              padding: '16px',
              borderRadius: '16px',
              background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
              color: '#ffffff',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Decorative circle */}
            <div style={{ position: 'absolute', top: '-20px', right: '-20px', width: '80px', height: '80px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
            <div style={{ position: 'absolute', bottom: '-10px', left: '-10px', width: '50px', height: '50px', borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative', zIndex: 1 }}>
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.25)',
                  border: '2px solid rgba(255,255,255,0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '18px',
                  flexShrink: 0,
                }}
              >
                {user?.fullName?.charAt(0)?.toUpperCase() || 'K'}
              </div>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 700, lineHeight: 1.2 }}>{user?.fullName || 'Khách hàng'}</div>
                <div style={{ fontSize: '11px', opacity: 0.85, marginTop: '2px' }}>⭐ Thành viên VIP</div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Menu */}
        <nav style={{ flex: 1, padding: sidebarCollapsed ? '8px' : '8px 12px', overflowY: 'auto' }}>
          {MENU_ITEMS.map((item) => {
            const isActive = activeMenu === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setActiveMenu(item.key)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  width: '100%',
                  padding: sidebarCollapsed ? '14px' : '12px 16px',
                  border: 'none',
                  borderRadius: '12px',
                  cursor: 'pointer',
                  marginBottom: '4px',
                  background: isActive ? `${TEAL}15` : 'transparent',
                  color: isActive ? TEAL : '#616161',
                  fontWeight: isActive ? 700 : 500,
                  fontSize: '14px',
                  textAlign: 'left',
                  transition: 'all 0.2s ease',
                  justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                  position: 'relative',
                }}
                title={sidebarCollapsed ? item.label : undefined}
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.background = '#f5f5f5';
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.background = 'transparent';
                }}
              >
                {isActive && (
                  <div
                    style={{
                      position: 'absolute',
                      left: sidebarCollapsed ? '50%' : '0',
                      top: sidebarCollapsed ? 'auto' : '50%',
                      bottom: sidebarCollapsed ? '0' : 'auto',
                      transform: sidebarCollapsed ? 'translateX(-50%)' : 'translateY(-50%)',
                      width: sidebarCollapsed ? '20px' : '3px',
                      height: sidebarCollapsed ? '3px' : '20px',
                      borderRadius: '2px',
                      background: TEAL,
                    }}
                  />
                )}
                <span style={{ fontSize: '18px', width: '24px', textAlign: 'center', flexShrink: 0 }}>{item.icon}</span>
                {!sidebarCollapsed && <span>{item.label}</span>}
                {item.key === 'feedback' && tickets.some((t: any) => t.hasUnreadStaffMessage) && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      background: '#ef4444',
                      color: '#fff',
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: '10px',
                      animation: 'pulse 1.5s infinite',
                    }}
                  >
                    Tin mới
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* SOS Button */}
        <div style={{ padding: sidebarCollapsed ? '12px 8px' : '12px 16px', borderTop: '1px solid #f0f0f0' }}>
          <button
            onClick={() => setRescueModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              width: '100%',
              padding: sidebarCollapsed ? '14px' : '12px 16px',
              border: 'none',
              borderRadius: '12px',
              cursor: 'pointer',
              background: '#fff5f5',
              color: '#ef4444',
              fontWeight: 700,
              fontSize: '13px',
              justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#fee2e2'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = '#fff5f5'; }}
          >
            <span style={{ fontSize: '18px' }}>🆘</span>
            {!sidebarCollapsed && <span>Cứu Hộ Khẩn Cấp</span>}
          </button>
        </div>

        {/* Logout */}
        <div style={{ padding: sidebarCollapsed ? '8px' : '8px 16px 20px', borderTop: '1px solid #f0f0f0' }}>
          <button
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              width: '100%',
              padding: sidebarCollapsed ? '14px' : '12px 16px',
              border: 'none',
              borderRadius: '12px',
              cursor: 'pointer',
              background: 'transparent',
              color: '#9e9e9e',
              fontWeight: 500,
              fontSize: '14px',
              justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.background = '#fff5f5'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = '#9e9e9e'; e.currentTarget.style.background = 'transparent'; }}
          >
            <span style={{ fontSize: '18px' }}>🚪</span>
            {!sidebarCollapsed && <span>Đăng xuất</span>}
          </button>
        </div>
      </aside>

      {/* ==================== MAIN CONTENT ==================== */}
      <main
        style={{
          flex: 1,
          marginLeft: sidebarCollapsed ? '80px' : '280px',
          transition: 'margin-left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          minHeight: '100vh',
        }}
      >
        {/* Top Header Bar */}
        <header
          style={{
            height: '68px',
            background: '#ffffff',
            borderBottom: '1px solid #e0e0e0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 32px',
            position: 'sticky',
            top: 0,
            zIndex: 50,
          }}
        >
          <div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>
              {activeMenu === 'dashboard' && 'Tổng quan'}
              {activeMenu === 'profile' && 'Hồ sơ cá nhân'}
              {activeMenu === 'wallet' && 'Ví của tôi'}
              {activeMenu === 'notifications' && 'Thông báo'}
              {activeMenu === 'favorites' && 'Xe yêu thích'}
              {activeMenu === 'history' && 'Đơn thuê xe của tôi'}
              {activeMenu === 'contracts' && 'Hợp đồng của tôi'}
              {activeMenu === 'promotions' && 'Khuyến mãi'}
              {activeMenu === 'feedback' && 'Gửi phản hồi'}
            </h1>
            <div style={{ fontSize: '12px', color: '#9e9e9e' }}>
              Xin chào, {user?.fullName || 'Khách hàng'}! Chúc bạn ngày mới tốt lành 🏍️
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div ref={portalNotifRef} style={{ position: 'relative' }}>
              <button
                type="button"
                aria-label="Mở thông báo"
                onClick={() => setShowPortalNotifs(v => !v)}
                style={{
                  position: 'relative',
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  border: showPortalNotifs ? `1px solid ${TEAL}` : '1px solid #e2e8f0',
                  background: showPortalNotifs ? '#eff8ff' : '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  cursor: 'pointer',
                }}
              >
                <span>🔔</span>
                {unreadNotifications > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '-5px',
                      right: '-5px',
                      minWidth: '18px',
                      height: '18px',
                      borderRadius: '999px',
                      background: '#dc2626',
                      color: '#ffffff',
                      fontSize: '10px',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                    }}
                  >
                    {unreadNotifications}
                  </span>
                )}
              </button>

              {showPortalNotifs && (
                <div
                  style={{
                    position: 'absolute',
                    top: '48px',
                    right: 0,
                    width: '340px',
                    maxWidth: 'calc(100vw - 24px)',
                    background: '#ffffff',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 18px 40px rgba(15, 23, 42, 0.16)',
                    zIndex: 90,
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ padding: '12px 14px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '13.5px', color: '#172033' }}>Thông báo ({unreadNotifications} mới)</strong>
                    {unreadNotifications > 0 && (
                      <button type="button" onClick={markAllNotificationsRead} style={{ border: 'none', background: 'none', color: TEAL, fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                        Đọc tất cả
                      </button>
                    )}
                  </div>
                  <div style={{ maxHeight: '300px', overflowY: 'auto', padding: '8px', display: 'grid', gap: '6px' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '22px 12px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                        Hiện chưa có thông báo mới.
                      </div>
                    ) : notifications.slice(0, 8).map((item: any) => (
                      <button
                        key={item._id}
                        type="button"
                        onClick={async () => {
                          await markNotificationRead(item._id);
                          setShowPortalNotifs(false);
                        }}
                        style={{
                          textAlign: 'left',
                          border: item.isRead ? '1px solid #f1f5f9' : '1px solid #bfdbfe',
                          background: item.isRead ? '#f8fafc' : '#eff8ff',
                          borderRadius: '10px',
                          padding: '10px 12px',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: '12.5px', fontWeight: item.isRead ? 600 : 800, color: '#172033' }}>{item.title}</div>
                        {item.message && <div style={{ fontSize: '11.5px', color: '#5f6b7a', marginTop: '2px' }}>{item.message}</div>}
                        <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>{new Date(item.createdAt).toLocaleString('vi-VN')}</div>
                      </button>
                    ))}
                  </div>
                  <div style={{ padding: '10px 14px', borderTop: '1px solid #f1f5f9', background: '#f8fafc', textAlign: 'center' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPortalNotifs(false);
                        setActiveMenu('notifications');
                      }}
                      style={{ border: 'none', background: 'none', color: TEAL, fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Xem tất cả thông báo ({notifications.length}) →
                    </button>
                  </div>
                </div>
              )}
            </div>

            <Link
              href="/"
              style={{
                padding: '8px 18px',
                borderRadius: '10px',
                border: `1px solid ${TEAL}`,
                color: TEAL,
                fontWeight: 600,
                fontSize: '13px',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = TEAL; e.currentTarget.style.color = '#fff'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = TEAL; }}
            >
              🏠 Trang Chủ
            </Link>

            <Link
              href="/#danh-sach-xe"
              style={{
                padding: '8px 18px',
                borderRadius: '10px',
                background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '13px',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: `0 4px 14px ${TEAL}40`,
                transition: 'all 0.2s ease',
              }}
            >
              🛵 Thuê Xe Mới
            </Link>
          </div>
        </header>

        {/* Content Area */}
        <div style={{ padding: '28px 32px' }}>

          {/* ========== DASHBOARD ========== */}
          {activeMenu === 'dashboard' && (
            <>
              {/* KPI Stat Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '20px', marginBottom: '28px' }}>
                {/* Card 1: Total Trips */}
                <div
                  style={{
                    borderRadius: '20px',
                    padding: '24px',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    color: '#ffffff',
                    position: 'relative',
                    overflow: 'hidden',
                    boxShadow: '0 8px 32px rgba(102, 126, 234, 0.3)',
                  }}
                >
                  <div style={{ position: 'absolute', top: '-15px', right: '-15px', width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
                  <div style={{ position: 'absolute', bottom: '-8px', right: '20px', width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(255,255,255,0.08)' }} />
                  <div style={{ fontSize: '13px', opacity: 0.9, marginBottom: '8px', fontWeight: 500 }}>Tổng chuyến</div>
                  <div style={{ fontSize: '32px', fontWeight: 900, lineHeight: 1 }}>{bookings.length}</div>
                  <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '8px' }}>🏍️ Chuyến đi</div>
                </div>

                {/* Card 2: Active Bikes */}
                <div
                  style={{
                    borderRadius: '20px',
                    padding: '24px',
                    background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                    color: '#ffffff',
                    position: 'relative',
                    overflow: 'hidden',
                    boxShadow: `0 8px 32px ${TEAL}50`,
                  }}
                >
                  <div style={{ position: 'absolute', top: '-15px', right: '-15px', width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
                  <div style={{ fontSize: '13px', opacity: 0.9, marginBottom: '8px', fontWeight: 500 }}>Xe đang thuê</div>
                  <div style={{ fontSize: '32px', fontWeight: 900, lineHeight: 1 }}>{activeBookings.length}</div>
                  <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '8px' }}>🛵 Đang lưu hành</div>
                </div>

                {/* Card 3: Xe Yêu Thích */}
                <div
                  onClick={() => setActiveMenu('favorites')}
                  style={{
                    borderRadius: '20px',
                    padding: '24px',
                    background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
                    color: '#ffffff',
                    position: 'relative',
                    overflow: 'hidden',
                    boxShadow: '0 8px 32px rgba(240, 147, 251, 0.3)',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ position: 'absolute', top: '-15px', right: '-15px', width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
                  <div style={{ fontSize: '13px', opacity: 0.9, marginBottom: '8px', fontWeight: 500 }}>Xe yêu thích</div>
                  <div style={{ fontSize: '32px', fontWeight: 900, lineHeight: 1 }}>{favoriteIds.length}</div>
                  <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '8px' }}>❤️ Đã lưu quan tâm</div>
                </div>

                {/* Card 4: Points */}
                <div
                  style={{
                    borderRadius: '20px',
                    padding: '24px',
                    background: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
                    color: '#ffffff',
                    position: 'relative',
                    overflow: 'hidden',
                    boxShadow: '0 8px 32px rgba(250, 112, 154, 0.3)',
                  }}
                >
                  <div style={{ position: 'absolute', top: '-15px', right: '-15px', width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
                  <div style={{ fontSize: '13px', opacity: 0.9, marginBottom: '8px', fontWeight: 500 }}>Điểm tích lũy</div>
                  <div style={{ fontSize: '32px', fontWeight: 900, lineHeight: 1 }}>250</div>
                  <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '8px' }}>⭐ Giảm 10% lần sau</div>
                </div>
              </div>

              {/* Active Rentals Section */}
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  border: '1px solid #e0e0e0',
                  overflow: 'hidden',
                  marginBottom: '24px',
                }}
              >
                <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>🛵 Xe Đang Thuê</h2>
                    <div style={{ fontSize: '12px', color: '#9e9e9e', marginTop: '2px' }}>Các chuyến xe máy đang hoạt động</div>
                  </div>
                  <span
                    style={{
                      background: `${TEAL}15`,
                      color: TEAL,
                      padding: '6px 14px',
                      borderRadius: '20px',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    {activeBookings.length} xe
                  </span>
                </div>

                {activeBookings.length === 0 ? (
                  <div style={{ padding: '60px 20px', textAlign: 'center' }}>
                    <div style={{ fontSize: '52px', marginBottom: '16px' }}>🏍️</div>
                    <div style={{ fontSize: '18px', fontWeight: 700, color: '#424242', marginBottom: '8px' }}>Bạn chưa có xe nào đang thuê</div>
                    <p style={{ color: '#9e9e9e', fontSize: '14px', maxWidth: '450px', margin: '0 auto 24px' }}>
                      Khám phá Đèo Hải Vân, Bán đảo Sơn Trà hay Bãi biển Mỹ Khê bằng xe máy hôm nay!
                    </p>
                    <Link
                      href="/#danh-sach-xe"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '12px 28px',
                        borderRadius: '14px',
                        background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '14px',
                        textDecoration: 'none',
                        boxShadow: `0 6px 20px ${TEAL}40`,
                      }}
                    >
                      🛵 Thuê Xe Ngay
                    </Link>
                  </div>
                ) : (
                  <div style={{ padding: '20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
                    {activeBookings.map((b: any, idx: number) => {
                      const relatedContract = contracts.find((c: any) => c.booking === b._id || c.booking?._id === b._id);
                      return (
                        <div
                          key={b._id}
                          style={{
                            borderRadius: '16px',
                            border: `1px solid ${TEAL}30`,
                            padding: '20px',
                            background: `linear-gradient(135deg, ${TEAL}08 0%, ${TEAL}03 100%)`,
                            transition: 'all 0.2s ease',
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.boxShadow = `0 8px 25px ${TEAL}15`; }}
                          onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '14px' }}>
                            <div>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '4px 12px',
                                  borderRadius: '20px',
                                  background: `${TEAL}18`,
                                  color: TEAL,
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  marginBottom: '8px',
                                  letterSpacing: '0.5px',
                                }}
                              >
                                #{idx + 1} • ĐANG LƯU HÀNH
                              </span>
                              <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>{b.vehicle?.name || 'Xe Máy'}</h3>
                              <div style={{ fontSize: '13px', color: TEAL, fontWeight: 700, marginTop: '2px' }}>
                                Biển số: {b.vehicle?.licensePlate}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontSize: '11px', color: '#9e9e9e' }}>Mã đặt xe</div>
                              <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '13px', color: '#424242' }}>{b.bookingCode}</div>
                            </div>
                          </div>

                          <div
                            style={{
                              background: '#ffffff',
                              border: '1px solid #e8e8e8',
                              padding: '14px',
                              borderRadius: '12px',
                              fontSize: '13px',
                              marginBottom: '14px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                            }}
                          >
                            <div>📅 <strong>Thời gian:</strong> {new Date(b.startDate).toLocaleDateString('vi-VN')} ➔ {new Date(b.endDate).toLocaleDateString('vi-VN')} ({b.totalDays} ngày)</div>
                            <div>📍 <strong>Điểm nhận:</strong> {b.pickupLocation || 'Tại cửa hàng Hải Châu'}</div>
                            <div>💰 <strong>Tổng chi phí:</strong> <span style={{ color: TEAL, fontWeight: 700 }}>{b.finalPrice?.toLocaleString('vi-VN')} đ</span></div>
                            <div>🔒 <strong>Tiền cọc:</strong> {b.deposit?.toLocaleString('vi-VN')} đ</div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f0f0f0', paddingTop: '14px' }}>
                            <div>
                              <div style={{ fontSize: '11px', color: '#9e9e9e' }}>Hợp đồng:</div>
                              {relatedContract?.customerSignature ? (
                                <span style={{ fontSize: '12px', color: '#10b981', fontWeight: 600 }}>✅ Đã ký điện tử</span>
                              ) : (
                                <span style={{ fontSize: '12px', color: '#f59e0b', fontWeight: 600 }}>⏳ Chưa ký</span>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              {relatedContract && (
                                <button
                                  onClick={() => setContractModal(relatedContract)}
                                  style={{
                                    padding: '6px 14px',
                                    borderRadius: '10px',
                                    border: '1px solid #e0e0e0',
                                    background: '#fff',
                                    color: '#616161',
                                    fontWeight: 600,
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease',
                                  }}
                                >
                                  📄 Xem
                                </button>
                              )}
                              {b.status !== 'cancelled' && b.paymentStatus !== 'fully_paid' && (
                                <button
                                  onClick={() => {
                                    setQrPayMode(b.paymentStatus === 'deposit_paid' ? 'full' : 'deposit');
                                    setQrPayBooking(b);
                                  }}
                                  style={{
                                    padding: '6px 14px',
                                    borderRadius: '10px',
                                    border: 'none',
                                    background: '#059669',
                                    color: '#fff',
                                    fontWeight: 700,
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                  }}
                                >
                                  📱 Thanh toán QR
                                </button>
                              )}
                              {relatedContract && !relatedContract.customerSignature && (
                                <button
                                  onClick={() => setSignModal(relatedContract)}
                                  style={{
                                    padding: '6px 14px',
                                    borderRadius: '10px',
                                    border: 'none',
                                    background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                                    color: '#fff',
                                    fontWeight: 600,
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✍️ Ký Ngay
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent History Table */}
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  border: '1px solid #e0e0e0',
                  overflow: 'hidden',
                }}
              >
                <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>📋 Đơn đặt xe gần đây</h2>
                    <div style={{ fontSize: '12px', color: '#9e9e9e', marginTop: '2px' }}>5 đơn mới nhất</div>
                  </div>
                  <button
                    onClick={() => setActiveMenu('history')}
                    style={{
                      padding: '6px 16px',
                      borderRadius: '10px',
                      border: `1px solid ${TEAL}`,
                      background: 'transparent',
                      color: TEAL,
                      fontWeight: 600,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    Xem tất cả →
                  </button>
                </div>

                {bookings.length === 0 ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: '#9e9e9e' }}>
                    <div style={{ fontSize: '36px', marginBottom: '8px' }}>📅</div>
                    <div>Chưa có lịch sử đặt xe</div>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: '#fafafa' }}>
                          <th style={{ padding: '12px 14px', textAlign: 'center', width: '50px', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>STT</th>
                          <th style={{ padding: '12px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Mã đơn</th>
                          <th style={{ padding: '12px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Xe thuê</th>
                          <th style={{ padding: '12px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Thời gian</th>
                          <th style={{ padding: '12px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Tổng tiền</th>
                          <th style={{ padding: '12px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bookings.slice(0, 5).map((b: any, idx: number) => {
                          const relatedContract = contracts.find((c: any) => c.booking === b._id || c.booking?._id === b._id);
                          const sta = b.status === 'pending' ? getBookingDisplay(b, relatedContract) : (STATUS_LABELS[b.status] || { label: b.status, color: '#757575', bg: '#f5f5f5' });
                          return (
                            <tr key={b._id} style={{ borderBottom: '1px solid #f5f5f5', transition: 'background 0.15s ease' }}
                              onMouseEnter={(e) => { e.currentTarget.style.background = '#fafafa'; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                            >
                              <td style={{ padding: '14px 14px', textAlign: 'center', fontWeight: 700, color: '#757575', fontSize: '13px' }}>{idx + 1}</td>
                              <td style={{ padding: '14px 20px' }}>
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: TEAL, fontSize: '13px' }}>{b.bookingCode}</span>
                              </td>
                              <td style={{ padding: '14px 20px' }}>
                                <div style={{ fontWeight: 600, fontSize: '13px', color: '#424242' }}>{b.vehicle?.name}</div>
                                <div style={{ fontSize: '11px', color: '#9e9e9e' }}>{b.vehicle?.licensePlate}</div>
                              </td>
                              <td style={{ padding: '14px 20px' }}>
                                <div style={{ fontSize: '13px', color: '#616161' }}>{new Date(b.startDate).toLocaleDateString('vi-VN')} ➔ {new Date(b.endDate).toLocaleDateString('vi-VN')}</div>
                                <div style={{ fontSize: '11px', color: '#9e9e9e' }}>{b.totalDays} ngày</div>
                              </td>
                              <td style={{ padding: '14px 20px' }}>
                                <div style={{ fontWeight: 700, fontSize: '13px', color: '#424242' }}>{b.finalPrice?.toLocaleString('vi-VN')} đ</div>
                              </td>
                              <td style={{ padding: '14px 20px' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '4px 12px',
                                    borderRadius: '20px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    background: sta.bg,
                                    color: sta.color,
                                  }}
                                >
                                  {sta.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ========== HISTORY TAB ========== */}
          {activeMenu === 'history' && (
            <div style={{ background: '#fff', borderRadius: 20, border: '1px solid #e0e0e0', overflow: 'hidden' }}>
              <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0' }}><h2 style={{ fontSize: 18, fontWeight: 800, color: '#172033', margin: 0 }}>📋 Toàn Bộ Lịch Sử Thuê Xe</h2><div style={{ fontSize: 12, color: '#9e9e9e', marginTop: 4 }}>Danh sách các lần thuê xe máy tại XTBike</div></div>
              {loadingBookings ? <div style={{ padding: 60, textAlign: 'center', color: '#9e9e9e' }}>Đang tải lịch sử...</div> : bookings.length === 0 ? <div style={{ padding: 60, textAlign: 'center', color: '#9e9e9e' }}>Bạn chưa có đơn thuê xe nào</div> : <div style={{ padding: 12, display: 'grid', gap: 12 }}>
                {bookings.map((b: any, idx: number) => {
                  const relatedContract = contracts.find((c: any) => c.booking === b._id || c.booking?._id === b._id);
                  const sta = getBookingDisplay(b, relatedContract);
                  const image = resolveVehicleImage(b.vehicle);
                  return <div key={b._id} style={{ border: '1px solid #e2e8f0', borderRadius: 16, overflow: 'hidden', background: '#fff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 22px', background: '#f8fafc', borderBottom: '1px solid #eef2f7', fontSize: 13 }}>
                      <strong style={{ fontFamily: 'monospace', color: '#172033' }}>STT #{idx + 1} • {b.bookingCode}</strong>
                      <span style={{ color: '#64748b' }}>
                        ◷ Đặt ngày: {new Date(b.createdAt || b.startDate).toLocaleString('vi-VN')}
                        <b style={{ marginLeft: 14, color: sta.color, background: sta.bg, borderRadius: 20, padding: '6px 14px', fontWeight: 800 }}>
                          {sta.label}
                        </b>
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '170px 1.2fr 1fr 1fr auto', gap: 20, alignItems: 'center', padding: 22 }}>
                      <img src={image} alt={b.vehicle?.name || 'Xe thuê'} onError={handleImageError()} style={{ width: 160, height: 105, objectFit: 'cover', borderRadius: 12, background: '#e2e8f0' }} />
                      <div><div style={{ fontSize: 17, fontWeight: 800, color: '#172033' }}>{b.vehicle?.name}</div><span style={{ display: 'inline-block', marginTop: 7, padding: '4px 10px', borderRadius: 6, color: '#1463ff', background: '#eff6ff', fontSize: 12, fontWeight: 700 }}>{b.vehicle?.licensePlate}</span><div style={{ marginTop: 8, color: '#64748b', fontSize: 13 }}>Thời gian: {new Date(b.startDate).toLocaleDateString('vi-VN')} → {new Date(b.endDate).toLocaleDateString('vi-VN')} ({b.totalDays} ngày)</div></div>
                      <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: 20, fontSize: 13 }}><div style={{ color: '#64748b' }}>Tổng tiền thuê:</div><strong>{(b.finalPrice || b.totalPrice || 0).toLocaleString('vi-VN')} đ</strong><div style={{ color: '#64748b', marginTop: 8 }}>Tiền cọc quy định:</div><strong>{(b.deposit || 0).toLocaleString('vi-VN')} đ</strong></div>
                      <div style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: 20, fontSize: 13 }}><div style={{ color: '#64748b' }}>Tình trạng cọc:</div><strong style={{ color: b.paymentStatus === 'deposit_paid' || b.paymentStatus === 'fully_paid' ? '#059669' : '#d97706' }}>{b.paymentStatus === 'deposit_paid' || b.paymentStatus === 'fully_paid' ? '✓ Đã cọc' : 'Chưa thanh toán'}</strong><div style={{ color: '#64748b', marginTop: 8 }}>Điểm nhận:</div><span>{b.pickupLocation || 'Tại cửa hàng'}</span></div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {b.status !== 'cancelled' && b.paymentStatus !== 'fully_paid' && (
                          <button
                            onClick={() => {
                              setQrPayMode(b.paymentStatus === 'deposit_paid' ? 'full' : 'deposit');
                              setQrPayBooking(b);
                            }}
                            style={{ minWidth: 150, padding: '10px 14px', borderRadius: 10, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          >
                            📱 {b.paymentStatus === 'deposit_paid' ? 'Thanh toán phần còn lại' : 'Thanh toán QR'}
                          </button>
                        )}
                        {relatedContract ? <button onClick={() => setContractModal(relatedContract)} style={{ minWidth: 150, padding: '10px 14px', borderRadius: 10, border: '1px solid #bfdbfe', background: '#fff', color: '#1463ff', fontWeight: 700, cursor: 'pointer' }}>▣ Hợp Đồng Điện Tử</button> : <span style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center' }}>Chưa có hợp đồng</span>}
                        {b.status === 'active' && (!b.returnStatus || b.returnStatus === 'not_returned') && (
                          <button
                            onClick={() => {
                              setCustomerReturnNote('Khách xác nhận trả xe đúng hẹn tại cửa hàng 128 Bạch Đằng');
                              setCustomerReturnOdo(String(b.checkInOdometer ? Number(b.checkInOdometer) + 80 : b.vehicle?.odometer || ''));
                              setReturnModalBooking(b);
                            }}
                            style={{ minWidth: 150, padding: '10px 14px', borderRadius: 10, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          >
                            ↩ Trả xe ngay
                          </button>
                        )}
                        {['active', 'confirmed', 'overdue'].includes(b.status) && (!b.returnStatus || b.returnStatus === 'not_returned') && (
                          b.pendingExtension?.requestedEndDate ? (
                            <div
                              style={{
                                minWidth: 150,
                                padding: '8px 12px',
                                borderRadius: 10,
                                border: '1px solid #fcd34d',
                                background: '#fffbeb',
                                color: '#b45309',
                                fontSize: 12,
                                fontWeight: 700,
                                textAlign: 'center',
                              }}
                            >
                              ⏱ Chờ duyệt gia hạn (+{b.pendingExtension.extraDays} ngày)
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setExtendDays('1');
                                setExtendNote('');
                                setExtendModalBooking(b);
                              }}
                              style={{ minWidth: 150, padding: '10px 14px', borderRadius: 10, border: '1px solid #93c5fd', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, cursor: 'pointer' }}
                            >
                              ⏱ Gia hạn thuê
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Thông tin lịch sử gia hạn nếu có */}
                    {Array.isArray(b.extensions) && b.extensions.filter((ext: any) => ext.status === 'approved').length > 0 && (
                      <div style={{ padding: '10px 22px', background: '#eff6ff', borderTop: '1px solid #dbeafe', fontSize: 12.5, color: '#1e40af', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                        <strong>⏱ Đã gia hạn:</strong>
                        {b.extensions
                          .filter((ext: any) => ext.status === 'approved')
                          .map((ext: any, idx: number) => (
                            <span key={idx} style={{ background: '#fff', border: '1px solid #bfdbfe', padding: '2px 8px', borderRadius: 999, fontWeight: 600 }}>
                              +{ext.extraDays} ngày (đến {new Date(ext.newEndDate).toLocaleDateString('vi-VN')} • +{(ext.extraFee || 0).toLocaleString('vi-VN')}đ)
                            </span>
                          ))}
                      </div>
                    )}

                    {/* Báo giá sửa chữa kỹ thuật nếu có */}
                    {(myRepairsData?.data || []).filter((r: any) => r.bookingCode === b.bookingCode).map((rep: any) => (
                      <div key={rep.id} style={{ padding: '12px 22px', background: '#fff7ed', borderTop: '1px solid #fed7aa', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ fontSize: 13 }}>
                          <strong style={{ color: '#9a3412' }}>Báo giá sửa chữa {rep.code}:</strong> {rep.proposedSolution} • Tổng: <strong>{(rep.totalEstimatedCost || 0).toLocaleString('vi-VN')} đ</strong>
                          <span style={{ marginLeft: 8, fontSize: 12, color: '#64748b' }}>({rep.status === 'waiting_approval' ? 'Chờ bạn xác nhận' : rep.status === 'customer_approved' ? 'Đã đồng ý' : rep.status === 'customer_rejected' ? 'Đã từ chối' : rep.status})</span>
                        </div>
                        {rep.status === 'waiting_approval' && (
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              onClick={() => repairFeedbackMutation.mutate({ id: rep.id, approved: true, note: 'Khách hàng xác nhận đồng ý báo giá qua Portal.' })}
                              style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                            >
                              ✓ Đồng ý sửa chữa
                            </button>
                            <button
                              onClick={() => repairFeedbackMutation.mutate({ id: rep.id, approved: false, note: 'Khách hàng từ chối báo giá.' })}
                              style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #fca5a5', background: '#fff', color: '#dc2626', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </div>
                    ))}

                    {/* Tiến trình đơn hàng chuẩn 4 giai đoạn */}
                    <div style={{ background: '#f8fafc', padding: '10px 22px', borderTop: '1px solid #eef2f7', display: 'flex', gap: '8px', alignItems: 'center', fontSize: '11.5px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, color: '#334155', marginRight: '6px' }}>Tiến trình:</span>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: sta.step >= 1 ? '#dcfce7' : '#f1f5f9', color: sta.step >= 1 ? '#15803d' : '#94a3b8', fontWeight: 600 }}>
                        ✓ 1. Đặt & Cọc xe
                      </span>
                      <span style={{ color: '#cbd5e1' }}>→</span>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: sta.step >= 2 ? '#dcfce7' : sta.step === 1 ? '#fef3c7' : '#f1f5f9', color: sta.step >= 2 ? '#15803d' : sta.step === 1 ? '#b45309' : '#94a3b8', fontWeight: 600 }}>
                        {sta.step >= 2 ? '✓ 2. Lễ tân duyệt & Ký' : '2. Chờ lễ tân duyệt & ký'}
                      </span>
                      <span style={{ color: '#cbd5e1' }}>→</span>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: sta.step >= 3 ? '#dcfce7' : sta.step === 2 ? '#eff6ff' : '#f1f5f9', color: sta.step >= 3 ? '#15803d' : sta.step === 2 ? '#1d4ed8' : '#94a3b8', fontWeight: 600 }}>
                        {sta.step >= 3 ? '✓ 3. Đã giao xe (Ảnh & Ký)' : '3. Giao xe (Ảnh & Ký)'}
                      </span>
                      <span style={{ color: '#cbd5e1' }}>→</span>
                      <span style={{ padding: '2px 8px', borderRadius: '4px', background: sta.step >= 4 ? '#dcfce7' : '#f1f5f9', color: sta.step >= 4 ? '#15803d' : '#94a3b8', fontWeight: 600 }}>
                        {sta.step >= 4 ? '✓ 4. Hoàn tất trả xe' : '4. Trả xe & Hoàn tất'}
                      </span>
                    </div>
                  </div>;
                })}
              </div>}
            </div>
          )}
          {activeMenu === 'history' && false && (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '20px',
                border: '1px solid #e0e0e0',
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0' }}>
                <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>📋 Toàn Bộ Lịch Sử Thuê Xe</h2>
                <div style={{ fontSize: '12px', color: '#9e9e9e', marginTop: '2px' }}>Danh sách các lần thuê xe máy tại XTBike</div>
              </div>

              {loadingBookings ? (
                <div style={{ padding: '60px', textAlign: 'center' }}>
                  <div style={{ width: '40px', height: '40px', border: `3px solid ${TEAL_LIGHT}`, borderTop: `3px solid ${TEAL}`, borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 16px' }} />
                  <div style={{ color: '#9e9e9e' }}>Đang tải lịch sử...</div>
                </div>
              ) : bookings.length === 0 ? (
                <div style={{ padding: '60px', textAlign: 'center', color: '#9e9e9e' }}>
                  <div style={{ fontSize: '48px', marginBottom: '12px' }}>📅</div>
                  <div style={{ fontSize: '16px', fontWeight: 600 }}>Bạn chưa có đơn thuê xe nào</div>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#fafafa' }}>
                        <th style={{ padding: '14px 14px', textAlign: 'center', width: '50px', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>STT</th>
                        <th style={{ padding: '14px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Mã Đơn</th>
                        <th style={{ padding: '14px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Xe Thuê</th>
                        <th style={{ padding: '14px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Thời Gian</th>
                        <th style={{ padding: '14px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Điểm Nhận Xe</th>
                        <th style={{ padding: '14px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Tổng Tiền</th>
                        <th style={{ padding: '14px 20px', textAlign: 'left', fontSize: '12px', fontWeight: 700, color: '#9e9e9e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Trạng Thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bookings.map((b: any, idx: number) => {
                        const sta = STATUS_LABELS[b.status] || { label: b.status, color: '#757575', bg: '#f5f5f5' };
                        return (
                          <tr key={b._id} style={{ borderBottom: '1px solid #f5f5f5' }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = '#fafafa'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                          >
                            <td style={{ padding: '14px 14px', textAlign: 'center', fontWeight: 700, color: '#757575', fontSize: '13px' }}>{idx + 1}</td>
                            <td style={{ padding: '14px 20px' }}>
                              <span style={{ fontFamily: 'monospace', fontWeight: 700, color: TEAL }}>{b.bookingCode}</span>
                            </td>
                            <td style={{ padding: '14px 20px' }}>
                              <div style={{ fontWeight: 600, color: '#424242' }}>{b.vehicle?.name}</div>
                              <div style={{ fontSize: '11px', color: TEAL }}>{b.vehicle?.licensePlate}</div>
                            </td>
                            <td style={{ padding: '14px 20px' }}>
                              <div style={{ fontSize: '13px' }}>{new Date(b.startDate).toLocaleDateString('vi-VN')} ➔ {new Date(b.endDate).toLocaleDateString('vi-VN')}</div>
                              <div style={{ fontSize: '11px', color: '#9e9e9e' }}>{b.totalDays} ngày</div>
                            </td>
                            <td style={{ padding: '14px 20px' }}>
                              <div style={{ fontSize: '13px' }}>📍 {b.pickupLocation}</div>
                            </td>
                            <td style={{ padding: '14px 20px' }}>
                              <div style={{ fontWeight: 700 }}>{b.finalPrice?.toLocaleString('vi-VN')} đ</div>
                            </td>
                            <td style={{ padding: '14px 20px' }}>
                              <span style={{ display: 'inline-block', padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 700, background: sta.bg, color: sta.color }}>{sta.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ========== CONTRACTS ========== */}
          {activeMenu === 'contracts' && (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '20px',
                border: '1px solid #e0e0e0',
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>📄 Hợp Đồng Thuê Xe</h2>
                  <div style={{ fontSize: '12px', color: '#9e9e9e', marginTop: '2px' }}>Hợp đồng điện tử pháp lý</div>
                </div>
              </div>

              {contracts.length === 0 ? (
                <div style={{ padding: '60px', textAlign: 'center', color: '#9e9e9e' }}>
                  <div style={{ fontSize: '48px', marginBottom: '12px' }}>📄</div>
                  <div style={{ fontSize: '16px', fontWeight: 600 }}>Chưa có hợp đồng nào</div>
                </div>
              ) : (
                <div style={{ padding: '20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px' }}>
                  {contracts.map((c: any, idx: number) => (
                    <div
                      key={c._id}
                      style={{
                        borderRadius: '16px',
                        border: '1px solid #e8e8e8',
                        padding: '20px',
                        transition: 'all 0.2s ease',
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 4px 20px rgba(0,0,0,0.08)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: TEAL }}>STT #{idx + 1} • #{c.contractCode || c.contractNumber}</span>
                        {c.customerSignature ? (
                          <span style={{ padding: '3px 10px', borderRadius: '20px', background: '#d1fae5', color: '#059669', fontSize: '11px', fontWeight: 700 }}>✅ Đã ký</span>
                        ) : (
                          <span style={{ padding: '3px 10px', borderRadius: '20px', background: '#fef3c7', color: '#d97706', fontSize: '11px', fontWeight: 700 }}>⏳ Chưa ký</span>
                        )}
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#424242', marginBottom: '6px' }}>{c.vehicleInfo?.name}</div>
                      <div style={{ fontSize: '12px', color: '#9e9e9e', marginBottom: '4px' }}>Biển số: {c.vehicleInfo?.licensePlate}</div>
                      <div style={{ fontSize: '12px', color: '#9e9e9e', marginBottom: '12px' }}>
                        {new Date(c.startDate).toLocaleDateString('vi-VN')} ➔ {new Date(c.endDate).toLocaleDateString('vi-VN')} ({c.rentalDays} ngày)
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: TEAL, marginBottom: '14px' }}>{c.totalPayable?.toLocaleString('vi-VN')} đ</div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          onClick={() => setContractModal(c)}
                          style={{ flex: 1, padding: '8px', borderRadius: '10px', border: '1px solid #e0e0e0', background: '#fff', color: '#616161', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}
                        >
                          📄 Xem chi tiết
                        </button>
                        {!c.customerSignature && (
                          <button
                            onClick={() => setSignModal(c)}
                            style={{ flex: 1, padding: '8px', borderRadius: '10px', border: 'none', background: `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`, color: '#fff', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}
                          >
                            ✍️ Ký ngay
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========== PROFILE ========== */}
          {activeMenu === 'profile' && (
            <div style={{ width: '100%' }}>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  border: '1px solid #e0e0e0',
                  overflow: 'hidden',
                }}
              >
                {/* Profile header */}
                <div
                  style={{
                    padding: '24px 32px',
                    background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '20px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <label
                      title="Nhấn để tải hoặc đổi ảnh đại diện cá nhân"
                      style={{
                        position: 'relative',
                        width: '78px',
                        height: '78px',
                        borderRadius: '50%',
                        background: 'rgba(255,255,255,0.25)',
                        border: '3px solid rgba(255,255,255,0.55)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 900,
                        fontSize: '28px',
                        cursor: uploadingAvatar ? 'wait' : 'pointer',
                        overflow: 'visible',
                        flexShrink: 0,
                      }}
                    >
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingAvatar}
                        onChange={e => handleAvatarUpload(e.target.files?.[0])}
                        style={{ display: 'none' }}
                      />
                      {user?.avatar ? (
                        <img
                          src={user.avatar.startsWith('data:') ? user.avatar : resolveMediaUrl(user.avatar, PHOTO_IMAGE_FALLBACK)}
                          alt={user?.fullName || 'Avatar'}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', display: 'block' }}
                        />
                      ) : (
                        <span>{user?.fullName?.charAt(0)?.toUpperCase() || 'K'}</span>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          right: '-2px',
                          bottom: '-2px',
                          width: '26px',
                          height: '26px',
                          borderRadius: '50%',
                          background: '#ffffff',
                          color: '#0f172a',
                          border: '2px solid #2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                        }}
                      >
                        📷
                      </span>
                    </label>
                    <div>
                      <div style={{ fontSize: '22px', fontWeight: 800 }}>{user?.fullName || 'Khách hàng'}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9, marginTop: '4px' }}>⭐ Thành viên VIP • Khách hàng thân thiết · Nhấn vào ảnh đại diện để thay đổi</div>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    padding: '26px 30px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
                    gap: '24px',
                    alignItems: 'start',
                  }}
                >
                  {/* LEFT COLUMN: ACCOUNT INFO & VERIFICATION STATUS */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>👤 Thông tin tài khoản</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                      {[
                        { label: 'Họ và tên', value: user?.fullName || 'Chưa cập nhật' },
                        { label: 'Số điện thoại', value: user?.phone || 'Chưa cập nhật' },
                        { label: 'Email', value: user?.email || 'Chưa cập nhật' },
                        {
                          label: 'Trạng thái hồ sơ định danh',
                          value: isProfileVerified ? 'Đã xác minh đầy đủ' : 'Chưa hoàn thiện',
                          highlight: isProfileVerified ? '#059669' : '#d97706',
                        },
                      ].map((field, i) => (
                        <div key={i}>
                          <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{field.label}</div>
                          <div
                            style={{
                              padding: '11px 14px',
                              borderRadius: '11px',
                              border: '1px solid #e2e8f0',
                              background: '#f8fafc',
                              fontSize: '13.5px',
                              fontWeight: 700,
                              color: field.highlight || '#1e293b',
                              wordBreak: 'break-word',
                            }}
                          >
                            {field.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#64748b', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                        Địa chỉ liên hệ
                      </label>
                      <input
                        type="text"
                        value={profileAddress}
                        onChange={e => setProfileAddress(e.target.value)}
                        placeholder="Nhập địa chỉ hiện tại của bạn (VD: Quận Hải Châu, TP. Đà Nẵng)"
                        style={{
                          width: '100%',
                          padding: '11px 14px',
                          borderRadius: '11px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          fontSize: '14px',
                          fontWeight: 500,
                          color: '#0f172a',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    {isProfileVerified ? (
                      <div
                        style={{
                          background: '#ecfdf5',
                          padding: '14px 16px',
                          borderRadius: '14px',
                          border: '1px solid #6ee7b7',
                          fontSize: '13px',
                          color: '#065f46',
                          fontWeight: 600,
                          lineHeight: 1.5,
                        }}
                      >
                        ✅ Tài khoản đã được xác minh danh tính đầy đủ — Đủ điều kiện thuê xe nhanh mà không cần nhập lại giấy tờ.
                      </div>
                    ) : (
                      <div
                        style={{
                          background: '#fffbeb',
                          padding: '14px 16px',
                          borderRadius: '14px',
                          border: '1px solid #fcd34d',
                          fontSize: '13px',
                          color: '#92400e',
                          fontWeight: 600,
                          lineHeight: 1.5,
                        }}
                      >
                        ⚠️ Hồ sơ định danh chưa đầy đủ — Vui lòng nhập số {isProfilePassport ? 'Hộ chiếu & IDP' : 'CCCD & GPLX'} và tải đủ 4 ảnh rõ nét ở khung bên phải rồi nhấn &quot;Cập nhật hồ sơ &amp; Lưu giấy tờ&quot;.
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN: IDENTITY DOCUMENTS & IMAGES */}
                  <div style={{ padding: '20px', borderRadius: '16px', border: '1px solid #dbe3ef', background: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>🪪 Thông tin &amp; Hình ảnh Giấy tờ thuê xe *</div>
                        <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px' }}>
                          Bắt buộc nhập đúng số CCCD/GPLX (hoặc Hộ chiếu/IDP) và tải đủ 4 ảnh rõ nét để cập nhật hồ sơ.
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileDocType('cccd');
                            setProfileCccd(prev => sanitizeCccdInput(prev));
                            setProfileLicense(prev => sanitizeGplxInput(prev));
                          }}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: !isProfilePassport ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            background: !isProfilePassport ? '#eff6ff' : '#ffffff',
                            color: !isProfilePassport ? '#1d4ed8' : '#475569',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          🇻🇳 CCCD &amp; GPLX VN
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileDocType('passport');
                            setProfileCccd(prev => sanitizePassportInput(prev));
                            setProfileLicense(prev => sanitizeIdpInput(prev));
                          }}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: isProfilePassport ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                            background: isProfilePassport ? '#f5f3ff' : '#ffffff',
                            color: isProfilePassport ? '#6d28d9' : '#475569',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          🌍 Hộ chiếu &amp; IDP 1968
                        </button>
                      </div>
                    </div>

                    {/* CCCD/Passport + GPLX/IDP + Class Inputs */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 140px', gap: '12px', marginBottom: '14px' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#334155' }}>
                            {isProfilePassport ? 'Số Hộ chiếu (Passport) *' : 'Số CCCD (12 số) *'}
                          </label>
                          <span style={{ fontSize: '11.5px', fontWeight: 700, color: (!isProfilePassport ? profileCccd.length === CCCD_LENGTH : !validatePassport(profileCccd, true)) ? '#059669' : '#d97706' }}>
                            {isProfilePassport ? `${profileCccd.length}/6-9` : `${profileCccd.length}/${CCCD_LENGTH}`}
                            {(!isProfilePassport ? profileCccd.length === CCCD_LENGTH : !validatePassport(profileCccd, true)) ? ' ✓' : ''}
                          </span>
                        </div>
                        <input
                          type={isProfilePassport ? 'text' : 'tel'}
                          inputMode={isProfilePassport ? 'text' : 'numeric'}
                          maxLength={isProfilePassport ? 9 : CCCD_LENGTH}
                          value={profileCccd}
                          onChange={e => setProfileCccd(isProfilePassport ? sanitizePassportInput(e.target.value) : sanitizeCccdInput(e.target.value))}
                          placeholder={isProfilePassport ? 'VD: P12345678' : 'VD: 048200001234'}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: '#0f172a',
                          }}
                        />
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#334155' }}>
                            {isProfilePassport ? 'Số Bằng lái Quốc tế (IDP) *' : 'Số GPLX (12 số) *'}
                          </label>
                          <span style={{ fontSize: '11.5px', fontWeight: 700, color: (!isProfilePassport ? profileLicense.length === GPLX_LENGTH : !validateIdp(profileLicense, true)) ? '#059669' : '#d97706' }}>
                            {isProfilePassport ? `${profileLicense.length}/6-15` : `${profileLicense.length}/${GPLX_LENGTH}`}
                            {(!isProfilePassport ? profileLicense.length === GPLX_LENGTH : !validateIdp(profileLicense, true)) ? ' ✓' : ''}
                          </span>
                        </div>
                        <input
                          type={isProfilePassport ? 'text' : 'tel'}
                          inputMode={isProfilePassport ? 'text' : 'numeric'}
                          maxLength={isProfilePassport ? 15 : GPLX_LENGTH}
                          value={profileLicense}
                          onChange={e => setProfileLicense(isProfilePassport ? sanitizeIdpInput(e.target.value) : sanitizeGplxInput(e.target.value))}
                          placeholder={isProfilePassport ? 'VD: IDP-480912' : 'VD: 480123456789'}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: '#0f172a',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Hạng bằng *</label>
                        <select
                          value={profileLicenseClass}
                          onChange={e => setProfileLicenseClass(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: '#0f172a',
                          }}
                        >
                          <option value="A1">Hạng A1</option>
                          <option value="A2">Hạng A2</option>
                          <option value="B1">Hạng B1</option>
                          <option value="B2">Hạng B2</option>
                          {isProfilePassport && <option value="IDP-A">IDP Hạng A</option>}
                        </select>
                      </div>
                    </div>

                    {isProfilePassport && (
                      <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Quốc tịch</label>
                          <input
                            type="text"
                            value={profileNationality}
                            onChange={e => setProfileNationality(e.target.value)}
                            placeholder="VD: Australia, USA..."
                            style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '13.5px' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Khách sạn / Homestay lưu trú *</label>
                          <input
                            type="text"
                            value={profileHotelAddress}
                            onChange={e => setProfileHotelAddress(e.target.value)}
                            placeholder="VD: Sala Danang Beach Hotel..."
                            style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '13.5px' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>Liên hệ khẩn cấp (WhatsApp/Email) *</label>
                          <input
                            type="text"
                            value={profileEmergencyContact}
                            onChange={e => setProfileEmergencyContact(e.target.value)}
                            placeholder="VD: +61 412 345 678..."
                            style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '13.5px' }}
                          />
                        </div>
                      </div>
                    )}

                    {/* 4 Mandatory Image Upload Cards */}
                    <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0f172a', marginBottom: '10px' }}>
                      Hình ảnh giấy tờ bắt buộc (4 ảnh rõ nét) *
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                      {[
                        ['cccdFrontImage', isProfilePassport ? 'Trang thông tin Hộ chiếu' : 'CCCD mặt trước'],
                        ['cccdBackImage', isProfilePassport ? 'Trang Visa / Nhập cảnh VN' : 'CCCD mặt sau'],
                        ['drivingLicenseFrontImage', isProfilePassport ? 'Mặt trước Bằng lái IDP' : 'GPLX mặt trước'],
                        ['drivingLicenseBackImage', isProfilePassport ? 'Mặt sau IDP / Bằng gốc' : 'GPLX mặt sau'],
                      ].map(([field, label]) => {
                        const rawVal = documentImages[field];
                        const previewSrc = rawVal
                          ? (rawVal.startsWith('data:') ? rawVal : resolveMediaUrl(rawVal, PHOTO_IMAGE_FALLBACK))
                          : '';
                        return (
                          <label
                            key={field}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'center',
                              alignItems: 'center',
                              border: previewSrc ? '1.5px solid #10b981' : '1.5px dashed #cbd5e1',
                              borderRadius: '12px',
                              padding: previewSrc ? '10px' : '18px 12px',
                              background: previewSrc ? '#f0fdf4' : '#ffffff',
                              cursor: 'pointer',
                              minHeight: '135px',
                            }}
                          >
                            <input
                              type="file"
                              accept="image/*"
                              onChange={e => handleDocumentFile(field, e.target.files?.[0])}
                              style={{ display: 'none' }}
                            />
                            {previewSrc ? (
                              <div style={{ width: '100%' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#065f46' }}>✓ {label}</span>
                                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: '6px' }}>Đổi ảnh</span>
                                </div>
                                <img
                                  src={previewSrc}
                                  alt={label}
                                  onError={handleImageError(PHOTO_IMAGE_FALLBACK)}
                                  style={{ display: 'block', width: '100%', height: '105px', objectFit: 'cover', borderRadius: '8px' }}
                                />
                              </div>
                            ) : (
                              <div style={{ textAlign: 'center' }}>
                                <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: '#e0e7ff', color: '#2563eb', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', fontWeight: 800, marginBottom: '6px' }}>
                                  +
                                </div>
                                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b' }}>{label} *</div>
                                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>Nhấn để chọn ảnh rõ nét (JPG, PNG)</div>
                              </div>
                            )}
                          </label>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '18px' }}>
                      <button
                        type="button"
                        onClick={saveDocuments}
                        disabled={savingDocuments}
                        style={{ padding: '11px 22px', border: 'none', borderRadius: '10px', background: TEAL, color: '#fff', fontSize: '13.5px', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {savingDocuments ? 'Đang cập nhật hồ sơ...' : 'Cập nhật hồ sơ & Lưu giấy tờ'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========== FEEDBACK / TICKETS ========== */}
          {activeMenu === 'feedback' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#1a1a1a', margin: 0 }}>💬 Phiếu Hỗ Trợ & Phản Hồi</h2>
                  <div style={{ fontSize: '13px', color: '#9e9e9e' }}>Đội cứu hộ lưu động Hải Châu phục vụ 24/7 tại Đà Nẵng</div>
                </div>
                <button
                  onClick={() => setRescueModal(true)}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 14px rgba(239, 68, 68, 0.3)',
                  }}
                >
                  🆘 Gửi Yêu Cầu Mới
                </button>
              </div>

              {tickets.length === 0 ? (
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: '20px',
                    border: '1px solid #e0e0e0',
                    padding: '60px 20px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '52px', marginBottom: '16px' }}>🛡️</div>
                  <div style={{ fontSize: '18px', fontWeight: 700, color: '#424242', marginBottom: '8px' }}>Chưa có yêu cầu hỗ trợ nào</div>
                  <p style={{ color: '#9e9e9e', fontSize: '14px', maxWidth: '460px', margin: '0 auto' }}>
                    Nếu gặp sự cố trên đường, hãy gửi yêu cầu để đội cứu hộ đến hỗ trợ ngay.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
                  {tickets.map((t: any, idx: number) => {
                    const hasStaffReply = t.hasUnreadStaffMessage;
                    return (
                      <div
                        key={t._id}
                        style={{
                          background: hasStaffReply ? '#f0fdfa' : '#ffffff',
                          borderRadius: '16px',
                          border: hasStaffReply ? `2px solid ${TEAL}` : '1px solid #e8e8e8',
                          padding: '20px',
                          transition: 'all 0.2s ease',
                          boxShadow: hasStaffReply ? `0 4px 16px ${TEAL}25` : 'none',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 4px 20px rgba(0,0,0,0.08)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.boxShadow = hasStaffReply ? `0 4px 16px ${TEAL}25` : 'none'; }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '10px' }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, color: TEAL, fontSize: '12px' }}>STT #{idx + 1} • #{t._id?.slice(-6).toUpperCase()}</span>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            {hasStaffReply && (
                              <span
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '20px',
                                  fontSize: '11px',
                                  fontWeight: 800,
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  border: '1px solid #fca5a5',
                                  animation: 'pulse 1.5s infinite',
                                }}
                              >
                                🔴 Có phản hồi mới!
                              </span>
                            )}
                            <span
                              style={{
                                padding: '3px 10px',
                                borderRadius: '20px',
                                fontSize: '11px',
                                fontWeight: 700,
                                background: t.status === 'resolved' ? '#d1fae5' : t.status === 'in_progress' ? '#dbeafe' : '#fef3c7',
                                color: t.status === 'resolved' ? '#059669' : t.status === 'in_progress' ? '#2563eb' : '#d97706',
                              }}
                            >
                              {t.status === 'in_progress' ? 'Đang xử lý' : t.status === 'resolved' ? 'Đã xử lý' : 'Chờ tiếp nhận'}
                            </span>
                          </div>
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 700, color: '#424242', marginBottom: '6px' }}>{t.subject}</div>
                        <p style={{ fontSize: '13px', color: '#757575', marginBottom: '14px', lineHeight: 1.6 }}>
                          {t.description}
                        </p>
                        <div style={{ borderTop: '1px solid #f0f0f0', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ fontSize: '11px', color: '#9e9e9e' }}>
                            {new Date(t.createdAt).toLocaleString('vi-VN')}
                          </div>
                          <button
                            onClick={() => handleOpenPortalTicket(t)}
                            style={{
                              padding: '6px 14px',
                              borderRadius: '10px',
                              border: hasStaffReply ? 'none' : `1px solid ${TEAL}`,
                              background: hasStaffReply ? `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})` : 'transparent',
                              color: hasStaffReply ? '#ffffff' : TEAL,
                              fontWeight: 700,
                              fontSize: '12px',
                              cursor: 'pointer',
                              boxShadow: hasStaffReply ? `0 2px 8px ${TEAL}50` : 'none',
                            }}
                          >
                            {hasStaffReply ? `⚡ Xem Phản Hồi Mới (${t.messages?.length || 0})` : `💬 Trò chuyện (${t.messages?.length || 0})`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========== WALLET ========== */}
          {activeMenu === 'wallet' && (
            <div style={{ maxWidth: '720px' }}>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  border: '1px solid #e0e0e0',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    padding: '32px',
                    background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                    color: '#ffffff',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '14px', opacity: 0.85, marginBottom: '8px' }}>Số dư ví</div>
                  <div style={{ fontSize: '36px', fontWeight: 900, marginBottom: '4px' }}>0 đ</div>
                  <div style={{ fontSize: '12px', opacity: 0.7 }}>Điểm tích lũy: 250 điểm ⭐</div>
                </div>
                <div style={{ padding: '28px 32px', textAlign: 'center' }}>
                  <div style={{ fontSize: '48px', marginBottom: '16px' }}>💳</div>
                  <div style={{ fontSize: '16px', fontWeight: 600, color: '#424242', marginBottom: '8px' }}>Chức năng ví đang phát triển</div>
                  <p style={{ color: '#9e9e9e', fontSize: '13px' }}>Sắp ra mắt: Nạp ví, thanh toán không tiền mặt, hoàn tiền tự động.</p>
                </div>
              </div>
            </div>
          )}

          {/* ========== NOTIFICATIONS ========== */}
          {activeMenu === 'notifications' && <NotificationsPanel />}
          {activeMenu === 'notifications' && false && (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '20px',
                border: '1px solid #e0e0e0',
                padding: '60px 20px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '52px', marginBottom: '16px' }}>🔔</div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#424242', marginBottom: '8px' }}>Không có thông báo mới</div>
              <p style={{ color: '#9e9e9e', fontSize: '14px' }}>Bạn sẽ nhận thông báo khi có cập nhật về đơn thuê xe hoặc khuyến mãi mới.</p>
            </div>
          )}

          {/* ========== FAVORITES ========== */}
          {activeMenu === 'favorites' && (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '20px',
                border: '1px solid #e0e0e0',
                padding: '60px 20px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '52px', marginBottom: '16px' }}>❤️</div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#424242', marginBottom: '8px' }}>
                {favoriteIds.length > 0 ? `Bạn đang có ${favoriteIds.length} xe trong danh sách yêu thích` : 'Chưa có xe yêu thích'}
              </div>
              <p style={{ color: '#9e9e9e', fontSize: '14px', marginBottom: '24px' }}>
                {favoriteIds.length > 0
                  ? 'Bấm nút dưới đây để xem lại dàn xe đã lưu và đặt thuê nhanh chóng.'
                  : 'Đánh dấu xe yêu thích trên trang chủ để dễ dàng tìm lại khi cần thuê.'}
              </p>
              <Link
                href="/#danh-sach-xe"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px 28px',
                  borderRadius: '14px',
                  background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_DARK} 100%)`,
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '14px',
                  textDecoration: 'none',
                }}
              >
                {favoriteIds.length > 0 ? '🛵 Xem & Đặt Xe Ngay' : '🛵 Xem Dàn Xe'}
              </Link>
            </div>
          )}

          {/* ========== PROMOTIONS ========== */}
          {activeMenu === 'promotions' && (
            <div>
              {loadingPromos ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>Đang tải danh sách mã khuyến mãi...</div>
              ) : publicPromotions.length === 0 ? (
                <div style={{ padding: '48px 24px', textAlign: 'center', background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', color: '#64748b' }}>
                  Hiện chưa có chương trình khuyến mãi nào đang mở.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
                  {publicPromotions.map((promo: any, i: number) => {
                    const gradients = [
                      'linear-gradient(135deg, #2563eb, #4f46e5)',
                      `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`,
                      'linear-gradient(135deg, #ea580c, #dc2626)',
                      'linear-gradient(135deg, #0f766e, #0369a1)',
                    ];
                    const bg = gradients[i % gradients.length];
                    const discountText = promo.discountType === 'fixed'
                      ? `Giảm ${Number(promo.discountValue || 0).toLocaleString('vi-VN')} đ`
                      : `Giảm ${promo.discountValue}%${promo.maxDiscount > 0 ? ` (tối đa ${Number(promo.maxDiscount).toLocaleString('vi-VN')} đ)` : ''}`;
                    const used = Number(promo.usedCount || 0);
                    const limit = Number(promo.usageLimit || 0);
                    const isExhausted = Boolean(promo.isExhausted || (limit > 0 && used >= limit));
                    const condText = [
                      promo.rentalType === 'monthly' ? 'Áp dụng gói tháng' : promo.rentalType === 'daily' ? 'Áp dụng gói ngày' : 'Mọi gói thuê',
                      promo.minOrderAmount > 0 ? `Đơn từ ${Number(promo.minOrderAmount).toLocaleString('vi-VN')} đ` : null,
                      limit > 0 ? (isExhausted ? `Đã hết lượt (${used}/${limit} vé)` : `Đã dùng ${used}/${limit} vé`) : null,
                      promo.endDate ? `HSD: ${new Date(promo.endDate).toLocaleDateString('vi-VN')}` : null,
                    ].filter(Boolean).join(' • ');
                    return (
                      <div
                        key={promo._id || i}
                        style={{
                          borderRadius: '20px',
                          overflow: 'hidden',
                          boxShadow: '0 8px 28px rgba(15,23,42,0.08)',
                          border: isExhausted ? '1px solid #fecaca' : '1px solid #e2e8f0',
                          background: '#ffffff',
                          display: 'flex',
                          flexDirection: 'column',
                          opacity: isExhausted ? 0.72 : 1,
                        }}
                      >
                        <div style={{ padding: '24px 24px 20px', background: isExhausted ? 'linear-gradient(135deg, #64748b, #475569)' : bg, color: '#fff', flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                            <div style={{ display: 'inline-block', padding: '4px 10px', borderRadius: '999px', background: 'rgba(255,255,255,0.22)', fontSize: '11.5px', fontWeight: 700 }}>
                              {discountText}
                            </div>
                            {limit > 0 && (
                              <span style={{ padding: '4px 10px', borderRadius: '999px', background: isExhausted ? '#dc2626' : 'rgba(15,23,42,0.25)', fontSize: '11px', fontWeight: 800 }}>
                                {isExhausted ? `Hết lượt (${used}/${limit})` : `Đã dùng ${used}/${limit} vé`}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '18px', fontWeight: 800, marginBottom: '6px' }}>{promo.title}</div>
                          <div style={{ fontSize: '13px', opacity: 0.92, marginBottom: '14px', lineHeight: 1.45 }}>
                            {promo.description || 'Ưu đãi đặc biệt từ hệ thống cho thuê xe máy XTBike.'}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <div
                              style={{
                                display: 'inline-block',
                                padding: '6px 14px',
                                borderRadius: '10px',
                                background: 'rgba(255,255,255,0.22)',
                                fontFamily: 'monospace',
                                fontWeight: 800,
                                fontSize: '14px',
                                letterSpacing: '1px',
                              }}
                            >
                              {promo.code}
                            </div>
                            <span style={{ fontSize: '11.5px', opacity: 0.9 }}>{condText}</span>
                          </div>
                        </div>
                        <div style={{ padding: '14px 20px', background: '#fff', display: 'flex', gap: '10px' }}>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(promo.code);
                              toast.success(`Đã sao chép mã ${promo.code}!`);
                            }}
                            style={{
                              flex: 1,
                              padding: '10px',
                              borderRadius: '10px',
                              border: '1px solid #cbd5e1',
                              background: '#f8fafc',
                              color: '#334155',
                              fontWeight: 700,
                              fontSize: '13px',
                              cursor: 'pointer',
                            }}
                          >
                            Sao chép mã
                          </button>
                          <button
                            type="button"
                            disabled={isExhausted}
                            onClick={() => {
                              if (isExhausted) return;
                              try { localStorage.setItem('xtbike_selected_coupon', promo.code); } catch {}
                              toast.success(`Đã chọn mã ${promo.code}. Hãy chọn xe để áp dụng!`);
                              router.push('/');
                            }}
                            style={{
                              flex: 1.3,
                              padding: '10px',
                              borderRadius: '10px',
                              border: 'none',
                              background: isExhausted ? '#cbd5e1' : TEAL,
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '13px',
                              cursor: isExhausted ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {isExhausted ? 'Đã hết lượt sử dụng' : 'Áp dụng đặt xe →'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>
      </main>

      {/* ==================== MODALS ==================== */}

      {/* MODAL: RESCUE REQUEST */}
      {rescueModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
            padding: '20px',
          }}
          onClick={() => setRescueModal(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: '24px',
              maxWidth: '520px',
              width: '100%',
              overflow: 'hidden',
              boxShadow: '0 25px 60px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '17px', fontWeight: 800, color: '#ef4444' }}>🆘 Yêu Cầu Cứu Hộ Gấp</div>
              <button onClick={() => setRescueModal(false)} style={{ background: 'none', border: 'none', color: '#9e9e9e', fontSize: '20px', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleRescueSubmit} style={{ padding: '24px' }}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#424242', marginBottom: '8px' }}>Vấn đề gặp phải *</label>
                <select
                  value={rescueSubject}
                  onChange={e => setRescueSubject(e.target.value)}
                  style={{ width: '100%', padding: '12px 16px', borderRadius: '12px', border: '1px solid #e0e0e0', fontSize: '14px', color: '#424242', background: '#fafafa', outline: 'none' }}
                >
                  <option value="Xe bị thủng lốp / cán đinh">Xe bị thủng lốp / cán đinh</option>
                  <option value="Xe bị chết máy giữa đường">Xe bị chết máy giữa đường</option>
                  <option value="Hết xăng cần tiếp nhiên liệu">Hết xăng cần tiếp nhiên liệu</option>
                  <option value="Sự cố gãy gương / đứt dây phanh">Sự cố gãy gương / đứt dây phanh</option>
                  <option value="Yêu cầu đổi xe khác khẩn cấp">Yêu cầu đổi xe khác khẩn cấp</option>
                </select>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#424242', marginBottom: '8px' }}>Vị trí hiện tại của bạn *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Ghi rõ số nhà, tên đường, hoặc địa danh gần nhất..."
                  value={rescueDescription}
                  onChange={e => setRescueDescription(e.target.value)}
                  style={{ width: '100%', padding: '12px 16px', borderRadius: '12px', border: '1px solid #e0e0e0', fontSize: '14px', background: '#fafafa', resize: 'vertical', outline: 'none' }}
                />
              </div>

              <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', padding: '12px 16px', borderRadius: '12px', fontSize: '13px', color: '#ea580c', marginBottom: '20px' }}>
                📞 Hotline: <strong>0905.888.999</strong> (24/7)
              </div>

              <div style={{ display: 'flex', gap: '12px' }}>
                <button type="button" onClick={() => setRescueModal(false)} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid #e0e0e0', background: '#fff', color: '#616161', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>Hủy</button>
                <button type="submit" disabled={rescueMutation.isPending} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: '#fff', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}>
                  {rescueMutation.isPending ? 'Đang gửi...' : 'Gửi Yêu Cầu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW FULL CONTRACT */}
      {contractModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
            padding: '20px',
          }}
          onClick={() => setContractModal(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: '24px',
              maxWidth: '800px',
              width: '100%',
              maxHeight: '90vh',
              overflow: 'auto',
              boxShadow: '0 25px 60px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
              <div style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a' }}>📄 Hợp Đồng #{contractModal.contractCode || contractModal.contractNumber}</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => window.print()} style={{ padding: '6px 14px', borderRadius: '10px', border: '1px solid #e0e0e0', background: '#fff', color: '#616161', fontWeight: 600, fontSize: '12px', cursor: 'pointer' }}>🖨️ In</button>
                <button onClick={() => setContractModal(null)} style={{ background: 'none', border: 'none', color: '#9e9e9e', fontSize: '20px', cursor: 'pointer' }}>✕</button>
              </div>
            </div>

            <div style={{ padding: '20px 24px', background: '#f8fafc' }}>
              <StandardRentalContractDocument
                mode="populated"
                data={mapContractToStandardData(contractModal, undefined, user)}
                compact
                customerSignatureSlot={
                  contractModal.customerSignature ? (
                    <div>
                      <img src={contractModal.customerSignature} alt="Customer signature" style={{ height: '60px', margin: '0 auto', display: 'block', objectFit: 'contain' }} />
                      <div style={{ fontSize: '11px', color: '#10b981', fontWeight: 700, marginTop: '4px' }}>✓ Đã ký số điện tử Bên B</div>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setContractModal(null); setSignModal(contractModal); }}
                      style={{ padding: '8px 20px', borderRadius: '12px', border: 'none', background: `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`, color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer', marginTop: '8px' }}
                    >
                      ✍️ Ký Ngay
                    </button>
                  )
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DIGITAL SIGN CANVAS */}
      {signModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
            padding: '20px',
          }}
          onClick={() => setSignModal(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: '24px',
              maxWidth: '540px',
              width: '100%',
              overflow: 'hidden',
              boxShadow: '0 25px 60px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '17px', fontWeight: 800, color: '#1a1a1a' }}>✍️ Ký Hợp Đồng #{signModal.contractNumber}</div>
              <button onClick={() => setSignModal(null)} style={{ background: 'none', border: 'none', color: '#9e9e9e', fontSize: '20px', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleSignSubmit} style={{ padding: '24px' }}>
              <div style={{ fontSize: '13px', color: '#757575', marginBottom: '16px', lineHeight: 1.6 }}>
                Tôi cam kết đã nhận xe trong tình trạng an toàn và đồng ý với các điều khoản thuê xe của XTBike.
              </div>

              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: '#424242' }}>Vẽ chữ ký của bạn *</label>
                  <button type="button" onClick={clearCanvas} style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '12px', cursor: 'pointer', fontWeight: 600 }}>
                    Xóa ký lại
                  </button>
                </div>

                <div style={{ border: `2px dashed ${TEAL}50`, borderRadius: '14px', background: '#fafafa', overflow: 'hidden' }}>
                  <canvas
                    ref={canvasRef}
                    width={480}
                    height={150}
                    style={{ width: '100%', height: '150px', cursor: 'crosshair', display: 'block' }}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={() => setIsDrawing(false)}
                    onMouseLeave={() => setIsDrawing(false)}
                  />
                </div>
                <div style={{ fontSize: '11px', color: '#9e9e9e', marginTop: '6px' }}>
                  Ký bằng chuột hoặc chạm cảm ứng ngón tay trên điện thoại
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px' }}>
                <button type="button" onClick={() => setSignModal(null)} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid #e0e0e0', background: '#fff', color: '#616161', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>Hủy</button>
                <button type="submit" disabled={signMutation.isPending} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`, color: '#fff', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}>
                  {signMutation.isPending ? 'Đang lưu...' : 'Xác Nhận Ký'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CHAT WITH SUPPORT */}
      {selectedTicket && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
            padding: '16px',
          }}
          onClick={() => setSelectedTicket(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: '24px',
              maxWidth: '620px',
              width: '100%',
              height: '75vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 25px 60px rgba(0,0,0,0.25)',
            }}
          >
            {/* Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#1a1a1a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  💬 {selectedTicket.subject}
                </div>
                <div style={{ fontSize: '12px', color: '#71717a', marginTop: '2px' }}>
                  Khách hàng: <strong style={{ color: '#09090b' }}>{user?.fullName || 'Khách hàng'}</strong> • Mã sự cố: #{selectedTicket._id?.slice(-6).toUpperCase()}
                </div>
              </div>
              <button
                onClick={() => setSelectedTicket(null)}
                style={{ background: 'none', border: 'none', color: '#9e9e9e', fontSize: '22px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            {/* Messages Thread */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {selectedTicket.messages?.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#94a3b8', padding: '40px 20px', fontSize: '13px' }}>
                  Chưa có trao đổi nào. Hãy nhập tin nhắn hoặc chụp ảnh sự cố xe gửi cho đội cứu hộ.
                </div>
              ) : (
                selectedTicket.messages?.map((msg: any, idx: number) => {
                  const isMe = msg.sender?._id === user?._id || msg.sender?.role === 'customer' || !msg.sender?.role;
                  const senderName = isMe
                    ? (user?.fullName || 'Bạn (Khách hàng)')
                    : (msg.sender?.fullName || 'Đội cứu hộ Hải Châu');
                  const senderRole = isMe
                    ? 'Khách hàng'
                    : (msg.sender?.role === 'admin' ? 'Quản lý' : msg.sender?.role === 'owner' ? 'Chủ cửa hàng' : 'Nhân viên cứu hộ');

                  return (
                    <div
                      key={idx}
                      style={{
                        alignSelf: isMe ? 'flex-end' : 'flex-start',
                        maxWidth: '82%',
                        background: isMe ? `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})` : '#ffffff',
                        border: isMe ? 'none' : '1px solid #e2e8f0',
                        padding: '10px 14px',
                        borderRadius: isMe ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                        fontSize: '13px',
                        color: isMe ? '#ffffff' : '#0f172a',
                        boxShadow: isMe ? `0 2px 10px ${TEAL}30` : '0 2px 4px rgba(0,0,0,0.04)',
                      }}
                    >
                      {/* Tên khách hàng / người gửi rõ ràng */}
                      <div
                        style={{
                          fontSize: '11px',
                          marginBottom: '4px',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          color: isMe ? 'rgba(255,255,255,0.9)' : '#0284c7',
                        }}
                      >
                        <span>{isMe ? '👤' : '🛠️'} {senderName}</span>
                        <span
                          style={{
                            fontSize: '9px',
                            padding: '1px 6px',
                            borderRadius: '6px',
                            background: isMe ? 'rgba(255,255,255,0.2)' : '#e0f2fe',
                            color: isMe ? '#ffffff' : '#0369a1',
                            fontWeight: 600,
                          }}
                        >
                          {senderRole}
                        </span>
                      </div>

                      {/* Text content */}
                      {msg.content && (
                        <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45 }}>
                          {msg.content}
                        </div>
                      )}

                      {/* Attachments (Ảnh xe, sự cố) */}
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          {msg.attachments.map((imgUrl: string, aIdx: number) => {
                            const resolvedAtt = resolveMediaUrl(imgUrl, PHOTO_IMAGE_FALLBACK);
                            return (
                              <img
                                key={aIdx}
                                src={resolvedAtt}
                                alt="Ảnh sự cố"
                                onError={handleImageError(PHOTO_IMAGE_FALLBACK)}
                                onClick={() => setChatLightboxImage(resolvedAtt)}
                                style={{
                                  width: '180px',
                                  height: '130px',
                                  borderRadius: '8px',
                                  objectFit: 'cover',
                                  cursor: 'zoom-in',
                                  border: isMe ? '2px solid rgba(255,255,255,0.3)' : '1px solid #cbd5e1',
                                }}
                              />
                            );
                          })}
                        </div>
                      )}

                      <div style={{ fontSize: '9px', opacity: 0.7, marginTop: '4px', textAlign: 'right' }}>
                        {new Date(msg.createdAt || Date.now()).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={portalChatBottomRef} />
            </div>

            {/* Image Preview before sending */}
            {chatAttachedImage && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 16px', background: '#ecfdf5', borderTop: '1px solid #d1fae5' }}>
                <img src={chatAttachedImage} alt="Ảnh chụp sự cố" style={{ width: '48px', height: '48px', objectFit: 'cover', borderRadius: '6px' }} />
                <span style={{ fontSize: '12px', color: '#047857', flex: 1, fontWeight: 600 }}>Ảnh chụp sự cố sẵn sàng gửi</span>
                <button
                  type="button"
                  onClick={() => setChatAttachedImage(null)}
                  style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: '22px', height: '22px', cursor: 'pointer', fontSize: '12px', lineHeight: '22px' }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Hidden Inputs for Camera and File selection */}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={chatCameraInputRef}
              style={{ display: 'none' }}
              onChange={handleChatImageFileChange}
            />
            <input
              type="file"
              accept="image/*"
              ref={chatFileInputRef}
              style={{ display: 'none' }}
              onChange={handleChatImageFileChange}
            />

            {/* Chat Input & Action Buttons */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if ((!replyMessage.trim() && !chatAttachedImage) || !selectedTicket) return;
                replyMutation.mutate({
                  id: selectedTicket._id,
                  content: replyMessage.trim(),
                  attachments: chatAttachedImage ? [chatAttachedImage] : []
                });
              }}
              style={{ padding: '12px 16px', borderTop: '1px solid #f0f0f0', display: 'flex', flexDirection: 'column', gap: '8px' }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="Nhập nội dung tin nhắn gửi cứu hộ..."
                  style={{ flex: 1, padding: '10px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '14px', outline: 'none' }}
                  value={replyMessage}
                  onChange={e => setReplyMessage(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={replyMutation.isPending || (!replyMessage.trim() && !chatAttachedImage)}
                  style={{
                    padding: '10px 22px',
                    borderRadius: '12px',
                    border: 'none',
                    background: `linear-gradient(135deg, ${TEAL}, ${TEAL_DARK})`,
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  {replyMutation.isPending ? 'Đang gửi...' : 'Gửi'}
                </button>
              </div>

              {/* Action Buttons: Chụp hình, Chọn ảnh, Gửi định vị GPS */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => chatCameraInputRef.current?.click()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#334155',
                    cursor: 'pointer',
                  }}
                >
                  📷 Chụp hình xe
                </button>
                <button
                  type="button"
                  onClick={() => chatFileInputRef.current?.click()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#334155',
                    cursor: 'pointer',
                  }}
                >
                  🖼️ Tải ảnh từ máy
                </button>
                <button
                  type="button"
                  onClick={handleChatGetLocation}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#334155',
                    cursor: 'pointer',
                  }}
                >
                  📍 Gửi định vị GPS
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIETQR PAYMENT WITH 30S EXPIRY */}
      {qrPayBooking && (() => {
        const fullAmount = Number(qrPayBooking.finalPrice || qrPayBooking.totalPrice || 0);
        const depositAmount = Number(qrPayBooking.deposit || 0);
        const remainingAfterDeposit = Math.max(0, fullAmount - depositAmount);
        const isDepositPaid = qrPayBooking.paymentStatus === 'deposit_paid';
        const payAmount = isDepositPaid
          ? (remainingAfterDeposit > 0 ? remainingAfterDeposit : fullAmount)
          : (qrPayMode === 'full' ? fullAmount : depositAmount);

        return (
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
            onClick={() => setQrPayBooking(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#ffffff',
                borderRadius: '20px',
                padding: '24px',
                maxWidth: '520px',
                width: '100%',
                maxHeight: '92vh',
                overflowY: 'auto',
                boxShadow: '0 24px 60px rgba(0,0,0,0.24)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                    📱 Quét Mã VietQR Thanh Toán
                  </h3>
                  <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px' }}>
                    Đơn <strong>{qrPayBooking.bookingCode}</strong> • {qrPayBooking.vehicle?.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQrPayBooking(null)}
                  style={{ border: 'none', background: 'none', fontSize: '20px', color: '#64748b', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              {!isDepositPaid && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '14px' }}>
                  <button
                    type="button"
                    onClick={() => setQrPayMode('full')}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: qrPayMode === 'full' ? '2px solid #059669' : '1px solid #cbd5e1',
                      background: qrPayMode === 'full' ? '#ecfdf5' : '#ffffff',
                      color: qrPayMode === 'full' ? '#047857' : '#475569',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 700 }}>Thanh toán trọn gói</div>
                    <div style={{ fontSize: '16px', fontWeight: 900, color: '#059669', marginTop: '2px' }}>
                      {fullAmount.toLocaleString('vi-VN')} đ
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrPayMode('deposit')}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: qrPayMode === 'deposit' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      background: qrPayMode === 'deposit' ? '#eff6ff' : '#ffffff',
                      color: qrPayMode === 'deposit' ? '#1d4ed8' : '#475569',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 700 }}>Đặt cọc giữ xe</div>
                    <div style={{ fontSize: '16px', fontWeight: 900, color: '#2563eb', marginTop: '2px' }}>
                      {depositAmount.toLocaleString('vi-VN')} đ
                    </div>
                  </button>
                </div>
              )}

              <VietQrPaymentBox
                bookingId={qrPayBooking._id}
                bookingCode={qrPayBooking.bookingCode}
                amount={payAmount}
                type={isDepositPaid || qrPayMode === 'full' ? 'rental_fee' : 'deposit'}
                accentColor={qrPayMode === 'full' ? '#059669' : '#2563eb'}
                qrSize={230}
                confirmLabel={`Tôi Đã Chuyển Khoản ${payAmount.toLocaleString('vi-VN')} đ`}
                confirmLoading={qrPayLoading}
                onConfirmPayment={handlePortalQrPaymentConfirm}
              />
            </div>
          </div>
        );
      })()}

      {/* Customer Return Modal */}
      {returnModalBooking && (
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
          onClick={() => setReturnModalBooking(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              customerReturnMutation.mutate({
                id: returnModalBooking._id,
                note: customerReturnNote,
                checkOutOdometer: customerReturnOdo ? Number(customerReturnOdo) : undefined,
              });
            }}
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '24px',
              maxWidth: '480px',
              width: '100%',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
              Xác nhận trả xe cho cửa hàng
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#475569' }}>
              Đơn <strong>{returnModalBooking.bookingCode}</strong> • Xe{' '}
              <strong>{returnModalBooking.vehicle?.name}</strong> ({returnModalBooking.vehicle?.licensePlate})
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Số ODO hiện tại (km)
                </label>
                <input
                  type="number"
                  value={customerReturnOdo}
                  onChange={(e) => setCustomerReturnOdo(e.target.value)}
                  placeholder="Nhập số km trên đồng hồ"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Ghi chú tình trạng xe khi trả
                </label>
                <textarea
                  rows={3}
                  value={customerReturnNote}
                  onChange={(e) => setCustomerReturnNote(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '13px', fontFamily: 'inherit' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setReturnModalBooking(null)}
                style={{ padding: '9px 16px', borderRadius: '9px', border: '1px solid #e2e8f0', background: '#fff', fontWeight: 700, cursor: 'pointer' }}
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={customerReturnMutation.isPending}
                style={{ padding: '9px 18px', borderRadius: '9px', border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
              >
                {customerReturnMutation.isPending ? 'Đang gửi...' : 'Xác nhận trả xe'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Gia Hạn Thuê Xe */}
      {extendModalBooking && (() => {
        const currentEnd = new Date(extendModalBooking.endDate);
        const safeDays = Math.min(60, Math.max(1, Number(extendDays) || 1));
        const previewEnd = new Date(currentEnd.getTime() + safeDays * 86400000);
        const dailyRate = Number(extendModalBooking.pricePerDay || extendModalBooking.vehicle?.pricePerDay || 0);
        const estimatedExtraFee = safeDays * dailyRate;
        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15,23,42,0.58)',
              zIndex: 1200,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
            onClick={() => setExtendModalBooking(null)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                extendRequestMutation.mutate({
                  id: extendModalBooking._id,
                  extraDays: safeDays,
                  note: extendNote,
                });
              }}
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                padding: '24px',
                width: '100%',
                maxWidth: '480px',
                boxShadow: '0 24px 60px rgba(15,23,42,0.22)',
              }}
            >
              <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                ⏱ Yêu cầu gia hạn thuê xe
              </h3>
              <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#475569' }}>
                Đơn <strong>{extendModalBooking.bookingCode}</strong> • Xe{' '}
                <strong>{extendModalBooking.vehicle?.name}</strong> ({extendModalBooking.vehicle?.licensePlate})
              </p>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Chọn số ngày muốn thuê thêm *
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  {[1, 2, 3, 5, 7].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setExtendDays(String(d))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '8px',
                        border: Number(extendDays) === d ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        background: Number(extendDays) === d ? '#eff6ff' : '#ffffff',
                        color: Number(extendDays) === d ? '#1d4ed8' : '#334155',
                        fontSize: '12.5px',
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
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box' }}
                />
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  marginBottom: '14px',
                  fontSize: '13px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Ngày trả hiện tại:</span>
                  <strong>{currentEnd.toLocaleDateString('vi-VN')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Ngày trả mới dự kiến:</span>
                  <strong style={{ color: '#1d4ed8' }}>{previewEnd.toLocaleDateString('vi-VN')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px dashed #cbd5e1' }}>
                  <span style={{ color: '#64748b' }}>Phí phát sinh ({safeDays} ngày × {dailyRate.toLocaleString('vi-VN')}đ):</span>
                  <strong style={{ color: '#dc2626', fontSize: '14.5px' }}>+{estimatedExtraFee.toLocaleString('vi-VN')}đ</strong>
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Ghi chú cho cửa hàng (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={extendNote}
                  onChange={(e) => setExtendNote(e.target.value)}
                  placeholder="VD: Mình muốn đi thêm 2 ngày nữa, sẽ thanh toán khi trả xe..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setExtendModalBooking(null)}
                  style={{ padding: '9px 16px', borderRadius: '9px', border: '1px solid #e2e8f0', background: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={extendRequestMutation.isPending}
                  style={{ padding: '9px 18px', borderRadius: '9px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  {extendRequestMutation.isPending ? 'Đang gửi...' : 'Gửi yêu cầu gia hạn'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Lightbox Modal for Customer Portal */}
      {chatLightboxImage && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setChatLightboxImage(null)}
        >
          <div style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
            <img src={resolveMediaUrl(chatLightboxImage, PHOTO_IMAGE_FALLBACK)} alt="Ảnh phóng to" onError={handleImageError(PHOTO_IMAGE_FALLBACK)} style={{ width: '100%', maxHeight: '85vh', objectFit: 'contain', borderRadius: '12px' }} />
            <button
              onClick={() => setChatLightboxImage(null)}
              style={{
                position: 'absolute',
                top: '-15px',
                right: '-15px',
                background: '#ffffff',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                fontSize: '18px',
                fontWeight: 'bold',
                cursor: 'pointer',
                boxShadow: '0 2px 10px rgba(0,0,0,0.3)',
              }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Spin animation for loading */}
      <style jsx>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
