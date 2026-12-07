'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import { Tag, Plus, Edit3, Trash2, CheckCircle2, PauseCircle, Copy, X } from 'lucide-react';

const cleanNumericField = (raw: string, maxDigits: number) => {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, maxDigits);
  if (!digits) return '';
  if (digits.length > 1) return digits.replace(/^0+/, '') || '0';
  return digits;
};

interface PromotionRecord {
  _id: string;
  code: string;
  title: string;
  description?: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxDiscount: number;
  minOrderAmount: number;
  rentalType: 'all' | 'daily' | 'monthly';
  usageLimit: number;
  usedCount: number;
  startDate?: string;
  endDate?: string | null;
  isActive: boolean;
}

const RENTAL_TYPE_LABELS: Record<string, string> = {
  all: 'Tất cả gói thuê',
  daily: 'Chỉ thuê theo ngày',
  monthly: 'Chỉ thuê theo tháng',
};

export default function PromotionsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const canEdit = user?.role === 'owner' || user?.role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PromotionRecord | null>(null);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState<string>('10');
  const [maxDiscount, setMaxDiscount] = useState<string>('200000');
  const [minOrderAmount, setMinOrderAmount] = useState<string>('');
  const [rentalType, setRentalType] = useState<'all' | 'daily' | 'monthly'>('all');
  const [usageLimit, setUsageLimit] = useState<string>('');
  const [endDate, setEndDate] = useState('');
  const [isActive, setIsActive] = useState(true);

  const { data: promotions = [], isLoading } = useQuery<PromotionRecord[]>({
    queryKey: ['dashboard-promotions'],
    queryFn: async () => {
      const res = await api.get('/promotions');
      return Array.isArray(res.data?.data) ? res.data.data : [];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      if (editing) {
        return api.put(`/promotions/${editing._id}`, payload);
      }
      return api.post('/promotions', payload);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['dashboard-promotions'] });
      toast.success(res.data?.message || 'Đã lưu mã khuyến mãi!');
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Không thể lưu mã khuyến mãi.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (p: PromotionRecord) => api.put(`/promotions/${p._id}`, { isActive: !p.isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard-promotions'] });
      toast.success('Đã cập nhật trạng thái mã khuyến mãi!');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Cập nhật thất bại.'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/promotions/${id}`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['dashboard-promotions'] });
      toast.success(res.data?.message || 'Đã xóa mã khuyến mãi.');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Xóa thất bại.'),
  });

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setTitle('');
    setDescription('');
    setDiscountType('percent');
    setDiscountValue('10');
    setMaxDiscount('200000');
    setMinOrderAmount('');
    setRentalType('all');
    setUsageLimit('');
    setEndDate('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (p: PromotionRecord) => {
    setEditing(p);
    setCode(p.code);
    setTitle(p.title);
    setDescription(p.description || '');
    setDiscountType(p.discountType);
    setDiscountValue(String(p.discountValue ?? ''));
    setMaxDiscount(p.maxDiscount ? String(p.maxDiscount) : '');
    setMinOrderAmount(p.minOrderAmount ? String(p.minOrderAmount) : '');
    setRentalType(p.rentalType || 'all');
    setUsageLimit(p.usageLimit ? String(p.usageLimit) : '');
    setEndDate(p.endDate ? new Date(p.endDate).toISOString().slice(0, 10) : '');
    setIsActive(p.isActive);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      toast.error('Mã khuyến mãi phải có ít nhất 3 ký tự (chữ in hoa/số).');
      return;
    }
    if (!title.trim()) {
      toast.error('Vui lòng nhập tên chương trình khuyến mãi.');
      return;
    }
    const discountNum = Number(discountValue) || 0;
    const maxDiscountNum = Number(maxDiscount) || 0;
    const minOrderNum = Number(minOrderAmount) || 0;
    const usageLimitNum = Number(usageLimit) || 0;

    if (discountNum <= 0) {
      toast.error('Mức giảm giá phải lớn hơn 0.');
      return;
    }
    if (discountType === 'percent' && discountNum > 90) {
      toast.error('Mức giảm theo phần trăm tối đa 90%.');
      return;
    }

    saveMutation.mutate({
      code: cleanCode,
      title: title.trim(),
      description: description.trim(),
      discountType,
      discountValue: discountNum,
      maxDiscount: discountType === 'percent' ? maxDiscountNum : 0,
      minOrderAmount: minOrderNum,
      rentalType,
      usageLimit: usageLimitNum,
      endDate: endDate || null,
      isActive,
    });
  };

  const activeCount = promotions.filter(p => p.isActive).length;
  const totalUsed = promotions.reduce((s, p) => s + (p.usedCount || 0), 0);

  return (
    <div className="page-container">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title">🎁 Quản Lý Khuyến Mãi &amp; Mã Giảm Giá</h1>
          <p className="page-subtitle">
            Tạo mã ưu đãi hiển thị trực tiếp trên cổng khách hàng và trong bước đặt xe
          </p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary" onClick={openCreate} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={16} />
            <span>Tạo mã khuyến mãi mới</span>
          </button>
        )}
      </div>

      {/* KPI Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, marginBottom: 22 }}>
        <div className="glass-card" style={{ padding: 18 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>Tổng chương trình</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#0f172a', marginTop: 4 }}>{promotions.length}</div>
        </div>
        <div className="glass-card" style={{ padding: 18 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>Đang mở cho khách dùng</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#10b981', marginTop: 4 }}>{activeCount}</div>
        </div>
        <div className="glass-card" style={{ padding: 18 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>Tổng lượt khách đã áp dụng</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: '#2563eb', marginTop: 4 }}>{totalUsed}</div>
        </div>
      </div>

      {/* Promotions Grid */}
      <div className="glass-card" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>Đang tải danh sách mã khuyến mãi...</div>
        ) : promotions.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
            Chưa có mã khuyến mãi nào. Hãy bấm <strong>Tạo mã khuyến mãi mới</strong> để phát hành ưu đãi cho khách hàng.
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã ưu đãi</th>
                <th>Chương trình &amp; Mô tả</th>
                <th>Mức giảm</th>
                <th>Điều kiện áp dụng</th>
                <th>Lượt dùng / Hạn</th>
                <th>Trạng thái</th>
                {canEdit && <th style={{ textAlign: 'right' }}>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {promotions.map((p) => (
                <tr key={p._id}>
                  <td>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#eff6ff', border: '1px dashed #3b82f6', color: '#1d4ed8', padding: '5px 10px', borderRadius: 8, fontFamily: 'monospace', fontWeight: 800, fontSize: 13 }}>
                      <Tag size={13} />
                      <span>{p.code}</span>
                      <button
                        type="button"
                        title="Sao chép mã"
                        onClick={() => {
                          navigator.clipboard?.writeText(p.code);
                          toast.success(`Đã sao chép mã ${p.code}`);
                        }}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#2563eb', padding: 0, display: 'inline-flex' }}
                      >
                        <Copy size={12} />
                      </button>
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13.5 }}>{p.title}</div>
                    {p.description && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{p.description}</div>}
                  </td>
                  <td>
                    <div style={{ fontWeight: 800, color: '#ea580c', fontSize: 14 }}>
                      {p.discountType === 'fixed'
                        ? `-${p.discountValue.toLocaleString('vi-VN')} đ`
                        : `-${p.discountValue}%`}
                    </div>
                    {p.discountType === 'percent' && p.maxDiscount > 0 && (
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>Tối đa {p.maxDiscount.toLocaleString('vi-VN')} đ</div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
                      {RENTAL_TYPE_LABELS[p.rentalType] || 'Tất cả gói thuê'}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>
                      {p.minOrderAmount > 0 ? `Đơn từ ${p.minOrderAmount.toLocaleString('vi-VN')} đ` : 'Không yêu cầu tối thiểu'}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: p.usageLimit > 0 && (p.usedCount || 0) >= p.usageLimit ? '#dc2626' : '#0f172a' }}>
                      {p.usedCount || 0} / {p.usageLimit > 0 ? `${p.usageLimit} vé đã dùng` : '∞ (Vô hạn)'}
                    </div>
                    {p.usageLimit > 0 && (p.usedCount || 0) >= p.usageLimit ? (
                      <div style={{ fontSize: 11, fontWeight: 800, color: '#dc2626', marginTop: 2 }}>
                        Đã hết lượt sử dụng
                      </div>
                    ) : (
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>
                        {p.endDate ? `Hết hạn: ${new Date(p.endDate).toLocaleDateString('vi-VN')}` : 'Không giới hạn ngày'}
                      </div>
                    )}
                  </td>
                  <td>
                    {p.usageLimit > 0 && (p.usedCount || 0) >= p.usageLimit ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#fee2e2', color: '#dc2626', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
                        Hết lượt
                      </span>
                    ) : p.isActive ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#dcfce7', color: '#15803d', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                        <CheckCircle2 size={13} /> Đang bật
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#f1f5f9', color: '#64748b', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                        <PauseCircle size={13} /> Đang tắt
                      </span>
                    )}
                  </td>
                  {canEdit && (
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => toggleMutation.mutate(p)}
                          style={{ padding: '6px 10px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#ffffff', fontSize: 12, fontWeight: 700, cursor: 'pointer', color: p.isActive ? '#b45309' : '#15803d' }}
                        >
                          {p.isActive ? 'Tạm tắt' : 'Bật lại'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          style={{ padding: '6px 9px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer', color: '#2563eb' }}
                          title="Chỉnh sửa"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Xóa mã khuyến mãi ${p.code}?`)) deleteMutation.mutate(p._id);
                          }}
                          style={{ padding: '6px 9px', borderRadius: 7, border: '1px solid #fecaca', background: '#fef2f2', cursor: 'pointer', color: '#dc2626' }}
                          title="Xóa mã"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.68)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: 16 }}
        >
          <form
            onSubmit={handleSubmit}
            onClick={e => e.stopPropagation()}
            style={{ background: '#ffffff', borderRadius: 18, padding: 24, maxWidth: 580, width: '100%', maxHeight: '92vh', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#0f172a' }}>
                {editing ? `Chỉnh sửa mã ${editing.code}` : 'Tạo mã khuyến mãi mới'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} style={{ border: 'none', background: '#f1f5f9', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Mã khuyến mãi *</label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    placeholder="VD: HE2026"
                    value={code}
                    onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    className="form-input"
                    style={{ fontFamily: 'monospace', fontWeight: 800 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Tên chương trình *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Ưu đãi hè Đà Nẵng giảm 15%"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    className="form-input"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Mô tả ngắn cho khách hàng</label>
                <input
                  type="text"
                  placeholder="VD: Áp dụng cho tất cả xe tay ga và xe số đặt online"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="form-input"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Kiểu giảm *</label>
                  <select value={discountType} onChange={e => setDiscountType(e.target.value as 'percent' | 'fixed')} className="form-input">
                    <option value="percent">Theo phần trăm (%)</option>
                    <option value="fixed">Giảm tiền mặt (VNĐ)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    {discountType === 'percent' ? 'Mức giảm (%) *' : 'Số tiền giảm (đ) *'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder={discountType === 'percent' ? '15' : '50000'}
                    value={discountValue}
                    onChange={e => setDiscountValue(cleanNumericField(e.target.value, discountType === 'percent' ? 2 : 9))}
                    className="form-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Giảm tối đa (đ)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={discountType === 'fixed'}
                    placeholder="0 = không giới hạn"
                    value={discountType === 'fixed' ? '' : maxDiscount}
                    onChange={e => setMaxDiscount(cleanNumericField(e.target.value, 9))}
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Áp dụng cho gói thuê</label>
                  <select value={rentalType} onChange={e => setRentalType(e.target.value as any)} className="form-input">
                    <option value="all">Tất cả gói thuê (Ngày &amp; Tháng)</option>
                    <option value="daily">Chỉ gói thuê theo ngày</option>
                    <option value="monthly">Chỉ gói thuê theo tháng</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Đơn tối thiểu (đ)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0 = không yêu cầu"
                    value={minOrderAmount}
                    onChange={e => setMinOrderAmount(cleanNumericField(e.target.value, 9))}
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Giới hạn lượt dùng (0 = vô hạn)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={usageLimit}
                    onChange={e => setUsageLimit(cleanNumericField(e.target.value, 6))}
                    className="form-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Ngày hết hạn (tùy chọn)</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                    className="form-input"
                  />
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', marginTop: 4 }}>
                <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} />
                <span>Kích hoạt ngay để hiển thị cho khách hàng áp dụng khi đặt xe</span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Hủy</button>
              <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Phát hành mã khuyến mãi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
