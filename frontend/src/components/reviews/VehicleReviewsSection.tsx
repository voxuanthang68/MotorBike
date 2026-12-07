'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import { MessageCircle, Star, Trash2 } from 'lucide-react';

interface ReviewItem {
  _id: string;
  customer?: string;
  customerName: string;
  vehicleName?: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface Props {
  vehicleId?: string;
  vehicleName?: string;
  onBookNow?: () => void;
  onReviewChanged?: () => void;
  showPromoCard?: boolean;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Rất tệ',
  2: 'Chưa hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Tuyệt vời',
};

const AVATAR_STYLES = [
  { bg: '#dbeafe', color: '#1d4ed8' },
  { bg: '#fee2e2', color: '#b91c1c' },
  { bg: '#e0e7ff', color: '#4338ca' },
  { bg: '#dcfce7', color: '#15803d' },
  { bg: '#fef3c7', color: '#b45309' },
];

export default function VehicleReviewsSection({
  vehicleId,
  vehicleName,
  onBookNow,
  onReviewChanged,
  showPromoCard = false,
}: Props) {
  const router = useRouter();
  const { user } = useAuthStore();
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [showForm, setShowForm] = useState(false);

  // Form states
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (vehicleId) params.vehicleId = vehicleId;
      if (vehicleName) params.vehicleName = vehicleName;
      const res = await api.get('/reviews', { params });
      let list: ReviewItem[] = Array.isArray(res.data?.data) ? res.data.data : [];
      // If this specific bike has no reviews yet, load general store reviews so customers still see feedback
      if (list.length === 0 && (vehicleId || vehicleName)) {
        const allRes = await api.get('/reviews');
        list = Array.isArray(allRes.data?.data) ? allRes.data.data : [];
      }
      setReviews(list);
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, [vehicleId, vehicleName]);

