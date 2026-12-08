'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/store/authStore';
import {
  MapPin,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Lock,
  Unlock,
  Gauge,
  BatteryCharging,
  Radio,
  ExternalLink,
  Search,
} from 'lucide-react';

interface GpsVehicle {
  _id: string;
  name: string;
  brand: string;
  licensePlate: string;
  type: string;
  status: string;
  odometer: number;
  activeBooking?: {
    _id: string;
    bookingCode: string;
    status: string;
    customerOrigin?: string;
    tripScope?: string;
    customer?: {
      fullName: string;
      phone: string;
      documentType?: string;
      nationality?: string;
      hotelAddress?: string;
    };
  } | null;
  gps: {
    lat: number;
    lng: number;
    speedKmh: number;
    heading: number;
    addressLabel: string;
    zoneStatus: 'in_city' | 'touring_zone' | 'out_of_bounds';
    distanceFromHqKm: number;
    batteryLevel: number;
    engineCutOff: boolean;
    lastUpdated: string;
    trackHistory: { lat: number; lng: number; speedKmh: number; recordedAt: string }[];
  };
}

const ZONE_META: Record<string, { label: string; color: string; bg: string; border: string }> = {
  in_city: { label: 'Nội thành Đà Nẵng', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  touring_zone: { label: 'Vùng phượt (Hải Vân / Hội An)', color: '#b45309', bg: '#fffbeb', border: '#fcd34d' },
  out_of_bounds: { label: '⚠️ Vượt vùng cho phép', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
};

function buildOsmEmbedUrl(lat: number, lng: number) {
  const delta = 0.015;
  const bbox = `${(lng - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat + delta).toFixed(5)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(5)},${lng.toFixed(5)}`;
}

export default function GpsTrackingPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const canControl = ['owner', 'admin', 'support'].includes(user?.role || '');

  const [selectedId, setSelectedId] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'rented' | 'alert' | 'locked'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [locatingBrowser, setLocatingBrowser] = useState(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['fleet-gps-live'],
    queryFn: async () => {
      const res = await api.get('/vehicles/gps/live');
      return res.data;
    },
    refetchInterval: autoRefresh ? 6000 : false,
  });

  const fleet: GpsVehicle[] = Array.isArray(data?.data) ? data.data : [];

  const simulateMutation = useMutation({
    mutationFn: async () => api.post('/vehicles/gps/simulate'),
    onSuccess: (res) => {
      toast.success(res.data?.message || 'Đã cập nhật tín hiệu GPS trực tiếp!');
      queryClient.invalidateQueries({ queryKey: ['fleet-gps-live'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Không thể đồng bộ GPS.'),
  });

  const immobilizeMutation = useMutation({
    mutationFn: async ({ id, engineCutOff }: { id: string; engineCutOff: boolean }) =>
      api.put(`/vehicles/${id}/gps/immobilize`, { engineCutOff }),
    onSuccess: (res) => {
      toast.success(res.data?.message || 'Đã gửi lệnh điều khiển nguồn xe!');
      queryClient.invalidateQueries({ queryKey: ['fleet-gps-live'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Không thể gửi lệnh khóa máy.'),
  });

  const pushGpsMutation = useMutation({
    mutationFn: async ({ id, lat, lng, speedKmh, addressLabel }: any) =>
      api.put(`/vehicles/${id}/gps`, { lat, lng, speedKmh, addressLabel }),
    onSuccess: () => {
      toast.success('Đã cập nhật tọa độ GPS thực tế từ thiết bị!');
      queryClient.invalidateQueries({ queryKey: ['fleet-gps-live'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Không thể cập nhật tọa độ GPS.'),
  });

  const filteredFleet = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fleet.filter((v) => {
      if (filterMode === 'rented' && v.status !== 'rented') return false;
      if (filterMode === 'alert' && v.gps.zoneStatus === 'in_city') return false;
      if (filterMode === 'locked' && !v.gps.engineCutOff) return false;
      if (q) {
        const hay = `${v.licensePlate} ${v.name} ${v.brand} ${v.activeBooking?.customer?.fullName || ''} ${v.gps.addressLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [fleet, filterMode, searchQuery]);

  const selectedVehicle = useMemo(() => {
    if (selectedId) {
      const found = fleet.find((v) => v._id === selectedId);
      if (found) return found;
    }
    return filteredFleet[0] || fleet[0] || null;
  }, [fleet, filteredFleet, selectedId]);

  const stats = useMemo(() => {
    return {
      total: fleet.length,
      rented: fleet.filter((v) => v.status === 'rented').length,
      touringOrAlert: fleet.filter((v) => v.gps.zoneStatus !== 'in_city').length,
      locked: fleet.filter((v) => v.gps.engineCutOff).length,
    };
  }, [fleet]);

  const handleUseBrowserGps = () => {
    if (!selectedVehicle) return;
    if (!navigator.geolocation) {
      toast.error('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    setLocatingBrowser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingBrowser(false);
        pushGpsMutation.mutate({
          id: selectedVehicle._id,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          speedKmh: pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 0,
          addressLabel: 'Vị trí GPS thực tế từ thiết bị',
        });
      },
      () => {
        setLocatingBrowser(false);
        toast.error('Không lấy được quyền định vị GPS từ trình duyệt.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title">📍 Giám Sát Định Vị GPS Phương Tiện Thời Gian Thực</h1>
          <p className="page-subtitle">
            Theo dõi vị trí trực tiếp toàn đội xe, cảnh báo vượt vùng địa lý (Geofencing) và khóa máy từ xa chống bỏ xe/trộm cắp
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#334155', background: '#f8fafc', border: '1px solid #cbd5e1', padding: '7px 12px', borderRadius: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)} style={{ accentColor: '#2563eb' }} />
            <Radio size={14} color={autoRefresh ? '#16a34a' : '#94a3b8'} />
            Tự động (6s)
          </label>
          <button type="button" className="btn btn-secondary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={14} /> Làm mới
          </button>
          {canControl && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => simulateMutation.mutate()}
              disabled={simulateMutation.isPending}
            >
              <Navigation size={14} />
              {simulateMutation.isPending ? 'Đang đồng bộ...' : '🛰️ Đồng bộ tín hiệu GPS'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 20 }}>
        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>TỔNG XE GẮN GPS</div>
          <div style={{ fontSize: 24, fontWeight: 900, color: '#0f172a', marginTop: 4 }}>{stats.total} xe</div>
          <div style={{ fontSize: 11.5, color: '#10b981', fontWeight: 600 }}>● Kết nối vệ tinh ổn định</div>
        </div>
        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>XE ĐANG LƯU THÔNG</div>
          <div style={{ fontSize: 24, fontWeight: 900, color: '#2563eb', marginTop: 4 }}>{stats.rented} xe</div>
          <div style={{ fontSize: 11.5, color: '#64748b' }}>Đang trong hợp đồng thuê</div>
        </div>
        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>VÙNG PHƯỢT / CẢNH BÁO</div>
          <div style={{ fontSize: 24, fontWeight: 900, color: '#d97706', marginTop: 4 }}>{stats.touringOrAlert} xe</div>
          <div style={{ fontSize: 11.5, color: '#b45309' }}>Đèo Hải Vân / Liên tỉnh (&gt;18km)</div>
        </div>
        <div className="glass-card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b' }}>ĐANG KHÓA MÁY TỪ XA</div>
          <div style={{ fontSize: 24, fontWeight: 900, color: '#dc2626', marginTop: 4 }}>{stats.locked} xe</div>
          <div style={{ fontSize: 11.5, color: '#64748b' }}>Chế độ bảo vệ chống bỏ xe</div>
        </div>
      </div>

      {/* Main 2-column GPS Workspace */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 380px) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
        {/* LEFT: Vehicle Telemetry List */}
        <div className="glass-card" style={{ padding: 16, maxHeight: 'calc(100vh - 280px)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              type="text"
              className="form-input"
              placeholder="Tìm biển số, tên xe, khách thuê..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: 34, fontSize: 13 }}
            />
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {[
              { id: 'all', label: `Tất cả (${fleet.length})` },
              { id: 'rented', label: `Đang thuê (${stats.rented})` },
              { id: 'alert', label: `Phượt/Cảnh báo (${stats.touringOrAlert})` },
              { id: 'locked', label: `Khóa máy (${stats.locked})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id as any)}
                style={{
                  padding: '5px 9px',
                  borderRadius: 7,
                  border: filterMode === tab.id ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                  background: filterMode === tab.id ? '#eff6ff' : '#ffffff',
                  color: filterMode === tab.id ? '#1d4ed8' : '#475569',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 2 }}>
            {isLoading ? (
              <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>Đang tải dữ liệu GPS...</div>
            ) : filteredFleet.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>Không có phương tiện phù hợp.</div>
            ) : (
              filteredFleet.map((v) => {
                const isSelected = selectedVehicle?._id === v._id;
                const zone = ZONE_META[v.gps.zoneStatus] || ZONE_META.in_city;
                return (
                  <button
                    key={v._id}
                    type="button"
                    onClick={() => setSelectedId(v._id)}
                    style={{
                      textAlign: 'left',
                      padding: '12px 13px',
                      borderRadius: 12,
                      border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                      background: isSelected ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                      width: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 800, fontSize: 13.5, color: '#0f172a' }}>{v.licensePlate}</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: zone.bg, color: zone.color, border: `1px solid ${zone.border}`, whiteSpace: 'nowrap' }}>
                        {v.gps.engineCutOff ? '🔒 Đã khóa máy' : zone.label}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: '#334155', marginTop: 3 }}>{v.name}</div>
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span>🚀 {v.gps.speedKmh} km/h</span>
                      <span>📏 {v.gps.distanceFromHqKm} km</span>
                      <span>🔋 {v.gps.batteryLevel}%</span>
                    </div>
                    {v.activeBooking?.customer && (
                      <div style={{ fontSize: 11.5, color: '#1d4ed8', fontWeight: 700, marginTop: 5 }}>
                        👤 {v.activeBooking.customer.fullName} · {v.activeBooking.customer.phone}
                        {v.activeBooking.customerOrigin === 'international' ? ' 🌍' : ''}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT: Live Map & Control Panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {selectedVehicle ? (
            <>
              <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <MapPin size={18} color="#2563eb" />
                      <strong style={{ fontSize: 16, color: '#0f172a' }}>
                        {selectedVehicle.name} ({selectedVehicle.licensePlate})
                      </strong>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#475569', marginTop: 3 }}>
                      Vị trí hiện tại: <strong>{selectedVehicle.gps.addressLabel}</strong> · Tọa độ:{' '}
                      <code>{selectedVehicle.gps.lat.toFixed(5)}, {selectedVehicle.gps.lng.toFixed(5)}</code>
                    </div>
                  </div>
                  <a
                    href={`https://www.google.com/maps?q=${selectedVehicle.gps.lat},${selectedVehicle.gps.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}
                  >
                    <ExternalLink size={14} /> Mở Google Maps
                  </a>
                </div>

                {/* Live Embedded OpenStreetMap */}
                <div style={{ width: '100%', height: 390, background: '#e2e8f0' }}>
                  <iframe
                    key={`${selectedVehicle._id}-${selectedVehicle.gps.lat}-${selectedVehicle.gps.lng}`}
                    title={`GPS Map ${selectedVehicle.licensePlate}`}
                    src={buildOsmEmbedUrl(selectedVehicle.gps.lat, selectedVehicle.gps.lng)}
                    style={{ width: '100%', height: '100%', border: 0 }}
                    loading="lazy"
                  />
                </div>
              </div>

              {/* Telemetry & Remote Control Card */}
              <div className="glass-card" style={{ padding: 18 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
                  <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><Gauge size={13} /> TỐC ĐỘ HIỆN TẠI</div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: '#0f172a', marginTop: 4 }}>{selectedVehicle.gps.speedKmh} km/h</div>
                  </div>
                  <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><Navigation size={13} /> CÁCH CỬA HÀNG</div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: '#2563eb', marginTop: 4 }}>{selectedVehicle.gps.distanceFromHqKm} km</div>
                  </div>
                  <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><BatteryCharging size={13} /> PIN THIẾT BỊ GPS</div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: '#059669', marginTop: 4 }}>{selectedVehicle.gps.batteryLevel}%</div>
                  </div>
                  <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}><ShieldAlert size={13} /> NGUỒN ĐIỆN XE</div>
                    <div style={{ fontSize: 16, fontWeight: 900, color: selectedVehicle.gps.engineCutOff ? '#dc2626' : '#059669', marginTop: 6 }}>
                      {selectedVehicle.gps.engineCutOff ? '🔒 ĐANG NGẮT MÁY' : '● BÌNH THƯỜNG'}
                    </div>
                  </div>
                </div>

                {selectedVehicle.activeBooking?.customer && (
                  <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: '11px 14px', marginBottom: 14, fontSize: 13, color: '#1e3a8a' }}>
                    <strong>Khách đang thuê ({selectedVehicle.activeBooking.bookingCode}):</strong>{' '}
                    {selectedVehicle.activeBooking.customer.fullName} · SĐT: {selectedVehicle.activeBooking.customer.phone}
                    {selectedVehicle.activeBooking.customerOrigin === 'international' && ' · 🌍 Khách Quốc tế'}
                    {selectedVehicle.activeBooking.tripScope === 'touring' && ' · 🏔️ Đi phượt đường dài'}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    Cập nhật tín hiệu cuối: <strong>{new Date(selectedVehicle.gps.lastUpdated).toLocaleTimeString('vi-VN')}</strong>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleUseBrowserGps}
                      disabled={locatingBrowser || pushGpsMutation.isPending}
                    >
                      <MapPin size={14} />
                      {locatingBrowser ? 'Đang lấy tọa độ...' : 'Cập nhật GPS từ thiết bị này'}
                    </button>

                    {canControl && (
                      <button
                        type="button"
                        disabled={immobilizeMutation.isPending}
                        onClick={() => {
                          const nextCut = !selectedVehicle.gps.engineCutOff;
                          const confirmMsg = nextCut
                            ? `Xác nhận gửi lệnh NGẮT NGUỒN / KHÓA MÁY TỪ XA cho xe ${selectedVehicle.licensePlate}?`
                            : `Xác nhận MỞ KHÓA NGUỒN ĐIỆN cho xe ${selectedVehicle.licensePlate}?`;
                          if (window.confirm(confirmMsg)) {
                            immobilizeMutation.mutate({ id: selectedVehicle._id, engineCutOff: nextCut });
                          }
                        }}
                        style={{
                          padding: '9px 14px',
                          borderRadius: 9,
                          border: 'none',
                          background: selectedVehicle.gps.engineCutOff ? '#059669' : '#dc2626',
                          color: '#ffffff',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        {selectedVehicle.gps.engineCutOff ? <Unlock size={14} /> : <Lock size={14} />}
                        {selectedVehicle.gps.engineCutOff ? 'Mở khóa máy từ xa' : 'Khóa máy từ xa (Chống trộm)'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="glass-card" style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              Chọn một phương tiện ở danh sách bên trái để xem vị trí GPS trực tiếp.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
