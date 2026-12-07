'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { handleImageError, resolveMediaUrl, resolveVehicleImage } from '@/lib/media';
import { sanitizeIntegerInput } from '@/lib/phone';
import RentalWizard from '@/components/booking/RentalWizard';
import VehicleReviewsSection from '@/components/reviews/VehicleReviewsSection';
import {
  Search,
  SlidersHorizontal,
  RotateCcw,
  Tag,
  Home,
  LayoutGrid,
  List,
  CheckCircle2,
  Gauge,
  Calendar,
  ShieldCheck,
  Phone,
  X,
  Bike,
  ArrowUpDown,
  ArrowLeft,
} from 'lucide-react';

interface PricingVehicle {
  id: string;
  name: string;
  brand: string;
  model?: string;
  year: number;
  type: 'scooter' | 'manual' | 'clutch' | 'electric';
  typeName: string;
  pricePerDay: number;
  pricePerHour?: number;
  pricePerMonth?: number;
  deposit?: number;
  priceFormatted: string;
  engineCC?: number;
  engine: string;
  color?: string;
  odometer?: number;
  fuelType?: string;
  location?: string;
  licensePlate?: string;
  image: string;
  gallery: string[];
  availability: string;
  condition?: string;
  description?: string;
  features: string[];
}

const TYPE_META: Record<string, { label: string; color: string; bg: string }> = {
  scooter: { label: 'Xe tay ga', color: '#1d4ed8', bg: '#eff6ff' },
  manual: { label: 'Xe số phổ thông', color: '#047857', bg: '#ecfdf5' },
  clutch: { label: 'Xe côn tay / Phượt', color: '#b45309', bg: '#fffbeb' },
  electric: { label: 'Xe máy điện', color: '#6d28d9', bg: '#f5f3ff' },
};

const PRICE_PRESETS = [
  { id: 'all', label: 'Tất cả mức giá', min: 0, max: 0 },
  { id: 'under120', label: 'Dưới 120.000 đ / ngày', min: 0, max: 120000 },
  { id: '120to180', label: '120.000 đ – 180.000 đ', min: 120000, max: 180000 },
  { id: '180to250', label: '180.000 đ – 250.000 đ', min: 180000, max: 250000 },
  { id: 'over250', label: 'Trên 250.000 đ / ngày', min: 250000, max: 0 },
];