  const avgRating = reviews.length > 0
    ? (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
    : '5.0';

  const handleOpenForm = () => {
    if (!user) {
      toast.error('Vui lòng đăng nhập tài khoản để gửi đánh giá.');
      router.push('/login');
      return;
    }
    setShowForm(prev => !prev);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error('Vui lòng đăng nhập để gửi đánh giá.');
      router.push('/login');
      return;
    }
    if (comment.trim().length < 5) {
      toast.error('Vui lòng nhập nội dung đánh giá tối thiểu 5 ký tự.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/reviews', {
        vehicleId,
        vehicleName,
        rating,
        comment: comment.trim(),
      });
      if (res.data?.data) {
        setReviews(prev => [res.data.data, ...prev]);
      } else {
        await loadReviews();
      }
      setComment('');
      setRating(5);
      setShowForm(false);
      onReviewChanged?.();
      toast.success('Cảm ơn bạn đã gửi đánh giá!');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể gửi đánh giá lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa đánh giá này?')) return;
    try {
      await api.delete(`/reviews/${id}`);
      setReviews(prev => prev.filter(r => r._id !== id));
      onReviewChanged?.();
      toast.success('Đã xóa đánh giá.');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể xóa đánh giá.');
    }
  };

  const displayedReviews = showAll ? reviews : reviews.slice(0, 3);

  return (
    <div style={{ paddingTop: '18px', borderTop: '1px solid #f1f5f9' }}>
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <MessageCircle size={18} color="#2563eb" />
          <span style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>Đánh giá từ khách hàng</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 9px', borderRadius: '999px', background: '#fefce8', border: '1px solid #fde047', fontSize: '12px', fontWeight: 800, color: '#a16207' }}>
            ★ {avgRating} ({reviews.length} đánh giá)
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={handleOpenForm}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #2563eb',
              background: showForm ? '#2563eb' : '#eff6ff',
              color: showForm ? '#ffffff' : '#1d4ed8',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {showForm ? 'Đóng biểu mẫu' : '✍️ Viết đánh giá'}
          </button>

          {reviews.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll(prev => !prev)}
              style={{ background: 'transparent', border: 'none', color: '#2563eb', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}
            >
              {showAll ? 'Thu gọn ↑' : `Xem tất cả (${reviews.length}) →`}
            </button>
          )}
        </div>
      </div>

      {/* Interactive Review Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          style={{
            background: '#f8fafc',
            border: '1.5px solid #bfdbfe',
            borderRadius: '12px',
            padding: '14px 16px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
            <div style={{ fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>
              Đánh giá của bạn {vehicleName ? `về ${vehicleName}` : ''}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              {[1, 2, 3, 4, 5].map(star => {
                const active = star <= (hoverRating || rating);
                return (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(star)}
                    style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer', display: 'flex' }}
                    title={`${star} sao`}
                  >
                    <Star
                      size={22}
                      fill={active ? '#eab308' : 'none'}
                      color={active ? '#eab308' : '#cbd5e1'}
                    />
                  </button>
                );
              })}
              <span style={{ marginLeft: '6px', fontSize: '12px', fontWeight: 700, color: '#b45309' }}>
                {RATING_LABELS[hoverRating || rating]}
              </span>
            </div>
          </div>

          <textarea
            rows={3}
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder="Chia sẻ trải nghiệm thực tế về chất lượng xe, thủ tục giao nhận, thái độ nhân viên..."
            maxLength={600}
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '13px',
              color: '#0f172a',
              outline: 'none',
              boxSizing: 'border-box',
              resize: 'vertical',
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
            <span style={{ fontSize: '11.5px', color: '#64748b' }}>
              Đăng dưới tên: <strong>{user?.fullName || 'Khách hàng'}</strong> ({comment.length}/600)
            </span>
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '7px 16px',
                borderRadius: '8px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
            </button>
          </div>
        </form>
      )}

      {/* Reviews Grid */}
      {loading ? (
        <div style={{ fontSize: '12.5px', color: '#64748b', padding: '12px 0' }}>Đang tải đánh giá...</div>
      ) : reviews.length === 0 ? (
        <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '12px', padding: '18px', textAlign: 'center', fontSize: '13px', color: '#64748b' }}>
          Chưa có đánh giá nào cho dòng xe này. Hãy là người đầu tiên chia sẻ trải nghiệm của bạn!
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: showPromoCard && !showAll ? 'repeat(auto-fit, minmax(200px, 1fr))' : 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: '14px',
          }}
        >
          {displayedReviews.map((rev, index) => {
            const avatar = AVATAR_STYLES[index % AVATAR_STYLES.length];
            const canDelete =
              user &&
              (['owner', 'admin'].includes(user.role) ||
                (rev.customer && String(rev.customer) === String(user._id)));
            return (
              <div
                key={rev._id}
                style={{
                  background: '#f8fafc',
                  padding: '14px',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '50%',
                          background: avatar.bg,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          color: avatar.color,
                          fontSize: '13px',
                          flexShrink: 0,
                        }}
                      >
                        {(rev.customerName || 'K').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{rev.customerName}</div>
                        <div style={{ fontSize: '11.5px', color: '#eab308' }}>
                          {'★'.repeat(Math.max(1, Math.min(5, Math.round(rev.rating))))}
                          {'☆'.repeat(Math.max(0, 5 - Math.round(rev.rating)))}
                          <span style={{ color: '#0f172a', fontWeight: 700, marginLeft: '4px' }}>
                            {Number(rev.rating).toFixed(1)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(rev._id)}
                        title="Xóa đánh giá"
                        style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>

                  <p style={{ fontSize: '12.5px', color: '#334155', margin: '0 0 8px', lineHeight: 1.5, fontStyle: 'italic' }}>
                    &ldquo;{rev.comment}&rdquo;
                  </p>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: '#94a3b8' }}>
                  <span>{rev.createdAt ? new Date(rev.createdAt).toLocaleDateString('vi-VN') : ''}</span>
                  {rev.vehicleName && <span style={{ fontWeight: 600, color: '#64748b' }}>{rev.vehicleName}</span>}
                </div>
              </div>
            );
          })}

          {showPromoCard && onBookNow && (
            <div
              style={{
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 60%, #3b82f6 100%)',
                padding: '14px',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 800, fontStyle: 'italic' }}>
                  Thuê xe Moto tại Đà Nẵng
                </div>
                <div style={{ fontSize: '11.5px', opacity: 0.9, marginTop: '3px' }}>
                  Khám phá thành phố biển cùng XTMotoBike!
                </div>
              </div>
              <button
                type="button"
                onClick={onBookNow}
                style={{
                  background: '#ffffff',
                  color: '#1d4ed8',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  alignSelf: 'flex-start',
                  marginTop: '10px',
                }}
              >
                Khám phá ngay &rarr;
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
