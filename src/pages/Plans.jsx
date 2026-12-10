import { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Plus, X, Tag, QrCode, Upload, Trash2, Check, RefreshCw, AlertCircle, Save,
  BatteryCharging, Zap, Settings, Search, Sliders, Edit2, Bike, User, Phone,
  ShieldCheck, AlertTriangle, Calendar
} from 'lucide-react';
import axios from 'axios';
import {
  WEEKLY_PAYMENT_DAYS,
  computeNextWeeklyDueDate,
  getWeeklyPaymentDayLabel,
  getWeeklyPaymentDayName
} from '../utils/billingCycle';
import {
  getSwapSettings,
  saveSwapSettings,
  getAllVehicleSwaps,
  updateVehicleSwaps,
  calculateSwapMetrics,
  getCurrentMonthKey,
  getMonthDisplayName,
  DEFAULT_SWAP_SETTINGS
} from '../utils/batterySwapService';

export default function Plans() {
  // Navigation / Tabs state: 'all' | 'swap' | 'payment' | 'plans'
  const [activeTab, setActiveTab] = useState('all');

  // Subscription Plans state
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newPlan, setNewPlan] = useState({
    name: '', type: 'Daily', price: '', security_deposit: ''
  });
  const [showEditModal, setShowEditModal] = useState(false);
  const [editPlan, setEditPlan] = useState(null);

  // Payment Settings state (UPI ID & QR Code)
  const [upiSettings, setUpiSettings] = useState({
    upi_id: '',
    upi_name: '',
    upi_qr_image: ''
  });
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [paymentSaveMsg, setPaymentSaveMsg] = useState(null);
  const fileInputRef = useRef(null);

  // Battery Swap Settings & Manual Tracking state
  const [swapSettings, setSwapSettings] = useState(getSwapSettings());

  // Weekly Payment Day / Billing Cycle Setting state
  const [weeklyPaymentDay, setWeeklyPaymentDay] = useState('tuesday');
  const [savingBillingSettings, setSavingBillingSettings] = useState(false);
  const [billingSaveMsg, setBillingSaveMsg] = useState(null);
  const [savingSwapSettings, setSavingSwapSettings] = useState(false);
  const [swapSaveMsg, setSwapSaveMsg] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [loadingVehicles, setLoadingVehicles] = useState(false);
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [vehicleSwaps, setVehicleSwaps] = useState({});
  const [swapSearchQuery, setSwapSearchQuery] = useState('');
  const [quickUpdateModal, setQuickUpdateModal] = useState({
    open: false,
    vehicleId: '',
    vehicleCode: '',
    count: 0,
    riderName: '',
    riderPhone: '',
    note: ''
  });

  const fetchPlans = async () => {
    try {
      const response = await axios.get('/api/plans', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPlans(response.data);
    } catch (error) {
      console.error('Error fetching plans:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchVehicles = async () => {
    try {
      setLoadingVehicles(true);
      const res = await axios.get('/api/vehicles', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (res.data) setVehicles(res.data);
    } catch (err) {
      console.error('Error fetching vehicles for swap tracker:', err);
    } finally {
      setLoadingVehicles(false);
    }
  };

  const reloadSwaps = () => {
    setVehicleSwaps(getAllVehicleSwaps(monthKey));
  };

  const fetchPaymentSettings = async () => {
    try {
      setLoadingSettings(true);
      const res = await axios.get('/api/settings/payment', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (res.data) {
        setUpiSettings({
          upi_id: res.data.upi_id || '',
          upi_name: res.data.upi_name || 'LocalToto',
          upi_qr_image: res.data.upi_qr_image || ''
        });
      }
    } catch (err) {
      console.error('Error fetching payment settings:', err);
    } finally {
      setLoadingSettings(false);
    }
  };

  const fetchBillingSettings = async () => {
    try {
      const res = await axios.get('/api/settings/billing', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (res.data?.weekly_payment_day) {
        setWeeklyPaymentDay(res.data.weekly_payment_day);
      }
    } catch (err) {
      console.error('Error fetching billing settings:', err);
    }
  };

  useEffect(() => {
    fetchPlans();
    fetchPaymentSettings();
    fetchBillingSettings();
    fetchVehicles();
    reloadSwaps();

    const handleSwapUpdate = () => reloadSwaps();
    const handleSettingsUpdate = (e) => {
      if (e.detail) setSwapSettings(e.detail);
    };

    window.addEventListener('lt_battery_swaps_updated', handleSwapUpdate);
    window.addEventListener('lt_battery_swap_settings_changed', handleSettingsUpdate);

    return () => {
      window.removeEventListener('lt_battery_swaps_updated', handleSwapUpdate);
      window.removeEventListener('lt_battery_swap_settings_changed', handleSettingsUpdate);
    };
  }, [monthKey]);

  const handleSaveBillingSettings = async (e) => {
    if (e) e.preventDefault();
    setSavingBillingSettings(true);
    setBillingSaveMsg(null);
    try {
      const res = await axios.put('/api/settings/billing', {
        weekly_payment_day: weeklyPaymentDay
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const savedDay = res.data?.weekly_payment_day || weeklyPaymentDay;
      setWeeklyPaymentDay(savedDay);
      window.dispatchEvent(new CustomEvent('lt_billing_settings_updated', { detail: { weekly_payment_day: savedDay } }));
      setBillingSaveMsg({
        type: 'success',
        text: `Weekly payment day updated to ${getWeeklyPaymentDayLabel(savedDay)}. All weekly assignments & renewals will now align to this schedule.`
      });
      setTimeout(() => setBillingSaveMsg(null), 5000);
    } catch (err) {
      setBillingSaveMsg({
        type: 'error',
        text: err.response?.data?.error || 'Failed to save weekly payment day setting'
      });
    } finally {
      setSavingBillingSettings(false);
    }
  };

  const handleSaveSwapSettings = (e) => {
    if (e) e.preventDefault();
    setSavingSwapSettings(true);
    setSwapSaveMsg(null);

    const saved = saveSwapSettings(swapSettings);
    if (saved) {
      setSwapSaveMsg({
        type: 'success',
        text: `Battery swap settings saved! Monthly quota set to ${saved.monthly_free_swaps} free swaps (Max limit: ${saved.monthly_max_swaps} swaps).`
      });
      setTimeout(() => setSwapSaveMsg(null), 5000);
    } else {
      setSwapSaveMsg({
        type: 'error',
        text: 'Failed to save battery swap settings.'
      });
    }
    setSavingSwapSettings(false);
  };

  const handleOpenQuickSwapUpdate = (veh) => {
    const vId = veh.id;
    const vCode = veh.model || veh.id;
    const existing = vehicleSwaps[vId] || {};
    setQuickUpdateModal({
      open: true,
      vehicleId: vId,
      vehicleCode: vCode,
      count: existing.count ?? 0,
      riderName: existing.rider_name || veh.renter || '',
      riderPhone: existing.rider_phone || veh.renter_phone || '',
      note: ''
    });
  };

  const handleSaveQuickSwapUpdate = (e) => {
    e.preventDefault();
    if (!quickUpdateModal.vehicleId) return;

    updateVehicleSwaps(quickUpdateModal.vehicleId, quickUpdateModal.count, {
      vehicleCode: quickUpdateModal.vehicleCode,
      riderName: quickUpdateModal.riderName,
      riderPhone: quickUpdateModal.riderPhone,
      note: quickUpdateModal.note || 'Manual swap count update from Settings',
      action: 'admin_manual_update'
    });

    setQuickUpdateModal({ open: false, vehicleId: '', vehicleCode: '', count: 0, riderName: '', riderPhone: '', note: '' });
    reloadSwaps();
  };

  const handleSavePaymentSettings = async (e) => {
    if (e) e.preventDefault();
    if (!upiSettings.upi_id || !upiSettings.upi_id.trim()) {
      alert('Please enter a valid UPI ID (e.g. 9113750231@oksbi)');
      return;
    }
    setSavingSettings(true);
    setPaymentSaveMsg(null);
    try {
      await axios.put('/api/settings/payment', {
        upi_id: upiSettings.upi_id.trim(),
        upi_name: (upiSettings.upi_name || 'LocalToto').trim(),
        upi_qr_image: upiSettings.upi_qr_image || ''
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setPaymentSaveMsg({
        type: 'success',
        text: 'Payment settings saved successfully! Riders will now see these UPI and QR details in the mobile app.'
      });
      setTimeout(() => setPaymentSaveMsg(null), 5000);
    } catch (err) {
      console.error('Error saving payment settings:', err);
      setPaymentSaveMsg({
        type: 'error',
        text: err.response?.data?.error || 'Failed to save payment settings'
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQrUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('qr', file);

    setUploadingQr(true);
    setPaymentSaveMsg(null);
    try {
      const res = await axios.post('/api/upload/upi-qr', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (res.data?.imageUrl) {
        setUpiSettings(prev => ({ ...prev, upi_qr_image: res.data.imageUrl }));
        setPaymentSaveMsg({
          type: 'success',
          text: 'UPI QR code image uploaded successfully and activated for the mobile app!'
        });
      }
    } catch (err) {
      console.error('Error uploading QR code:', err);
      setPaymentSaveMsg({
        type: 'error',
        text: err.response?.data?.error || 'Failed to upload QR code image'
      });
    } finally {
      setUploadingQr(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveQr = () => {
    setUpiSettings(prev => ({ ...prev, upi_qr_image: '' }));
    setPaymentSaveMsg({
      type: 'info',
      text: 'Custom QR code removed. Remember to click "Save Payment Settings" below to apply changes.'
    });
  };

  const handleAddPlan = async (e) => {
    e.preventDefault();
    try {
      await axios.post('/api/plans', newPlan, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setShowAddModal(false);
      setNewPlan({ name: '', type: 'Daily', price: '', security_deposit: '' });
      fetchPlans();
    } catch (error) {
      console.error('Error adding plan:', error);
      alert('Failed to add plan');
    }
  };

  const handleUpdatePlan = async (e) => {
    e.preventDefault();
    try {
      await axios.put(`/api/plans/${editPlan.id}`, editPlan, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setShowEditModal(false);
      setEditPlan(null);
      fetchPlans();
    } catch (error) {
      console.error('Error updating plan:', error);
      alert('Failed to update plan');
    }
  };

  const handleDeletePlan = async (id) => {
    if (!window.confirm('Are you sure you want to delete this plan?')) return;
    try {
      await axios.delete(`/api/plans/${id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      fetchPlans();
    } catch (error) {
      console.error('Error deleting plan:', error);
      alert('Failed to delete plan');
    }
  };

  // Helper for rendering QR preview image
  const resolvedQrUrl = upiSettings.upi_qr_image
    ? (upiSettings.upi_qr_image.startsWith('http')
        ? upiSettings.upi_qr_image
        : `${import.meta.env.VITE_API_URL || ''}${upiSettings.upi_qr_image.startsWith('/') ? '' : '/'}${upiSettings.upi_qr_image}`)
    : `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(
        `upi://pay?pa=${upiSettings.upi_id || '9113750231@oksbi'}&pn=${encodeURIComponent(
          upiSettings.upi_name || 'LocalToto'
        )}&cu=INR`
      )}`;

  return (
    <div style={{ animation: 'fadeIn 0.4s ease' }}>
      {/* Page Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 'bold', color: '#0f172a', margin: '0 0 6px 0' }}>
          Settings
        </h1>
        <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>
          Configure monthly battery swap limits, UPI payment details & QR code, and manage subscription rental plans.
        </p>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          style={{
            padding: '8px 16px',
            borderRadius: '10px',
            border: 'none',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            background: activeTab === 'all' ? '#0f172a' : '#f1f5f9',
            color: activeTab === 'all' ? 'white' : '#475569',
            transition: 'all 0.15s ease'
          }}
        >
          All Settings
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('billing')}
          style={{
            padding: '8px 16px',
            borderRadius: '10px',
            border: 'none',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            background: activeTab === 'billing' ? '#d97706' : '#f1f5f9',
            color: activeTab === 'billing' ? 'white' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease'
          }}
        >
          <Calendar size={16} /> Weekly Payment Day
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('swap')}
          style={{
            padding: '8px 16px',
            borderRadius: '10px',
            border: 'none',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            background: activeTab === 'swap' ? '#0284c7' : '#f1f5f9',
            color: activeTab === 'swap' ? 'white' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease'
          }}
        >
          <BatteryCharging size={16} /> Battery Swap Settings
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payment')}
          style={{
            padding: '8px 16px',
            borderRadius: '10px',
            border: 'none',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            background: activeTab === 'payment' ? '#059669' : '#f1f5f9',
            color: activeTab === 'payment' ? 'white' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease'
          }}
        >
          <QrCode size={16} /> UPI & QR Code
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          style={{
            padding: '8px 16px',
            borderRadius: '10px',
            border: 'none',
            fontSize: '13px',
            fontWeight: '700',
            cursor: 'pointer',
            background: activeTab === 'plans' ? '#7c3aed' : '#f1f5f9',
            color: activeTab === 'plans' ? 'white' : '#475569',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.15s ease'
          }}
        >
          <Tag size={16} /> Subscription Plans
        </button>
      </div>

      {/* Weekly Billing Day Settings Card */}
      {(activeTab === 'all' || activeTab === 'billing') && (
        <div
          style={{
            background: 'white',
            borderRadius: '20px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.03)',
            border: '1px solid #e2e8f0',
            padding: 'clamp(16px, 4vw, 28px)',
            marginBottom: '32px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  background: '#fffbeb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '1px solid #fde68a'
                }}
              >
                <Calendar size={22} color="#d97706" />
              </div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                  Weekly Payment Day & Cycle Schedule
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                  Choose the fixed weekly collection day for all weekly rental plans, assignments, and renewals.
                </p>
              </div>
            </div>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '20px',
                background: '#fffbeb',
                color: '#b45309',
                fontSize: '12px',
                fontWeight: '700',
                border: '1px solid #fde68a'
              }}
            >
              Active Cycle: {getWeeklyPaymentDayName(weeklyPaymentDay)}
            </span>
          </div>

          {billingSaveMsg && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '10px',
                marginBottom: '18px',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: billingSaveMsg.type === 'error' ? '#fee2e2' : '#dcfce7',
                color: billingSaveMsg.type === 'error' ? '#dc2626' : '#15803d',
                border: `1px solid ${billingSaveMsg.type === 'error' ? '#fecaca' : '#bbf7d0'}`
              }}
            >
              {billingSaveMsg.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
              <span>{billingSaveMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleSaveBillingSettings}>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '10px', textTransform: 'uppercase' }}>
                Select Weekly Payment Day *
              </label>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
                {WEEKLY_PAYMENT_DAYS.map((opt) => {
                  const isSelected = weeklyPaymentDay === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setWeeklyPaymentDay(opt.value)}
                      style={{
                        padding: '9px 14px',
                        borderRadius: '10px',
                        fontSize: '13px',
                        fontWeight: '700',
                        cursor: 'pointer',
                        border: '1.5px solid',
                        borderColor: isSelected ? '#d97706' : '#e2e8f0',
                        background: isSelected ? '#fef3c7' : '#f8fafc',
                        color: isSelected ? '#b45309' : '#475569',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px'
                }}
              >
                <div>
                  <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                    Live Schedule Preview (if vehicle assigned or renewed today)
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', marginTop: '4px' }}>
                    Next Due Date:{' '}
                    <span style={{ color: '#d97706' }}>
                      {computeNextWeeklyDueDate(new Date(), weeklyPaymentDay, 1).toLocaleDateString('en-IN', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        timeZone: 'Asia/Kolkata'
                      })}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingBillingSettings}
                  style={{
                    background: '#d97706',
                    color: 'white',
                    border: 'none',
                    padding: '11px 22px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: savingBillingSettings ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 8px rgba(217, 119, 6, 0.25)'
                  }}
                >
                  <Save size={15} />
                  <span>{savingBillingSettings ? 'Saving...' : 'Save Weekly Payment Day'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Battery Swap Settings Card */}
      {(activeTab === 'all' || activeTab === 'swap') && (
        <div
          style={{
            background: 'white',
            borderRadius: '20px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.03)',
            border: '1px solid #e2e8f0',
            padding: 'clamp(16px, 4vw, 28px)',
            marginBottom: '32px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  background: '#f0f9ff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '1px solid #bae6fd'
                }}
              >
                <BatteryCharging size={22} color="#0284c7" />
              </div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                  Battery Swap Management & Monthly Limits
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                  Set monthly free swaps included with rental subscriptions, max allowable swaps in a month, and extra swap rates.
                </p>
              </div>
            </div>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '20px',
                background: '#f0fdf4',
                color: '#16a34a',
                fontSize: '12px',
                fontWeight: '700',
                border: '1px solid #bbf7d0'
              }}
            >
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
              Active Tracker ({getMonthDisplayName(monthKey)})
            </span>
          </div>

          {swapSaveMsg && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '10px',
                marginBottom: '20px',
                fontSize: '13px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: swapSaveMsg.type === 'error' ? '#fee2e2' : '#dcfce7',
                color: swapSaveMsg.type === 'error' ? '#dc2626' : '#15803d',
                border: `1px solid ${swapSaveMsg.type === 'error' ? '#fecaca' : '#bbf7d0'}`
              }}
            >
              {swapSaveMsg.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
              <span>{swapSaveMsg.text}</span>
            </div>
          )}

          {/* Swap Configuration Form */}
          <form onSubmit={handleSaveSwapSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Monthly Free Battery Swaps *
              </label>
              <input
                required
                type="number"
                min="0"
                value={swapSettings.monthly_free_swaps}
                onChange={(e) => setSwapSettings(prev => ({ ...prev, monthly_free_swaps: e.target.value }))}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', fontWeight: '700', color: '#0369a1', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                Swaps included free per month in rental plan (default: 30)
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Max Swaps Limit in a Month *
              </label>
              <input
                required
                type="number"
                min="0"
                value={swapSettings.monthly_max_swaps}
                onChange={(e) => setSwapSettings(prev => ({ ...prev, monthly_max_swaps: e.target.value }))}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', fontWeight: '700', color: '#0f172a', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                Total swaps allowed in a month per vehicle/rider (default: 60)
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Extra Swap Charge (₹ / swap)
              </label>
              <input
                type="number"
                min="0"
                value={swapSettings.extra_swap_charge}
                onChange={(e) => setSwapSettings(prev => ({ ...prev, extra_swap_charge: e.target.value }))}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', fontWeight: '700', color: '#16a34a', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', display: 'block' }}>
                Charge applied when free quota is exceeded (default: ₹50)
              </span>
            </div>

            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
              <button
                type="submit"
                disabled={savingSwapSettings}
                style={{
                  background: '#0284c7',
                  color: 'white',
                  border: 'none',
                  padding: '11px 22px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: savingSwapSettings ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(2, 132, 199, 0.25)'
                }}
              >
                <Save size={15} />
                <span>{savingSwapSettings ? 'Saving...' : 'Save Battery Swap Settings'}</span>
              </button>
            </div>
          </form>

          {/* Quick Metrics Banner */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', background: '#f8fafc', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '24px' }}>
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>Monthly Free Quota</div>
              <div style={{ fontSize: '20px', fontWeight: '800', color: '#0284c7', marginTop: '4px' }}>
                {swapSettings.monthly_free_swaps} Swaps / Mo
              </div>
            </div>
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>Monthly Max Cap</div>
              <div style={{ fontSize: '20px', fontWeight: '800', color: '#0f172a', marginTop: '4px' }}>
                {swapSettings.monthly_max_swaps} Swaps Max
              </div>
            </div>
            <div>
              <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>Extra Swap Rate</div>
              <div style={{ fontSize: '20px', fontWeight: '800', color: '#16a34a', marginTop: '4px' }}>
                ₹{swapSettings.extra_swap_charge} / swap
              </div>
            </div>
          </div>

          {/* Fleet Monthly Battery Swaps Overview Table */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                  Fleet Vehicle Battery Swaps ({getMonthDisplayName(monthKey)})
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  Live overview of battery swaps performed by each vehicle & rider this month.
                </p>
              </div>

              <div style={{ position: 'relative', minWidth: '220px' }}>
                <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Search EV or Rider..."
                  value={swapSearchQuery}
                  onChange={(e) => setSwapSearchQuery(e.target.value)}
                  style={{ width: '100%', padding: '6px 10px 6px 30px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px', minWidth: '600px' }}>
                <thead style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: '11.5px', textTransform: 'uppercase' }}>
                  <tr>
                    <th style={{ padding: '10px 14px' }}>Vehicle</th>
                    <th style={{ padding: '10px 14px' }}>Current Rider</th>
                    <th style={{ padding: '10px 14px' }}>Swaps This Month</th>
                    <th style={{ padding: '10px 14px' }}>Free Quota Status</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicles
                    .filter(v => {
                      if (!swapSearchQuery) return true;
                      const q = swapSearchQuery.toLowerCase();
                      const vCode = (v.model || v.id || '').toLowerCase();
                      const rName = (v.renter || '').toLowerCase();
                      return vCode.includes(q) || rName.includes(q);
                    })
                    .slice(0, 30)
                    .map(v => {
                      const vId = v.id;
                      const vCode = v.model || v.id;
                      const sData = vehicleSwaps[vId] || {};
                      const count = Number(sData.count) || 0;
                      const metrics = calculateSwapMetrics(count, swapSettings);
                      const rider = sData.rider_name || v.renter || 'Idle at Stand';

                      return (
                        <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '12px 14px', fontWeight: '800', color: '#0369a1' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Bike size={15} color="#0284c7" />
                              <span>{vCode}</span>
                            </div>
                          </td>
                          <td style={{ padding: '12px 14px', color: '#334155' }}>
                            <div style={{ fontWeight: rider !== 'Idle at Stand' ? '700' : 'normal', color: rider !== 'Idle at Stand' ? '#0f172a' : '#64748b' }}>
                              {rider}
                            </div>
                            {(sData.rider_phone || v.renter_phone) && (
                              <div style={{ fontSize: '11px', color: '#64748b' }}>
                                📞 {sData.rider_phone || v.renter_phone}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <div style={{ fontWeight: '800', fontSize: '13px', color: count > swapSettings.monthly_free_swaps ? '#d97706' : '#0f172a' }}>
                              {count} Swaps
                            </div>
                            <div style={{ width: '100px', height: '5px', background: '#e2e8f0', borderRadius: '3px', marginTop: '4px', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${Math.min(100, (count / (swapSettings.monthly_free_swaps || 30)) * 100)}%`,
                                  height: '100%',
                                  background: count > swapSettings.monthly_free_swaps ? '#f59e0b' : '#10b981'
                                }}
                              />
                            </div>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            {count <= swapSettings.monthly_free_swaps ? (
                              <span style={{ background: '#dcfce7', color: '#16a34a', border: '1px solid #bbf7d0', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                                ✓ {metrics.remainingFree} Free Remaining
                              </span>
                            ) : (
                              <span style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                                +{metrics.extraSwaps} Extra (₹{metrics.extraCost})
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenQuickSwapUpdate(v)}
                              style={{
                                background: '#f0f9ff',
                                color: '#0284c7',
                                border: '1px solid #bae6fd',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '11.5px',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <Edit2 size={12} />
                              <span>Update Swaps</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  {vehicles.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>
                        Loading vehicles...
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Quick Update Swaps Modal */}
      {quickUpdateModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: '16px' }}>
          <div style={{ background: 'white', width: '100%', maxWidth: '420px', borderRadius: '14px', padding: '20px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#0f172a' }}>
                  Update Battery Swaps
                </h3>
                <span style={{ fontSize: '12px', color: '#0284c7', fontWeight: '700' }}>
                  EV {quickUpdateModal.vehicleCode} • {getMonthDisplayName(monthKey)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setQuickUpdateModal(prev => ({ ...prev, open: false }))}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveQuickSwapUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                  Number of Battery Swaps Already Done This Month
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  value={quickUpdateModal.count}
                  onChange={(e) => setQuickUpdateModal(prev => ({ ...prev, count: e.target.value }))}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1.5px solid #0284c7', fontSize: '15px', fontWeight: '800', color: '#0369a1', boxSizing: 'border-box' }}
                />
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                  Free limit: {swapSettings.monthly_free_swaps} swaps. Current status: {calculateSwapMetrics(quickUpdateModal.count, swapSettings).statusText}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                  Rider Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rahul Kumar"
                  value={quickUpdateModal.riderName}
                  onChange={(e) => setQuickUpdateModal(prev => ({ ...prev, riderName: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '4px' }}>
                  Note / Reason
                </label>
                <input
                  type="text"
                  placeholder="e.g. Manual count update at stand"
                  value={quickUpdateModal.note}
                  onChange={(e) => setQuickUpdateModal(prev => ({ ...prev, note: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => setQuickUpdateModal(prev => ({ ...prev, open: false }))}
                  style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '8px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ background: '#0284c7', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                >
                  Save Swaps Count
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Configuration Card (UPI ID & QR Code) */}
      {(activeTab === 'all' || activeTab === 'payment') && (
      <div
        style={{
          background: 'white',
          borderRadius: '20px',
          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.03)',
          border: '1px solid #e2e8f0',
          padding: 'clamp(16px, 4vw, 28px)',
          marginBottom: '36px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: '#ecfdf5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid #a7f3d0'
              }}
            >
              <QrCode size={22} color="#059669" />
            </div>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                UPI & QR Code Payment Configuration
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                These details are dynamically fetched and displayed to riders in the mobile app during checkout, dues payment, and wallet recharge.
              </p>
            </div>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '20px',
              background: '#ecfdf5',
              color: '#059669',
              fontSize: '12px',
              fontWeight: '700',
              border: '1px solid #bbf7d0'
            }}
          >
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#059669' }} />
            Active in Mobile App
          </span>
        </div>

        {paymentSaveMsg && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '10px',
              marginBottom: '20px',
              fontSize: '13px',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: paymentSaveMsg.type === 'error' ? '#fee2e2' : (paymentSaveMsg.type === 'info' ? '#e0f2fe' : '#dcfce7'),
              color: paymentSaveMsg.type === 'error' ? '#dc2626' : (paymentSaveMsg.type === 'info' ? '#0369a1' : '#15803d'),
              border: `1px solid ${paymentSaveMsg.type === 'error' ? '#fecaca' : (paymentSaveMsg.type === 'info' ? '#bae6fd' : '#bbf7d0')}`
            }}
          >
            {paymentSaveMsg.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
            <span>{paymentSaveMsg.text}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '28px', alignItems: 'start' }}>
          {/* Left Column: Form Fields */}
          <form onSubmit={handleSavePaymentSettings} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                UPI ID (VPA) <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                required
                type="text"
                placeholder="e.g. 9113750231@oksbi"
                value={upiSettings.upi_id}
                onChange={(e) => setUpiSettings({ ...upiSettings, upi_id: e.target.value })}
                disabled={loadingSettings || savingSettings}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  outline: 'none',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#0f172a',
                  background: '#f8fafc',
                  transition: 'border-color 0.2s',
                  boxSizing: 'border-box'
                }}
              />
              <span style={{ display: 'block', fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                Riders pay directly to this UPI address from PhonePe, Google Pay, Paytm, BHIM, etc.
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Payee / Business Name
              </label>
              <input
                type="text"
                placeholder="e.g. LocalToto"
                value={upiSettings.upi_name}
                onChange={(e) => setUpiSettings({ ...upiSettings, upi_name: e.target.value })}
                disabled={loadingSettings || savingSettings}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  outline: 'none',
                  fontSize: '14px',
                  fontWeight: '600',
                  color: '#0f172a',
                  background: '#f8fafc',
                  boxSizing: 'border-box'
                }}
              />
              <span style={{ display: 'block', fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                Displayed as the recipient name in UPI apps and on the mobile app's payment modal.
              </span>
            </div>

            <div style={{ marginTop: '8px' }}>
              <button
                type="submit"
                disabled={savingSettings || loadingSettings}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: '#00a66c',
                  color: 'white',
                  padding: '12px 24px',
                  borderRadius: '10px',
                  border: 'none',
                  fontWeight: '700',
                  fontSize: '14px',
                  cursor: (savingSettings || loadingSettings) ? 'not-allowed' : 'pointer',
                  opacity: (savingSettings || loadingSettings) ? 0.7 : 1,
                  boxShadow: '0 4px 12px rgba(0, 166, 108, 0.25)',
                  transition: 'background 0.2s, transform 0.1s'
                }}
              >
                {savingSettings ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" /> Saving Settings...
                  </>
                ) : (
                  <>
                    <Save size={16} /> Save Payment Settings
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Right Column: QR Code Preview & Upload */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '16px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: '14px' }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Payment QR Code
              </span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: '700',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: upiSettings.upi_qr_image ? '#dbeafe' : '#f1f5f9',
                  color: upiSettings.upi_qr_image ? '#1d4ed8' : '#64748b'
                }}
              >
                {upiSettings.upi_qr_image ? 'Custom Standee QR' : 'Auto-Generated QR'}
              </span>
            </div>

            {/* QR Image Box */}
            <div
              style={{
                width: '180px',
                height: '180px',
                background: 'white',
                borderRadius: '14px',
                border: '1.5px solid #cbd5e1',
                padding: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 10px rgba(0,0,0,0.04)',
                marginBottom: '16px',
                overflow: 'hidden'
              }}
            >
              <img
                src={resolvedQrUrl}
                alt="UPI Payment QR Code"
                style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '8px' }}
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(
                    `upi://pay?pa=${upiSettings.upi_id || '9113750231@oksbi'}&pn=${encodeURIComponent(
                      upiSettings.upi_name || 'LocalToto'
                    )}&cu=INR`
                  )}`;
                }}
              />
            </div>

            <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 16px 0', lineHeight: '18px' }}>
              {upiSettings.upi_qr_image
                ? 'Your custom merchant QR standee is active. Riders will scan this image to pay.'
                : 'Using dynamic QR generated from your UPI ID. You can optionally upload your merchant standee QR image below.'}
            </p>

            {/* Hidden File Input for QR */}
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              onChange={handleQrUpload}
              style={{ display: 'none' }}
            />

            {/* Actions for QR */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingQr || savingSettings}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#0f172a',
                  color: 'white',
                  border: 'none',
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: uploadingQr ? 'not-allowed' : 'pointer',
                  opacity: uploadingQr ? 0.7 : 1,
                  boxShadow: '0 2px 6px rgba(15,23,42,0.15)'
                }}
              >
                {uploadingQr ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" /> Uploading...
                  </>
                ) : (
                  <>
                    <Upload size={14} /> {upiSettings.upi_qr_image ? 'Replace QR Image' : 'Upload Standee QR'}
                  </>
                )}
              </button>

              {upiSettings.upi_qr_image && (
                <button
                  type="button"
                  onClick={handleRemoveQr}
                  disabled={uploadingQr || savingSettings}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: '#fee2e2',
                    color: '#dc2626',
                    border: 'none',
                    padding: '9px 14px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  <Trash2 size={14} /> Remove Custom QR
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Subscription Plans Section */}
      {(activeTab === 'all' || activeTab === 'plans') && (
      <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <div>
          <h2 style={{ fontSize: '22px', fontWeight: 'bold', color: '#0f172a', margin: '0 0 4px 0' }}>
            Subscription Plans
          </h2>
          <p style={{ margin: 0, color: '#64748b', fontSize: '13px' }}>
            Create and manage rental packages available for rider subscriptions.
          </p>
        </div>
        <button 
          onClick={() => setShowAddModal(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: '#3b82f6',
            color: 'white',
            padding: '10px 18px',
            borderRadius: '10px',
            border: 'none',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'transform 0.2s, boxShadow 0.2s',
            boxShadow: '0 4px 12px rgba(59, 130, 246, 0.25)'
          }}
        >
          <Plus size={18} /> Add Plan
        </button>
      </div>

      <div style={{ background: 'white', borderRadius: '20px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.02)', border: '1px solid #f1f5f9', overflow: 'hidden' }}>
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead style={{ background: '#fafafa', color: '#64748b', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            <tr>
              <th style={{ padding: '16px 24px', fontWeight: '600' }}>Plan Name</th>
              <th style={{ padding: '16px 24px', fontWeight: '600' }}>Type</th>
              <th style={{ padding: '16px 24px', fontWeight: '600' }}>Price</th>
              <th style={{ padding: '16px 24px', fontWeight: '600' }}>Security Deposit</th>
              <th style={{ padding: '16px 24px', fontWeight: '600', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {plans.map(plan => (
              <tr key={plan.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                <td style={{ padding: '20px 24px', fontWeight: '700', color: '#0f172a' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Tag size={16} color="#94a3b8" /> {plan.name}
                  </div>
                </td>
                <td style={{ padding: '20px 24px', color: '#475569' }}>{plan.type}</td>
                <td style={{ padding: '20px 24px', color: '#0f172a', fontWeight: '600' }}>₹{plan.price}</td>
                <td style={{ padding: '20px 24px', color: '#0f172a', fontWeight: '600' }}>₹{plan.security_deposit}</td>
                <td style={{ padding: '20px 24px', textAlign: 'right' }}>
                  <button 
                    onClick={() => {
                      setEditPlan(plan);
                      setShowEditModal(true);
                    }}
                    style={{ background: '#f1f5f9', color: '#475569', border: 'none', padding: '6px 12px', borderRadius: '6px', fontWeight: '600', cursor: 'pointer', marginRight: '8px' }}
                  >
                    Edit
                  </button>
                  <button 
                    onClick={() => handleDeletePlan(plan.id)}
                    style={{ background: '#fee2e2', color: '#dc2626', border: 'none', padding: '6px 12px', borderRadius: '6px', fontWeight: '600', cursor: 'pointer' }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {plans.length === 0 && !loading && (
              <tr>
                <td colSpan="5" style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>No plans found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </div>
      )}

      {/* Add Plan Modal */}
      {showAddModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 100 }}>
          <div style={{ background: 'white', borderRadius: '16px', padding: '32px', width: '100%', maxWidth: '500px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 'bold' }}>Add New Plan</h2>
              <button onClick={() => setShowAddModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={24} color="#64748b" /></button>
            </div>
            
            <form onSubmit={handleAddPlan} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Plan Name</label>
                <input required type="text" placeholder="e.g. Premium Monthly" value={newPlan.name} onChange={e => setNewPlan({...newPlan, name: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Type</label>
                <select value={newPlan.type} onChange={e => setNewPlan({...newPlan, type: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none', background: 'white' }}>
                  <option value="Daily">Daily</option>
                  <option value="Weekly">Weekly</option>
                  <option value="Monthly">Monthly</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '16px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Price (₹)</label>
                  <input required type="number" placeholder="0" value={newPlan.price} onChange={e => setNewPlan({...newPlan, price: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none' }} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Security Deposit (₹)</label>
                  <input required type="number" placeholder="0" value={newPlan.security_deposit} onChange={e => setNewPlan({...newPlan, security_deposit: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none' }} />
                </div>
              </div>

              <button type="submit" style={{ marginTop: '16px', background: '#0f172a', color: 'white', padding: '14px', borderRadius: '8px', fontWeight: 'bold', border: 'none', cursor: 'pointer' }}>
                Create Plan
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Plan Modal */}
      {showEditModal && editPlan && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 100 }}>
          <div style={{ background: 'white', borderRadius: '16px', padding: '32px', width: '100%', maxWidth: '500px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 'bold' }}>Edit Plan</h2>
              <button onClick={() => setShowEditModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={24} color="#64748b" /></button>
            </div>
            
            <form onSubmit={handleUpdatePlan} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Plan Name</label>
                <input required type="text" placeholder="e.g. Premium Monthly" value={editPlan.name} onChange={e => setEditPlan({...editPlan, name: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Type</label>
                <select value={editPlan.type} onChange={e => setEditPlan({...editPlan, type: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none', background: 'white' }}>
                  <option value="Daily">Daily</option>
                  <option value="Weekly">Weekly</option>
                  <option value="Monthly">Monthly</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '16px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Price (₹)</label>
                  <input required type="number" placeholder="0" value={editPlan.price} onChange={e => setEditPlan({...editPlan, price: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none' }} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Security Deposit (₹)</label>
                  <input required type="number" placeholder="0" value={editPlan.security_deposit} onChange={e => setEditPlan({...editPlan, security_deposit: e.target.value})} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none' }} />
                </div>
              </div>

              <button type="submit" style={{ marginTop: '16px', background: '#0f172a', color: 'white', padding: '14px', borderRadius: '8px', fontWeight: 'bold', border: 'none', cursor: 'pointer' }}>
                Save Changes
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