const money = (value: number) => `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;

function normalizeVehicle(v: any): PricingVehicle {
  const rawType = String(v.type || 'scooter').toLowerCase();
  const type: PricingVehicle['type'] =
    rawType === 'manual' || rawType === 'clutch' || rawType === 'electric' ? rawType : 'scooter';
  const pricePerDay = Number(v.pricePerDay) || 120000;
  const image = resolveVehicleImage(v);
  const rawGallery = [
    v.mainImage ? resolveMediaUrl(v.mainImage) : '',
    ...(Array.isArray(v.images) ? v.images.map((img: string) => resolveMediaUrl(img)) : []),
  ].filter(Boolean);
  const gallery = Array.from(new Set(rawGallery.length > 0 ? rawGallery : [image]));

  return {
    id: String(v._id || v.id),
    name: v.name || 'Xe máy cho thuê',
    brand: String(v.brand || 'Khác').trim(),
    model: v.model || '',
    year: Number(v.year) || 2024,
    type,
    typeName: TYPE_META[type]?.label || 'Xe tay ga',
    pricePerDay,
    pricePerHour: v.pricePerHour ? Number(v.pricePerHour) : undefined,
    pricePerMonth: v.pricePerMonth ? Number(v.pricePerMonth) : Math.round(pricePerDay * 26 * 0.8),
    deposit: v.deposit ? Number(v.deposit) : Math.max(20000, Math.round(pricePerDay * 0.1)),
    priceFormatted: `${Math.round(pricePerDay / 1000)}K`,
    engineCC: v.engineCC ? Number(v.engineCC) : undefined,
    engine: v.engineCC ? `${v.engineCC}cc` : type === 'electric' ? 'Động cơ điện' : '110cc - 150cc',
    color: v.color || '',
    odometer: v.odometer !== undefined && v.odometer !== null ? Number(v.odometer) : undefined,
    fuelType: v.fuelType || (type === 'electric' ? 'Điện' : 'Xăng'),
    location: v.location || '128 Bạch Đằng, Hải Châu, Đà Nẵng',
    licensePlate: v.licensePlate || '',
    image,
    gallery,
    availability: String(v.availability || v.status || 'available'),
    condition: v.condition || 'good',
    description: v.description || '',
    features: Array.isArray(v.features) ? v.features : [],
  };
}

export default function PricingPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [vehicles, setVehicles] = useState<PricingVehicle[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter states (left sidebar)
  const [searchQuery, setSearchQuery] = useState('');
  const [pricePreset, setPricePreset] = useState('all');
  const [minPriceInput, setMinPriceInput] = useState('');
  const [maxPriceInput, setMaxPriceInput] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  // View & sort states (right content)
  const [sortBy, setSortBy] = useState<'priceAsc' | 'priceDesc' | 'newest' | 'name'>('priceAsc');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [detailBike, setDetailBike] = useState<PricingVehicle | null>(null);
  const [activeDetailPhoto, setActiveDetailPhoto] = useState(0);
  const [bookingBike, setBookingBike] = useState<PricingVehicle | null>(null);

  const openDetail = (bike: PricingVehicle) => {
    setActiveDetailPhoto(0);
    setDetailBike(bike);
  };

  const loadVehicles = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vehicles/public');
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setVehicles(list.map(normalizeVehicle));
    } catch {
      setVehicles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVehicles();
  }, []);

  // Brand counts & type counts for sidebar badges
  const brandStats = useMemo(() => {
    const map = new Map<string, number>();
    vehicles.forEach(v => {
      const b = v.brand || 'Khác';
      map.set(b, (map.get(b) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [vehicles]);

  const typeStats = useMemo(() => {
    const counts: Record<string, number> = { all: vehicles.length, scooter: 0, manual: 0, clutch: 0, electric: 0 };
    vehicles.forEach(v => {
      counts[v.type] = (counts[v.type] || 0) + 1;
    });
    return counts;
  }, [vehicles]);

  const applyPricePreset = (presetId: string) => {
    setPricePreset(presetId);
    const found = PRICE_PRESETS.find(p => p.id === presetId);
    if (!found || presetId === 'all') {
      setMinPriceInput('');
      setMaxPriceInput('');
    } else {
      setMinPriceInput(found.min > 0 ? String(found.min) : '');
      setMaxPriceInput(found.max > 0 ? String(found.max) : '');
    }
  };

  const toggleBrand = (brand: string) => {
    setSelectedBrands(prev =>
      prev.includes(brand) ? prev.filter(item => item !== brand) : [...prev, brand]
    );
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setPricePreset('all');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSelectedType('all');
    setSelectedBrands([]);
    setOnlyAvailable(false);
    setSortBy('priceAsc');
  };

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minP = minPriceInput ? Number(minPriceInput) : 0;
    const maxP = maxPriceInput ? Number(maxPriceInput) : 0;

    const list = vehicles.filter(v => {
      if (onlyAvailable && v.availability !== 'available') return false;
      if (selectedType !== 'all' && v.type !== selectedType) return false;
      if (selectedBrands.length > 0 && !selectedBrands.includes(v.brand)) return false;
      if (minP > 0 && v.pricePerDay < minP) return false;
      if (maxP > 0 && v.pricePerDay > maxP) return false;
      if (q) {
        const hay = `${v.name} ${v.brand} ${v.typeName} ${v.engine} ${v.licensePlate || ''} ${v.color || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'priceAsc') return a.pricePerDay - b.pricePerDay;
      if (sortBy === 'priceDesc') return b.pricePerDay - a.pricePerDay;
      if (sortBy === 'newest') return b.year - a.year || a.pricePerDay - b.pricePerDay;
      return a.name.localeCompare(b.name);
    });
  }, [vehicles, searchQuery, minPriceInput, maxPriceInput, selectedType, selectedBrands, onlyAvailable, sortBy]);

  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) +
    (minPriceInput || maxPriceInput ? 1 : 0) +
    (selectedType !== 'all' ? 1 : 0) +
    selectedBrands.length +
    (onlyAvailable ? 1 : 0);

  return (
    <div
      className="pricing-page-shell"
      style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a', fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}
    >
      <style>{`
        @media (min-width: 920px) {
          .pricing-page-shell {
            height: 100vh !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
          }
          .pricing-main-wrap {
            flex: 1 !important;
            min-height: 0 !important;
            overflow: hidden !important;
            width: 100%;
            box-sizing: border-box;
            padding: 18px 24px !important;
          }
          .pricing-layout-grid {
            grid-template-columns: 300px minmax(0, 1fr) !important;
            height: 100% !important;
            align-items: stretch !important;
          }
          .pricing-sidebar-pane {
            height: 100% !important;
            overflow-y: auto !important;
            overscroll-behavior: contain;
            position: static !important;
          }
          .pricing-content-pane {
            height: 100% !important;
            overflow-y: auto !important;
            overscroll-behavior: contain;
            padding-right: 4px;
          }
        }
      `}</style>

      {/* HEADER */}
      <header
        style={{
          flexShrink: 0,
          background: 'rgba(239, 246, 255, 0.96)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid #bfdbfe',
          position: 'sticky',
          top: 0,
          zIndex: 40,
          boxShadow: '0 2px 12px rgba(37, 99, 235, 0.06)',
        }}
      >
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={() => router.back()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 9,
                border: '1px solid #bfdbfe',
                background: '#ffffff',
                color: '#1e293b',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title="Quay lại trang trước"
            >
              <ArrowLeft size={15} />
              <span>Quay lại</span>
            </button>

            <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
              <div style={{ color: '#2563eb', display: 'flex', alignItems: 'center' }}>
                <svg width="42" height="30" viewBox="0 0 48 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M4 14H16M2 18H14M6 22H18" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="18" cy="22" r="6" stroke="#2563eb" strokeWidth="3" />
                  <circle cx="38" cy="22" r="6" stroke="#2563eb" strokeWidth="3" />
                  <path d="M18 22L26 10L32 10L38 22M26 10L22 6L28 6M26 15L36 15" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <div style={{ fontSize: 19, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>XTMotoBike</div>
                <div style={{ fontSize: 11, color: '#64748b', fontWeight: 500 }}>Bảng giá &amp; Danh mục xe</div>
              </div>
            </Link>
          </div>

          <nav style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link
              href="/"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1e293b', padding: '8px 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 600, textDecoration: 'none' }}
            >
              <Home size={15} />
              <span>Trang chủ</span>
            </Link>
            <Link
              href="/pricing"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1d4ed8', background: '#dbeafe', padding: '8px 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}
            >
              <Tag size={15} />
              <span>Bảng giá</span>
            </Link>
            {user ? (
              <Link
                href={user.role === 'customer' ? '/portal' : '/dashboard'}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#ffffff', background: '#2563eb', padding: '8px 16px', borderRadius: 8, fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}
              >
                {user.role === 'customer' ? 'Đơn thuê của tôi' : 'Trang quản trị'}
              </Link>
            ) : (
              <Link
                href="/login"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#ffffff', background: '#2563eb', padding: '8px 16px', borderRadius: 8, fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}
              >
                Đăng nhập
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* MAIN 2-COLUMN WORKSPACE */}
      <main className="pricing-main-wrap" style={{ maxWidth: 1280, margin: '0 auto', padding: '20px 24px 40px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 20,
            alignItems: 'start',
          }}
          className="pricing-layout-grid"
        >
          {/* LEFT SIDEBAR: FILTERS (Independent Scroll) */}
          <aside
            className="pricing-sidebar-pane"
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                <SlidersHorizontal size={17} color="#2563eb" />
                <span>Bộ lọc tìm kiếm</span>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: '#fef2f2', color: '#dc2626', padding: '5px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                >
                  <RotateCcw size={12} /> Đặt lại ({activeFilterCount})
                </button>
              )}
            </div>

            {/* 1. Keyword Search */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: '#334155', marginBottom: 8 }}>
                Tìm theo tên xe / hãng
              </label>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  className="form-input"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="VD: Vision, Air Blade, Exciter..."
                  style={{ paddingLeft: 36, width: '100%' }}
                />
              </div>
            </div>

            {/* 2. Price Range Filter */}
            <div style={{ marginBottom: 20, paddingTop: 14, borderTop: '1px solid #f1f5f9' }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#334155', marginBottom: 10 }}>
                Tìm kiếm theo giá thuê / ngày
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {PRICE_PRESETS.map(preset => {
                  const active = pricePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPricePreset(preset.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 11px',
                        borderRadius: 9,
                        border: active ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                        background: active ? '#eff6ff' : '#ffffff',
                        color: active ? '#1d4ed8' : '#334155',
                        fontSize: 12.5,
                        fontWeight: active ? 700 : 500,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span>{preset.label}</span>
                      {active && <CheckCircle2 size={14} color="#2563eb" />}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', marginBottom: 6 }}>
                Hoặc nhập khoảng giá tùy chọn (VNĐ):
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-input"
                  placeholder="Từ (VD: 100000)"
                  value={minPriceInput}
                  onChange={e => {
                    setPricePreset('custom');
                    setMinPriceInput(sanitizeIntegerInput(e.target.value, 8));
                  }}
                  style={{ fontSize: 12.5, padding: '8px 10px' }}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-input"
                  placeholder="Đến (VD: 200000)"
                  value={maxPriceInput}
                  onChange={e => {
                    setPricePreset('custom');
                    setMaxPriceInput(sanitizeIntegerInput(e.target.value, 8));
                  }}
                  style={{ fontSize: 12.5, padding: '8px 10px' }}
                />
              </div>
            </div>

            {/* 3. Vehicle Type */}
            <div style={{ marginBottom: 20, paddingTop: 14, borderTop: '1px solid #f1f5f9' }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#334155', marginBottom: 10 }}>
                Loại xe
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  { id: 'all', label: 'Tất cả loại xe' },
                  { id: 'scooter', label: 'Xe tay ga' },
                  { id: 'manual', label: 'Xe số phổ thông' },
                  { id: 'clutch', label: 'Xe côn tay / Phượt' },
                  { id: 'electric', label: 'Xe máy điện' },
                ].map(item => {
                  const active = selectedType === item.id;
                  const count = typeStats[item.id] || 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedType(item.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 11px',
                        borderRadius: 9,
                        border: active ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                        background: active ? '#eff6ff' : '#ffffff',
                        color: active ? '#1d4ed8' : '#334155',
                        fontSize: 12.5,
                        fontWeight: active ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{item.label}</span>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '1px 8px',
                          borderRadius: 999,
                          background: active ? '#2563eb' : '#f1f5f9',
                          color: active ? '#ffffff' : '#64748b',
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Brands */}
            <div style={{ marginBottom: 20, paddingTop: 14, borderTop: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#334155' }}>Hãng xe</span>
                {selectedBrands.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedBrands([])}
                    style={{ border: 'none', background: 'none', color: '#2563eb', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Bỏ chọn
                  </button>
                )}
              </div>
              {brandStats.length === 0 ? (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>Đang tải danh sách hãng...</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {brandStats.map(([brand, count]) => {
                    const checked = selectedBrands.includes(brand);
                    return (
                      <label
                        key={brand}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '7px 10px',
                          borderRadius: 9,
                          border: checked ? '1.5px solid #2563eb' : '1px solid #f1f5f9',
                          background: checked ? '#eff6ff' : '#f8fafc',
                          cursor: 'pointer',
                          fontSize: 13,
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: checked ? 700 : 500, color: checked ? '#1d4ed8' : '#334155' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBrand(brand)}
                            style={{ accentColor: '#2563eb', width: 15, height: 15 }}
                          />
                          {brand}
                        </span>
                        <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 700 }}>{count} xe</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 5. Availability toggle */}
            <div style={{ paddingTop: 14, borderTop: '1px solid #f1f5f9' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#0f172a' }}>
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={e => setOnlyAvailable(e.target.checked)}
                  style={{ accentColor: '#10b981', width: 16, height: 16 }}
                />
                <span>Chỉ hiện xe đang sẵn sàng</span>
              </label>
            </div>
          </aside>

          {/* RIGHT MAIN AREA: VEHICLE LIST & PRICING (Independent Scroll) */}
          <section className="pricing-content-pane">
            {/* Toolbar */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 14,
                padding: '14px 18px',
                marginBottom: 18,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                  Danh sách xe &amp; Bảng giá ({filteredVehicles.length} xe)
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                  Giá thuê theo tháng được giảm trực tiếp 20% so với giá ngày
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '6px 10px' }}>
                  <ArrowUpDown size={14} color="#64748b" />
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as any)}
                    style={{ border: 'none', background: 'transparent', fontSize: 12.5, fontWeight: 700, color: '#0f172a', outline: 'none', cursor: 'pointer' }}
                  >
                    <option value="priceAsc">Giá thấp đến cao</option>
                    <option value="priceDesc">Giá cao đến thấp</option>
                    <option value="newest">Đời mới nhất</option>
                    <option value="name">Tên A – Z</option>
                  </select>
                </div>

                <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: 10, padding: 3 }}>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 11px',
                      borderRadius: 8,
                      border: 'none',
                      background: viewMode === 'grid' ? '#ffffff' : 'transparent',
                      color: viewMode === 'grid' ? '#2563eb' : '#64748b',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: viewMode === 'grid' ? '0 1px 4px rgba(15,23,42,0.08)' : 'none',
                    }}
                  >
                    <LayoutGrid size={14} /> Dạng thẻ
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 11px',
                      borderRadius: 8,
                      border: 'none',
                      background: viewMode === 'table' ? '#ffffff' : 'transparent',
                      color: viewMode === 'table' ? '#2563eb' : '#64748b',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: viewMode === 'table' ? '0 1px 4px rgba(15,23,42,0.08)' : 'none',
                    }}
                  >
                    <List size={14} /> Bảng giá
                  </button>
                </div>
              </div>
            </div>

            {/* Active filter pills */}
            {activeFilterCount > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {selectedType !== 'all' && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#dbeafe', color: '#1d4ed8', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                    Loại: {TYPE_META[selectedType]?.label}
                    <button type="button" onClick={() => setSelectedType('all')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', padding: 0, display: 'flex' }}><X size={13} /></button>
                  </span>
                )}
                {selectedBrands.map(b => (
                  <span key={b} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#ede9fe', color: '#6d28d9', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                    Hãng: {b}
                    <button type="button" onClick={() => toggleBrand(b)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', padding: 0, display: 'flex' }}><X size={13} /></button>
                  </span>
                ))}
                {(minPriceInput || maxPriceInput) && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fef3c7', color: '#b45309', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}>
                    Giá: {minPriceInput ? money(Number(minPriceInput)) : '0 đ'} – {maxPriceInput ? money(Number(maxPriceInput)) : 'Không giới hạn'}
                    <button type="button" onClick={() => applyPricePreset('all')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', padding: 0, display: 'flex' }}><X size={13} /></button>
                  </span>
                )}
              </div>
            )}

            {/* Loading / Empty / Results */}
            {loading ? (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 48, textAlign: 'center', color: '#64748b' }}>
                Đang tải danh sách xe và bảng giá...
              </div>
            ) : filteredVehicles.length === 0 ? (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 48, textAlign: 'center' }}>
                <Bike size={40} color="#94a3b8" style={{ marginBottom: 10 }} />
                <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>Không tìm thấy xe phù hợp với bộ lọc</div>
                <p style={{ fontSize: 13, color: '#64748b', margin: '6px 0 18px' }}>
                  Thử mở rộng khoảng giá thuê hoặc chọn lại hãng xe / loại xe khác.
                </p>
                <button type="button" className="btn btn-primary" onClick={resetAllFilters}>
                  Hiển thị lại tất cả xe
                </button>
              </div>
            ) : viewMode === 'grid' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 18 }}>
                {filteredVehicles.map(bike => {
                  const isAvailable = bike.availability === 'available';
                  const monthlyRate = Math.round(bike.pricePerDay * 26 * 0.8);
                  const typeStyle = TYPE_META[bike.type] || TYPE_META.scooter;
                  return (
                    <div
                      key={bike.id}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: 16,
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)',
                      }}
                    >
                      <div
                        onClick={() => openDetail(bike)}
                        title="Nhấn để xem thông tin chi tiết xe"
                        style={{ position: 'relative', height: 185, background: '#f1f5f9', overflow: 'hidden', cursor: 'pointer' }}
                      >
                        <img
                          src={bike.image}
                          alt={bike.name}
                          onError={handleImageError()}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transition: 'transform 0.2s ease' }}
                        />
                        <span
                          style={{
                            position: 'absolute',
                            top: 10,
                            left: 10,
                            padding: '4px 10px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: isAvailable ? '#10b981' : '#f59e0b',
                            color: '#ffffff',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                          }}
                        >
                          {isAvailable ? '● Sẵn sàng' : 'Đang có lịch'}
                        </span>
                        <span
                          style={{
                            position: 'absolute',
                            top: 10,
                            right: 10,
                            padding: '4px 9px',
                            borderRadius: 8,
                            fontSize: 11,
                            fontWeight: 700,
                            background: 'rgba(15, 23, 42, 0.78)',
                            color: '#ffffff',
                          }}
                        >
                          {bike.brand}
                        </span>
                      </div>

                      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: typeStyle.bg, color: typeStyle.color }}>
                            {bike.typeName}
                          </span>
                          <span style={{ fontSize: 11.5, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Gauge size={12} /> {bike.engine}
                          </span>
                          <span style={{ fontSize: 11.5, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Calendar size={12} /> {bike.year}
                          </span>
                        </div>

                        <h3
                          onClick={() => openDetail(bike)}
                          style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800, color: '#0f172a', lineHeight: 1.35, cursor: 'pointer' }}
                        >
                          {bike.name}
                        </h3>

                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px', marginBottom: 14 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                            <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Giá theo ngày:</span>
                            <span style={{ fontSize: 18, fontWeight: 900, color: '#2563eb' }}>
                              {money(bike.pricePerDay)}
                            </span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 }}>
                            <span style={{ fontSize: 11.5, color: '#64748b' }}>Gói tháng (-20%):</span>
                            <span style={{ fontSize: 12.5, fontWeight: 800, color: '#059669' }}>
                              {money(monthlyRate)}
                            </span>
                          </div>
                        </div>

                        <div style={{ marginTop: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ fontSize: 12.5, padding: '9px 10px' }}
                            onClick={() => openDetail(bike)}
                          >
                            Chi tiết
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={!isAvailable}
                            style={{ fontSize: 12.5, padding: '9px 10px', opacity: isAvailable ? 1 : 0.55 }}
                            onClick={() => setBookingBike(bike)}
                          >
                            {isAvailable ? 'Đặt thuê ngay' : 'Tạm hết xe'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* TABLE VIEW: PRICE LIST COMPARISON */
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569', fontSize: 12 }}>
                        <th style={{ padding: '12px 16px' }}>Mẫu xe</th>
                        <th style={{ padding: '12px 12px' }}>Hãng / Loại</th>
                        <th style={{ padding: '12px 12px', textAlign: 'right' }}>Giá / ngày</th>
                        <th style={{ padding: '12px 12px', textAlign: 'right' }}>Gói 7 ngày</th>
                        <th style={{ padding: '12px 12px', textAlign: 'right' }}>Gói tháng (-20%)</th>
                        <th style={{ padding: '12px 12px', textAlign: 'center' }}>Trạng thái</th>
                        <th style={{ padding: '12px 16px', textAlign: 'right' }}>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVehicles.map(bike => {
                        const isAvailable = bike.availability === 'available';
                        const weeklyRate = Math.round(bike.pricePerDay * 7);
                        const monthlyRate = Math.round(bike.pricePerDay * 26 * 0.8);
                        return (
                          <tr key={bike.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '12px 16px' }}>
                              <div
                                onClick={() => openDetail(bike)}
                                title="Nhấn để xem chi tiết xe"
                                style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
                              >
                                <img
                                  src={bike.image}
                                  alt={bike.name}
                                  onError={handleImageError()}
                                  style={{ width: 52, height: 40, objectFit: 'cover', borderRadius: 8, background: '#f1f5f9' }}
                                />
                                <div>
                                  <div style={{ fontWeight: 800, color: '#0f172a' }}>{bike.name}</div>
                                  <div style={{ fontSize: 11.5, color: '#64748b' }}>Đời {bike.year} · {bike.engine}</div>
                                </div>
                              </div>
                            </td>
                            <td style={{ padding: '12px 12px' }}>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{bike.brand}</div>
                              <div style={{ fontSize: 11.5, color: '#64748b' }}>{bike.typeName}</div>
                            </td>
                            <td style={{ padding: '12px 12px', textAlign: 'right', fontWeight: 900, color: '#2563eb' }}>
                              {money(bike.pricePerDay)}
                            </td>
                            <td style={{ padding: '12px 12px', textAlign: 'right', fontWeight: 700, color: '#334155' }}>
                              {money(weeklyRate)}
                            </td>
                            <td style={{ padding: '12px 12px', textAlign: 'right', fontWeight: 800, color: '#059669' }}>
                              {money(monthlyRate)}
                            </td>
                            <td style={{ padding: '12px 12px', textAlign: 'center' }}>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '3px 9px',
                                  borderRadius: 999,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  background: isAvailable ? '#ecfdf5' : '#fffbeb',
                                  color: isAvailable ? '#047857' : '#b45309',
                                }}
                              >
                                {isAvailable ? 'Sẵn sàng' : 'Đang có lịch'}
                              </span>
                            </td>
                            <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={!isAvailable}
                                style={{ padding: '7px 14px', fontSize: 12, opacity: isAvailable ? 1 : 0.5 }}
                                onClick={() => setBookingBike(bike)}
                              >
                                Đặt xe
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Policy footnote */}
            <div style={{ marginTop: 22, background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 14, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: '#1e3a8a' }}>
                <ShieldCheck size={20} color="#2563eb" />
                <span>
                  Tất cả xe đều đi kèm <strong>2 mũ bảo hiểm chuẩn, áo mưa, bảo dưỡng định kỳ</strong> và hỗ trợ cứu hộ kỹ thuật 24/7.
                </span>
              </div>
              <a href="tel:0905123456" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1d4ed8', fontWeight: 800, fontSize: 13, textDecoration: 'none' }}>
                <Phone size={14} /> Hotline: 0905 123 456
              </a>
            </div>
          </section>
        </div>
      </main>

      {/* VEHICLE DETAIL MODAL (FULL DETAILS) */}
      {detailBike && (() => {
        const isAvailable = detailBike.availability === 'available';
        const weeklyRate = Math.round(detailBike.pricePerDay * 7);
        const monthlyRate = detailBike.pricePerMonth || Math.round(detailBike.pricePerDay * 26 * 0.8);
        const stdDeposit = Math.max(20000, Math.round(detailBike.pricePerDay * 0.1));
        const conditionLabel =
          detailBike.condition === 'excellent'
            ? 'Rất mới / Xuất sắc'
            : detailBike.condition === 'good'
            ? 'Tốt • Đã bảo dưỡng định kỳ'
            : detailBike.condition === 'fair'
            ? 'Ổn định'
            : 'Bảo dưỡng định kỳ';
        const fuelLabel =
          detailBike.fuelType === 'petrol' || detailBike.fuelType === 'gasoline'
            ? 'Xăng (A95)'
            : detailBike.fuelType === 'electric'
            ? 'Điện'
            : detailBike.fuelType || 'Xăng';
        const mainPhoto = detailBike.gallery[activeDetailPhoto] || detailBike.image;

        return (
          <div className="modal-overlay" onClick={() => setDetailBike(null)}>
            <div
              className="modal-content"
              onClick={e => e.stopPropagation()}
              style={{ maxWidth: 740, maxHeight: '92vh', overflowY: 'auto', padding: 0, borderRadius: 18 }}
            >
              {/* Photo Header + Gallery */}
              <div style={{ position: 'relative', height: 290, background: '#f1f5f9' }}>
                <img
                  src={mainPhoto}
                  alt={detailBike.name}
                  onError={handleImageError()}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    top: 14,
                    left: 14,
                    padding: '5px 12px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    background: isAvailable ? '#10b981' : '#f59e0b',
                    color: '#ffffff',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.2)',
                  }}
                >
                  {isAvailable ? '● Xe đang sẵn sàng giao ngay' : 'Đang có lịch thuê'}
                </span>
                <button
                  type="button"
                  onClick={() => setDetailBike(null)}
                  style={{ position: 'absolute', top: 12, right: 12, width: 36, height: 36, borderRadius: '50%', border: 'none', background: 'rgba(15,23,42,0.72)', color: '#fff', cursor: 'pointer', display: 'grid', placeItems: 'center' }}
                >
                  <X size={18} />
                </button>
              </div>

              {detailBike.gallery.length > 1 && (
                <div style={{ display: 'flex', gap: 8, padding: '10px 22px 0', overflowX: 'auto' }}>
                  {detailBike.gallery.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => setActiveDetailPhoto(idx)}
                      style={{
                        padding: 0,
                        border: activeDetailPhoto === idx ? '2px solid #2563eb' : '1px solid #cbd5e1',
                        borderRadius: 8,
                        overflow: 'hidden',
                        width: 68,
                        height: 50,
                        flexShrink: 0,
                        cursor: 'pointer',
                        background: '#f8fafc',
                      }}
                    >
                      <img src={imgUrl} alt={`Ảnh ${idx + 1}`} onError={handleImageError()} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </button>
                  ))}
                </div>
              )}

              <div style={{ padding: '20px 24px 24px' }}>
                {/* Title & Main Price */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#1d4ed8', background: '#eff6ff', padding: '3px 9px', borderRadius: 6 }}>
                        {detailBike.brand}
                      </span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#047857', background: '#ecfdf5', padding: '3px 9px', borderRadius: 6 }}>
                        {detailBike.typeName}
                      </span>
                      {detailBike.licensePlate && (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#334155', background: '#f1f5f9', padding: '3px 9px', borderRadius: 6 }}>
                          Biển số: {detailBike.licensePlate}
                        </span>
                      )}
                    </div>
                    <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#0f172a' }}>{detailBike.name}</h2>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 24, fontWeight: 900, color: '#2563eb', lineHeight: 1.1 }}>{money(detailBike.pricePerDay)}</div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>Giá thuê / ngày</div>
                  </div>
                </div>

                {/* Pricing Tiers Box */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, marginBottom: 18 }}>
                  <div>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Thuê theo ngày</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{money(detailBike.pricePerDay)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Gói 7 ngày</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{money(weeklyRate)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Gói tháng (-20%)</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#059669', marginTop: 2 }}>{money(monthlyRate)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>Cọc giữ xe (10%)</div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: '#2563eb', marginTop: 2 }}>{money(stdDeposit)}</div>
                  </div>
                </div>

                {/* Full Technical Specifications Grid */}
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a', marginBottom: 10 }}>
                    📋 Thông số kỹ thuật &amp; Thông tin xe đầy đủ
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 16px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, fontSize: 13 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Hãng sản xuất:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.brand}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Mẫu / Dòng xe:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.model || detailBike.name}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Loại xe:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.typeName}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Đời xe (Năm SX):</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.year}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Động cơ / Phân khối:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.engine}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Màu sắc:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.color || 'Tiêu chuẩn'}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Biển kiểm soát:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.licensePlate || 'Cấp khi giao xe'}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Nhiên liệu:</span>
                      <strong style={{ color: '#0f172a' }}>{fuelLabel}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Số km hiện tại (ODO):</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.odometer !== undefined ? `${detailBike.odometer.toLocaleString('vi-VN')} km` : 'Kiểm tra khi giao'}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <span style={{ color: '#64748b' }}>Tình trạng xe:</span>
                      <strong style={{ color: '#059669' }}>{conditionLabel}</strong>
                    </div>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', paddingTop: 2 }}>
                      <span style={{ color: '#64748b' }}>Bãi xe / Điểm nhận mặc định:</span>
                      <strong style={{ color: '#0f172a' }}>{detailBike.location}</strong>
                    </div>
                  </div>
                </div>

                {/* Description */}
                {detailBike.description && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>📝 Mô tả chi tiết</div>
                    <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.6, margin: 0 }}>{detailBike.description}</p>
                  </div>
                )}

                {/* Features */}
                {detailBike.features.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>✨ Trang bị &amp; Tính năng nổi bật</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {detailBike.features.map((f, i) => (
                        <span key={i} style={{ fontSize: 12, background: '#f8fafc', border: '1px solid #e2e8f0', padding: '5px 10px', borderRadius: 8, color: '#334155', fontWeight: 600 }}>
                          ✓ {f}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Included Perks */}
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 10, padding: '10px 14px', fontSize: 12.5, color: '#065f46', marginBottom: 18 }}>
                  🛡️ <strong>Quyền lợi đi kèm:</strong> Tặng kèm 2 mũ bảo hiểm đạt chuẩn, 2 áo mưa, kiểm tra kỹ thuật trước khi giao và hỗ trợ cứu hộ lưu động 24/7.
                </div>

                {/* Customer Reviews Section */}
                <div style={{ marginBottom: 18 }}>
                  <VehicleReviewsSection
                    vehicleId={detailBike.id}
                    vehicleName={detailBike.name}
                  />
                </div>

                {/* Footer Actions */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setDetailBike(null)}>Đóng</button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!isAvailable}
                    style={{ opacity: isAvailable ? 1 : 0.55 }}
                    onClick={() => {
                      const chosen = detailBike;
                      setDetailBike(null);
                      setBookingBike(chosen);
                    }}
                  >
                    {isAvailable ? 'Đặt thuê xe này ngay →' : 'Xe tạm đang có lịch'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* RENTAL WIZARD */}
      {bookingBike && (
        <RentalWizard
          bike={bookingBike}
          onClose={() => setBookingBike(null)}
          onCompleted={() => loadVehicles()}
        />
      )}
    </div>
  );
}
