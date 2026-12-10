import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Calendar, Clock, CreditCard, Filter, Search, Bike, User, ShieldCheck, 
  CheckCircle2, RotateCcw, XCircle, RefreshCw, ChevronRight, Zap, 
  Plus, Edit3, Trash2, X, AlertCircle, Settings, Check, FileText,
  Layers, List, ChevronDown, ChevronUp, MapPin, Phone
} from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import ReceiptModal from '../components/ReceiptModal';
import { computeCycleNextDueDate, getWeeklyPaymentDayName } from '../utils/billingCycle';

export default function Rentals() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [rentals, setRentals] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [users, setUsers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [vehicleFilter, setVehicleFilter] = useState('all');

  // Receipt Modal State
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [selectedReceiptData, setSelectedReceiptData] = useState(null);

  // Modal State for Record / Edit Rental
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit'
  const [editingRentalId, setEditingRentalId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [weeklyPaymentDay, setWeeklyPaymentDay] = useState('tuesday');

  // Form State
  const [formData, setFormData] = useState({
    user_id: '',
    vehicle_id: '',
    plan_id: '',
    start_time: '',
    end_time: '',
    total_cost: '230.00',
    next_payment_date: '',
    status: 'active'
  });

  const fetchRentals = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL || ''}/api/rentals`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setRentals(response.data);
    } catch (error) {
      console.error('Error fetching rentals:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchAuxData = async () => {
    if (!token) return;
    try {
      const [vRes, uRes, pRes, cfgRes] = await Promise.all([
        axios.get(`${import.meta.env.VITE_API_URL || ''}/api/vehicles`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(`${import.meta.env.VITE_API_URL || ''}/api/users`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(`${import.meta.env.VITE_API_URL || ''}/api/plans`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(`${import.meta.env.VITE_API_URL || ''}/api/config/public`).catch(() => ({ data: {} }))
      ]);
      setVehicles(vRes.data);
      setUsers(uRes.data);
      setPlans(pRes.data);
      if (cfgRes?.data?.weekly_payment_day) {
        setWeeklyPaymentDay(cfgRes.data.weekly_payment_day);
      }
    } catch (error) {
      console.error('Error fetching auxiliary data:', error);
    }
  };

  useEffect(() => {
    if (token) {
      fetchRentals();
      fetchAuxData();
    }
  }, [token]);

  // Format ISO date to datetime-local input string YYYY-MM-DDTHH:mm
  const formatForDateTimeLocal = (dateString) => {
    if (!dateString) return '';
    try {
      const d = new Date(dateString);
      if (isNaN(d.getTime())) return '';
      const pad = (n) => String(n).padStart(2, '0');
      const year = d.getFullYear();
      const month = pad(d.getMonth() + 1);
      const day = pad(d.getDate());
      const hours = pad(d.getHours());
      const minutes = pad(d.getMinutes());
      return `${year}-${month}-${day}T${hours}:${minutes}`;
    } catch {
      return '';
    }
  };

  // Format ISO date to date input string YYYY-MM-DD
  const formatForDateLocal = (dateString) => {
    if (!dateString) return '';
    try {
      const d = new Date(dateString);
      if (isNaN(d.getTime())) return '';
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    } catch {
      return '';
    }
  };

  // Open modal to record new rental
  const handleOpenCreateModal = () => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const nowStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    
    // Default next payment aligned with configured Weekly Payment Day (or plan type)
    const defaultPlan = plans.length > 0 ? plans[0] : null;
    const nextPay = computeCycleNextDueDate({
      baseDate: now,
      planType: defaultPlan?.type || 'weekly',
      weeklyPaymentDay,
      cyclesCount: 1
    });
    const nextPayStr = `${nextPay.getFullYear()}-${pad(nextPay.getMonth() + 1)}-${pad(nextPay.getDate())}`;

    setFormData({
      user_id: users.length > 0 ? String(users[0].raw_id || users[0].user_id || users[0].id) : '',
      vehicle_id: vehicles.length > 0 ? vehicles[0].id : '',
      plan_id: plans.length > 0 ? String(plans[0].id) : '',
      start_time: nowStr,
      end_time: '',
      total_cost: plans.length > 0 ? plans[0].price : '230.00',
      next_payment_date: nextPayStr,
      status: 'active'
    });
    setModalMode('create');
    setEditingRentalId(null);
    setModalOpen(true);
  };

  // Open modal to edit existing rental
  const handleOpenEditModal = (rental) => {
    setFormData({
      user_id: rental.user_id ? String(rental.user_id) : '',
      vehicle_id: rental.vehicle_id || '',
      plan_id: rental.plan_id && plans.some(p => String(p.id) === String(rental.plan_id))
        ? String(rental.plan_id)
        : (plans.length > 0 ? String(plans[0].id) : ''),
      start_time: formatForDateTimeLocal(rental.raw_start_time),
      end_time: formatForDateTimeLocal(rental.raw_end_time),
      total_cost: rental.raw_total_cost !== undefined ? String(rental.raw_total_cost) : '',
      next_payment_date: formatForDateLocal(rental.raw_next_payment_date),
      status: rental.status || 'active'
    });
    setModalMode('edit');
    setEditingRentalId(rental.id);
    setModalOpen(true);
  };

  // Plan selection helper
  const handlePlanChange = (planId) => {
    const selectedPlan = plans.find(p => String(p.id) === String(planId));
    setFormData(prev => {
      const base = prev.start_time ? new Date(prev.start_time) : new Date();
      const nextDue = computeCycleNextDueDate({
        baseDate: isNaN(base.getTime()) ? new Date() : base,
        planType: selectedPlan?.type || 'weekly',
        weeklyPaymentDay,
        cyclesCount: 1
      });
      return {
        ...prev,
        plan_id: planId,
        total_cost: selectedPlan ? selectedPlan.price : prev.total_cost,
        ...(modalMode === 'create' ? { next_payment_date: formatForDateLocal(nextDue.toISOString()) } : {})
      };
    });
  };

  // Form Submission
  const handleSaveRental = async (e) => {
    e.preventDefault();
    if (!formData.user_id) {
      alert('Please select a rider / user.');
      return;
    }

    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await axios.post(
          `${import.meta.env.VITE_API_URL || ''}/api/rentals/record`,
          formData,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        alert('Rental booking created and fleet database updated successfully!');
      } else {
        await axios.put(
          `${import.meta.env.VITE_API_URL || ''}/api/rentals/${editingRentalId}`,
          formData,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        alert('Rental record updated successfully!');
      }
      setModalOpen(false);
      fetchRentals();
      fetchAuxData();
    } catch (error) {
      alert('Error saving rental: ' + (error.response?.data?.error || error.message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRental = async (id) => {
    if (!window.confirm(`Are you sure you want to cancel / terminate rental #${id}? Any assigned EV will be set back to available.`)) return;
    try {
      await axios.post(`${import.meta.env.VITE_API_URL || ''}/api/rentals/${id}/cancel`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('Rental cancelled successfully.');
      fetchRentals();
      fetchAuxData();
    } catch (error) {
      alert('Error cancelling rental: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleConfirmReturn = async (id) => {
    const targetRental = rentals.find(r => r.id === id);
    if (!window.confirm(`Confirm that vehicle for rental #${id} has been received? It will be marked as available for new bookings.`)) return;
    try {
      await axios.post(`${import.meta.env.VITE_API_URL || ''}/api/rentals/${id}/confirm-return`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchRentals();
      fetchAuxData();
      
      if (targetRental && targetRental.user_id) {
        if (window.confirm('EV return confirmed! Vehicle is now marked available.\n\nWould you like to issue the NOC Certificate & settle the security deposit for this rider now?')) {
          navigate(`/users?riderId=${targetRental.user_id}&tab=noc`);
          return;
        }
      }
      alert('EV return confirmed! Vehicle is now available for new bookings.');
    } catch (error) {
      alert('Error confirming return: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDeleteRental = async (id) => {
    if (!window.confirm(`Are you sure you want to permanently delete rental record #${id}? This will remove it from the system.`)) return;
    try {
      await axios.delete(`${import.meta.env.VITE_API_URL || ''}/api/rentals/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('Rental record deleted.');
      fetchRentals();
      fetchAuxData();
    } catch (error) {
      alert('Error deleting rental: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleOpenReceipt = (rental) => {
    setSelectedReceiptData({
      receiptNumber: `REC-${String(rental.id).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`,
      date: rental.startTime ? rental.startTime.split(' ')[0] : new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      riderName: rental.user_name,
      riderPhone: rental.user_phone,
      riderEmail: rental.user_email,
      riderId: rental.user_id,
      vehicleModel: rental.vehicle_model,
      vehicleId: rental.vehicle_id,
      planName: rental.plan_name,
      planType: rental.plan_type,
      startDate: rental.startTime,
      endDate: rental.endTime,
      nextDueDate: rental.next_payment_date,
      amountPaid: rental.raw_total_cost || 0,
      depositAmount: rental.deposit ? String(rental.deposit).replace(/[^0-9.]/g, '') : null,
      paymentMode: 'Cash / UPI Admin Record',
      type: 'rental'
    });
    setReceiptModalOpen(true);
  };

  // State for View Mode: 'by-vehicle' (grouped) vs 'all' (chronological)
  const [viewMode, setViewMode] = useState('by-vehicle');
  const [expandedVehicles, setExpandedVehicles] = useState({});

  const toggleVehicleExpand = (vehId) => {
    setExpandedVehicles(prev => ({
      ...prev,
      [vehId]: prev[vehId] !== undefined ? !prev[vehId] : false
    }));
  };

  // Fleet summary stats (Single Source of Truth)
  const uniqueVehicles = useMemo(() => {
    const seen = new Set();
    const list = [];
    vehicles.forEach(v => {
      if (v && v.id && !seen.has(v.id)) {
        seen.add(v.id);
        list.push(v);
      }
    });
    return list;
  }, [vehicles]);

  const totalFleetCount = uniqueVehicles.length;
  const activeRentalsCount = rentals.filter(r => r.status === 'active' || r.status === 'in_use').length;
  const availableBikesCount = uniqueVehicles.filter(v => v.status === 'available' && !v.renter).length;
  const totalRentCollectedSum = rentals
    .filter(r => r.status !== 'cancelled')
    .reduce((acc, r) => acc + (parseFloat(r.raw_total_cost) || 0), 0);

  // Filtered rentals
  const filteredRentals = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const selectedVeh = uniqueVehicles.find(v => v.id === vehicleFilter || v.model === vehicleFilter);

    return rentals.filter(r => {
      const matchesSearch = !q || (
        (r.user_name || '').toLowerCase().includes(q) ||
        (r.user_phone || '').includes(q) ||
        (r.user_email || '').toLowerCase().includes(q) ||
        (r.vehicle_id || '').toLowerCase().includes(q) ||
        (r.vehicle_model || '').toLowerCase().includes(q) ||
        (r.id || '').toLowerCase().includes(q)
      );

      const matchesStatus = 
        statusFilter === 'all' || 
        (statusFilter === 'active' && (r.status === 'active' || r.status === 'in_use')) ||
        (statusFilter === 'completed' && r.status === 'completed') ||
        (statusFilter === 'pending_return' && r.status === 'pending_return') ||
        (statusFilter === 'pending_assignment' && r.status === 'pending_assignment') ||
        (statusFilter === 'cancelled' && r.status === 'cancelled');

      const matchesVehicle = 
        vehicleFilter === 'all' || 
        r.vehicle_id === vehicleFilter || 
        r.vehicle_model === vehicleFilter ||
        (selectedVeh && (r.vehicle_id === selectedVeh.id || r.vehicle_id === selectedVeh.model || r.vehicle_model === selectedVeh.model));

      return matchesSearch && matchesStatus && matchesVehicle;
    });
  }, [rentals, searchQuery, statusFilter, vehicleFilter, uniqueVehicles]);

  // Group rentals by vehicle
  const rentalsByVehicle = useMemo(() => {
    const map = new Map();

    // 1. Initialize every vehicle from the fleet
    uniqueVehicles.forEach(v => {
      map.set(v.id, {
        vehicle: v,
        rentals: []
      });
    });

    // 2. Put rentals into corresponding vehicle bucket
    filteredRentals.forEach(rental => {
      let matchedId = null;
      for (const v of uniqueVehicles) {
        if (rental.vehicle_id === v.id || rental.vehicle_id === v.model || rental.vehicle_model === v.model) {
          matchedId = v.id;
          break;
        }
      }

      if (matchedId && map.has(matchedId)) {
        map.get(matchedId).rentals.push(rental);
      } else {
        const key = rental.vehicle_id || 'unassigned';
        if (!map.has(key)) {
          map.set(key, {
            vehicle: {
              id: key,
              model: rental.vehicle_model || (rental.vehicle_id ? `EV ${rental.vehicle_id}` : 'Unassigned EV'),
              type: rental.vehicle_type || 'Electric Scooter',
              status: 'pending_assignment',
              location: rental.vehicle_location || 'Khajpura'
            },
            rentals: []
          });
        }
        map.get(key).rentals.push(rental);
      }
    });

    // 3. Sort rentals within each vehicle bucket by start_time descending
    for (const item of map.values()) {
      item.rentals.sort((a, b) => {
        const tA = a.raw_start_time ? new Date(a.raw_start_time).getTime() : 0;
        const tB = b.raw_start_time ? new Date(b.raw_start_time).getTime() : 0;
        return tB - tA;
      });
    }

    let result = Array.from(map.values());

    // If a vehicle is selected in vehicleFilter, only show that vehicle
    if (vehicleFilter !== 'all') {
      const selectedVeh = uniqueVehicles.find(v => v.id === vehicleFilter || v.model === vehicleFilter);
      result = result.filter(item => {
        const v = item.vehicle;
        return v.id === vehicleFilter || v.model === vehicleFilter ||
          (selectedVeh && (v.id === selectedVeh.id || v.model === selectedVeh.model));
      });
    }

    // If searching or filtering by status, hide vehicles with 0 matching rentals (unless searching vehicle name)
    if (searchQuery || statusFilter !== 'all') {
      result = result.filter(item => {
        if (item.rentals.length > 0) return true;
        if (statusFilter === 'all' && searchQuery) {
          const q = searchQuery.toLowerCase().trim();
          return (item.vehicle.model || '').toLowerCase().includes(q) || (item.vehicle.id || '').toLowerCase().includes(q);
        }
        return false;
      });
    }

    return result;
  }, [uniqueVehicles, filteredRentals, vehicleFilter, searchQuery, statusFilter]);

  return (
    <div style={{ animation: 'fadeIn 0.4s ease', paddingBottom: '40px' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 'bold', color: '#0f172a', margin: '0 0 4px 0' }}>All Rentals & Fleet History</h1>
          <p style={{ color: '#64748b', margin: 0 }}>Manage live active rentals, past backdated bookings, and assign bikes to riders.</p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            onClick={fetchRentals}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'white', border: '1px solid #cbd5e1', padding: '10px 16px', borderRadius: '10px', fontWeight: '600', color: '#0f172a', cursor: 'pointer' }}
          >
            <RefreshCw size={16} /> Refresh
          </button>
          
          <button 
            onClick={handleOpenCreateModal}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '8px', 
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', 
              color: 'white', 
              border: 'none', 
              padding: '10px 20px', 
              borderRadius: '10px', 
              fontWeight: '700', 
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)'
            }}
          >
            <Plus size={18} /> Record / Assign Rental
          </button>
        </div>
      </div>

      {/* Fleet Summary Metrics Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid #f1f5f9', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '13px', fontWeight: '600' }}>
            <span>Total Fleet Size</span>
            <Bike size={20} color="#6366f1" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', marginTop: '8px' }}>
            {totalFleetCount} <span style={{ fontSize: '14px', fontWeight: '600', color: '#64748b' }}>Bikes</span>
          </div>
        </div>

        <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid #f1f5f9', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#166534', fontSize: '13px', fontWeight: '700' }}>
            <span>Currently On Rent</span>
            <Zap size={20} color="#16a34a" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: '800', color: '#15803d', marginTop: '8px' }}>
            {activeRentalsCount} <span style={{ fontSize: '14px', fontWeight: '600', color: '#16a34a' }}>Active Rides</span>
          </div>
        </div>

        <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid #f1f5f9', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#1e40af', fontSize: '13px', fontWeight: '700' }}>
            <span>Available in Hand</span>
            <CheckCircle2 size={20} color="#2563eb" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: '800', color: '#1d4ed8', marginTop: '8px' }}>
            {availableBikesCount} <span style={{ fontSize: '14px', fontWeight: '600', color: '#3b82f6' }}>Ready to Rent</span>
          </div>
        </div>

        <div style={{ background: 'white', padding: '20px', borderRadius: '16px', border: '1px solid #f1f5f9', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '13px', fontWeight: '600' }}>
            <span>Total Rent Volume</span>
            <CreditCard size={20} color="#059669" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', marginTop: '8px' }}>
            ₹{totalRentCollectedSum.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div style={{ background: 'white', padding: '16px 20px', borderRadius: '16px', border: '1px solid #f1f5f9', display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
        {/* Search */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '8px 16px', minWidth: '280px', flex: 1 }}>
          <Search size={18} color="#94a3b8" />
          <input 
            type="text" 
            placeholder="Search by rider name, phone, vehicle number, or rental #..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', fontSize: '14px', color: '#0f172a' }}
          />
        </div>

        {/* Vehicle Filter Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Bike size={16} color="#64748b" />
          <select 
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            style={{ 
              padding: '8px 12px', 
              borderRadius: '8px', 
              border: '1px solid #cbd5e1', 
              background: '#f8fafc', 
              fontSize: '13px', 
              fontWeight: '600', 
              color: '#0f172a',
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            <option value="all">All Vehicles ({uniqueVehicles.length} Fleet)</option>
            {uniqueVehicles.map(v => (
              <option key={v.id} value={v.id}>
                {v.model || v.id} {v.renter ? `• Rented (${v.renter})` : '• Available'}
              </option>
            ))}
          </select>
        </div>

        {/* View Mode Switcher */}
        <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '10px', padding: '4px', gap: '4px' }}>
          <button
            onClick={() => setViewMode('by-vehicle')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '8px',
              border: 'none',
              fontSize: '12px',
              fontWeight: '700',
              cursor: 'pointer',
              background: viewMode === 'by-vehicle' ? '#0f172a' : 'transparent',
              color: viewMode === 'by-vehicle' ? '#ffffff' : '#64748b',
              transition: 'all 0.2s ease'
            }}
          >
            <Layers size={14} /> By Vehicle Records
          </button>
          <button
            onClick={() => setViewMode('all')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '8px',
              border: 'none',
              fontSize: '12px',
              fontWeight: '700',
              cursor: 'pointer',
              background: viewMode === 'all' ? '#0f172a' : 'transparent',
              color: viewMode === 'all' ? '#ffffff' : '#64748b',
              transition: 'all 0.2s ease'
            }}
          >
            <List size={14} /> All Records ({filteredRentals.length})
          </button>
        </div>

        {/* Status Filter Tabs */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: 'All' },
            { id: 'active', label: 'Active Rides' },
            { id: 'completed', label: 'Completed / Past' },
            { id: 'pending_assignment', label: 'Pending Assign' },
            { id: 'pending_return', label: 'Return Pending' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: 'none',
                fontWeight: '700',
                fontSize: '12px',
                cursor: 'pointer',
                background: statusFilter === tab.id ? '#0f172a' : '#f1f5f9',
                color: statusFilter === tab.id ? '#ffffff' : '#64748b',
                transition: 'all 0.2s ease'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>      {/* View Mode: Group by Vehicle Records */}
      {viewMode === 'by-vehicle' ? (
        <div style={{ display: 'grid', gap: '20px' }}>
          {rentalsByVehicle.length === 0 && !loading ? (
            <div style={{ padding: '48px', textAlign: 'center', background: 'white', borderRadius: '20px', color: '#64748b', border: '1px solid #f1f5f9' }}>
              <Bike size={44} color="#94a3b8" style={{ marginBottom: '12px', opacity: 0.5 }} />
              <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#0f172a', margin: '0 0 4px 0' }}>No Vehicle Rental Records Found</h3>
              <p style={{ margin: '0 0 16px 0', fontSize: '13px' }}>Try resetting your vehicle or search filter.</p>
            </div>
          ) : (
            rentalsByVehicle.map(({ vehicle: v, rentals: vRentals }) => {
              const isExpanded = expandedVehicles[v.id] !== false; // default open
              const isRented = v.status === 'rented' || v.status === 'in_use' || Boolean(v.renter);
              const totalCollected = vRentals
                .filter(r => r.status !== 'cancelled')
                .reduce((sum, r) => sum + (parseFloat(r.raw_total_cost) || 0), 0);

              return (
                <div 
                  key={v.id}
                  style={{
                    background: 'white',
                    borderRadius: '20px',
                    border: isRented ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                    boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)',
                    overflow: 'hidden'
                  }}
                >
                  {/* Vehicle Header */}
                  <div
                    onClick={() => toggleVehicleExpand(v.id)}
                    style={{
                      padding: '18px 24px',
                      background: isRented ? 'linear-gradient(to right, #f0fdf4, #ffffff)' : '#f8fafc',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '16px',
                      borderBottom: isExpanded && vRentals.length > 0 ? '1px solid #f1f5f9' : 'none'
                    }}
                  >
                    {/* Left: Vehicle Badge & Stand */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: isRented ? '#16a34a' : '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                        <Bike size={22} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                            {v.model || v.id}
                          </h3>
                          {v.id !== v.model && (
                            <span style={{ fontSize: '11px', color: '#64748b', background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px', fontWeight: '600' }}>
                              ID: {v.id}
                            </span>
                          )}
                          {isRented ? (
                            <span style={{ fontSize: '11px', fontWeight: '700', background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              ● Rented (In-Use)
                            </span>
                          ) : v.status === 'maintenance' ? (
                            <span style={{ fontSize: '11px', fontWeight: '700', background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '12px' }}>
                              Maintenance
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', fontWeight: '700', background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '12px' }}>
                              Available at Stand
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span>📍 {v.location || 'Khajpura'}</span>
                          <span>•</span>
                          <span>{v.type || 'Electric Scooter'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Center: Current Rider */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {v.renter ? (
                        <div style={{ background: 'white', padding: '6px 14px', borderRadius: '10px', border: '1px solid #bbf7d0', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
                          <div style={{ fontSize: '10px', color: '#15803d', fontWeight: '800', textTransform: 'uppercase' }}>Current Active Rider</div>
                          <div style={{ fontSize: '13px', fontWeight: '800', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <User size={13} color="#16a34a" /> {v.renter}
                          </div>
                          {v.renter_phone && (
                            <div style={{ fontSize: '11px', color: '#64748b' }}>📞 {v.renter_phone}</div>
                          )}
                        </div>
                      ) : (
                        <div style={{ background: 'white', padding: '6px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '12px', fontWeight: '600' }}>
                          No Active Rider (Idle)
                        </div>
                      )}
                    </div>

                    {/* Right: Metrics & Toggle */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', textTransform: 'uppercase' }}>Rental Records</div>
                        <div style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a' }}>
                          {vRentals.length} {vRentals.length === 1 ? 'Record' : 'Records'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#059669', fontWeight: '700' }}>
                          ₹{totalCollected.toLocaleString('en-IN')} Total Rent
                        </div>
                      </div>

                      <div style={{ width: '32px', height: '32px', borderRadius: '16px', background: 'white', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
                        {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Rental Records for this Vehicle */}
                  {isExpanded && (
                    <div>
                      {vRentals.length === 0 ? (
                        <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                          No rental bookings on record for this vehicle.
                        </div>
                      ) : (
                        <div style={{ display: 'grid' }}>
                          {vRentals.map(rental => {
                            const isActive = rental.status === 'active' || rental.status === 'in_use';
                            const isCompleted = rental.status === 'completed';
                            const isPendingReturn = rental.status === 'pending_return';
                            const isPendingAssignment = rental.status === 'pending_assignment';
                            const isCancelled = rental.status === 'cancelled';

                            return (
                              <div 
                                key={rental.id}
                                style={{
                                  padding: '16px 24px',
                                  display: 'grid',
                                  gridTemplateColumns: '1.3fr 1.6fr 1.1fr 1fr auto',
                                  gap: '16px',
                                  alignItems: 'center',
                                  borderTop: '1px solid #f8fafc',
                                  background: isActive ? '#fcfdfd' : 'white',
                                  transition: 'background 0.2s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                                onMouseLeave={(e) => e.currentTarget.style.background = isActive ? '#fcfdfd' : 'white'}
                              >
                                {/* Rider Details */}
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <div style={{ fontWeight: '800', color: '#0f172a', fontSize: '14px' }}>{rental.user_name}</div>
                                    <span style={{ fontSize: '11px', color: '#64748b', fontFamily: 'monospace' }}>#{rental.id}</span>
                                  </div>
                                  <div style={{ fontSize: '12px', color: '#475569', fontWeight: '500' }}>📞 {rental.user_phone}</div>
                                  {rental.user_email && rental.user_email !== 'N/A' && (
                                    <div style={{ fontSize: '11px', color: '#94a3b8' }}>✉ {rental.user_email}</div>
                                  )}
                                </div>

                                {/* Date, Time & Duration */}
                                <div>
                                  <div style={{ fontSize: '12px', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                                    <Calendar size={13} color="#64748b" />
                                    <span style={{ color: '#64748b' }}>Start:</span>
                                    <span style={{ fontWeight: '700' }}>{rental.startTime}</span>
                                  </div>
                                  <div style={{ fontSize: '12px', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                                    <Clock size={13} color="#64748b" />
                                    <span style={{ color: '#64748b' }}>End:</span>
                                    <span style={{ fontWeight: '700', color: isCompleted ? '#0f172a' : isActive ? '#15803d' : '#64748b' }}>
                                      {rental.endTime}
                                    </span>
                                  </div>
                                  <div style={{ fontSize: '11px', color: '#1d7afc', fontWeight: '700', marginLeft: '19px' }}>
                                    ⏱ Duration: {rental.duration}
                                    {rental.next_payment_date && (
                                      <span style={{ marginLeft: '8px', color: '#d97706' }}>• Next Due: {rental.next_payment_date}</span>
                                    )}
                                  </div>
                                </div>

                                {/* Plan & Pricing */}
                                <div>
                                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a' }}>{rental.plan_name}</div>
                                  <div style={{ fontSize: '11px', color: '#64748b' }}>{rental.plan_type}</div>
                                </div>

                                {/* Financials & Status */}
                                <div>
                                  <div style={{ fontSize: '14px', fontWeight: '800', color: '#059669' }}>
                                    {rental.rentCollected}
                                  </div>
                                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                                    Deposit: {rental.deposit}
                                  </div>
                                  <div style={{ marginTop: '3px' }}>
                                    <span style={{ 
                                      background: isActive ? '#dcfce7' : isPendingReturn ? '#e0f2fe' : isPendingAssignment ? '#fef3c7' : isCancelled ? '#fee2e2' : '#f1f5f9', 
                                      color: isActive ? '#15803d' : isPendingReturn ? '#0284c7' : isPendingAssignment ? '#d97706' : isCancelled ? '#dc2626' : '#475569',
                                      padding: '2px 8px', borderRadius: '12px', fontWeight: '700', fontSize: '10px', textTransform: 'uppercase'
                                    }}>
                                      {isActive ? '● Active' : isPendingReturn ? 'Return Pending' : isPendingAssignment ? 'Pending Assign' : isCancelled ? 'Cancelled' : 'Completed'}
                                    </span>
                                  </div>
                                </div>

                                {/* Actions */}
                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', justifyContent: 'flex-end' }}>
                                  <button
                                    onClick={() => handleOpenReceipt(rental)}
                                    title="Official Printable Receipt"
                                    style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '5px 8px', borderRadius: '6px', fontWeight: '700', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
                                  >
                                    <FileText size={12} /> Receipt
                                  </button>
                                  <button
                                    onClick={() => handleOpenEditModal(rental)}
                                    title="Edit Booking"
                                    style={{ background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', padding: '5px 8px', borderRadius: '6px', fontWeight: '700', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
                                  >
                                    <Edit3 size={12} /> Edit
                                  </button>
                                  {isPendingReturn && (
                                    <button
                                      onClick={() => handleConfirmReturn(rental.id)}
                                      style={{ background: '#00a66c', color: 'white', border: 'none', padding: '5px 8px', borderRadius: '6px', fontWeight: '700', fontSize: '11px', cursor: 'pointer' }}
                                    >
                                      ✓ Return
                                    </button>
                                  )}
                                  {(isActive || isPendingAssignment || isPendingReturn) && (
                                    <button
                                      onClick={() => handleCancelRental(rental.id)}
                                      style={{ background: '#fee2e2', color: '#dc2626', border: 'none', padding: '5px 8px', borderRadius: '6px', fontWeight: '700', fontSize: '11px', cursor: 'pointer' }}
                                    >
                                      Cancel
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleDeleteRental(rental.id)}
                                    title="Delete"
                                    style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', padding: '5px 7px', borderRadius: '6px', cursor: 'pointer' }}
                                  >
                                    <Trash2 size={12} />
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
              );
            })
          )}
        </div>
      ) : (
        /* View Mode: Flat Chronological List */
        <div style={{ display: 'grid', gap: '16px' }}>
          {filteredRentals.map(rental => {
            const isActive = rental.status === 'active' || rental.status === 'in_use';
            const isPendingReturn = rental.status === 'pending_return';
            const isPendingAssignment = rental.status === 'pending_assignment';
            const isCancelled = rental.status === 'cancelled';
            const isCompleted = rental.status === 'completed';

            return (
              <div 
                key={rental.id} 
                style={{ 
                  background: 'white', 
                  borderRadius: '18px', 
                  padding: '22px 26px', 
                  boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)', 
                  border: '1px solid #f1f5f9',
                  display: 'grid',
                  gridTemplateColumns: '1.4fr 1.3fr 1.5fr 1fr auto',
                  gap: '20px',
                  alignItems: 'center'
                }}
              >
                {/* Column 1: Rider / Person Details */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '17px', background: 'rgba(29, 122, 252, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <User size={16} color="#1d7afc" />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a', margin: 0 }}>{rental.user_name}</h3>
                      <div style={{ fontSize: '11px', color: '#64748b', fontFamily: 'monospace' }}>#{rental.id}</div>
                    </div>
                  </div>
                  <div style={{ fontSize: '13px', color: '#475569', fontWeight: '600' }}>📞 {rental.user_phone}</div>
                  {rental.user_email && rental.user_email !== 'N/A' && (
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>✉ {rental.user_email}</div>
                  )}
                </div>

                {/* Column 2: EV Information */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '17px', background: rental.vehicle_id ? 'rgba(0, 166, 108, 0.1)' : 'rgba(245, 158, 11, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Bike size={16} color={rental.vehicle_id ? '#00a66c' : '#d97706'} />
                    </div>
                    <div>
                      <div style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a' }}>
                        {rental.vehicle_model || 'No EV Assigned'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                        📍 {rental.vehicle_location || 'Khajpura'} • {rental.vehicle_type || 'Electric Scooter'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Column 3: Plan & Time / Duration */}
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', marginBottom: '4px' }}>
                    {rental.plan_name} <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 'normal' }}>({rental.plan_type})</span>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#475569', marginBottom: '2px' }}>
                    <Calendar size={13} color="#64748b" /> Start: <span style={{ fontWeight: '700', color: '#0f172a' }}>{rental.startTime}</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#475569', marginBottom: '2px' }}>
                    <Clock size={13} color="#64748b" /> End: <span style={{ fontWeight: '700', color: isCompleted ? '#0f172a' : isActive ? '#15803d' : '#64748b' }}>
                      {rental.endTime}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#1d7afc', fontWeight: '700' }}>
                    ⏱ Duration: <span>{rental.duration}</span>
                  </div>

                  {rental.next_payment_date && (
                    <div style={{ fontSize: '11px', color: '#d97706', fontWeight: '700', marginTop: '2px' }}>
                      🗓 Next Due: {rental.next_payment_date}
                    </div>
                  )}
                </div>

                {/* Column 4: Financials */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#00a66c', fontSize: '15px', fontWeight: '800', marginBottom: '4px' }}>
                    <CreditCard size={16} /> {rental.rentCollected}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>
                    Deposit: <span style={{ fontWeight: '700', color: '#0f172a' }}>{rental.deposit}</span>
                  </div>
                </div>

                {/* Column 5: Status & Action Controls */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end', minWidth: '150px' }}>
                  <span style={{ 
                    background: isActive ? '#dcfce7' : isPendingReturn ? '#e0f2fe' : isPendingAssignment ? '#fef3c7' : isCancelled ? '#fee2e2' : '#f1f5f9', 
                    color: isActive ? '#15803d' : isPendingReturn ? '#0284c7' : isPendingAssignment ? '#d97706' : isCancelled ? '#dc2626' : '#475569',
                    padding: '6px 12px', borderRadius: '20px', fontWeight: '800', fontSize: '11px', textTransform: 'uppercase'
                  }}>
                    {isActive ? '● Active Rental' : isPendingReturn ? 'Return Pending' : isPendingAssignment ? 'Pending Assign' : isCancelled ? 'Cancelled' : 'Completed'}
                  </span>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <button
                      onClick={() => handleOpenReceipt(rental)}
                      title="Generate, Print & WhatsApp Receipt"
                      style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '6px 10px', borderRadius: '8px', fontWeight: '700', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <FileText size={13} /> Receipt
                    </button>

                    <button
                      onClick={() => handleOpenEditModal(rental)}
                      title="Edit or Update Booking Details"
                      style={{ background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1', padding: '6px 10px', borderRadius: '8px', fontWeight: '700', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>

                    {isPendingReturn && (
                      <button
                        onClick={() => handleConfirmReturn(rental.id)}
                        style={{ background: '#00a66c', color: 'white', border: 'none', padding: '6px 10px', borderRadius: '8px', fontWeight: '700', fontSize: '12px', cursor: 'pointer' }}
                      >
                        ✓ Return
                      </button>
                    )}
                    
                    {(isActive || isPendingAssignment || isPendingReturn) && (
                      <button
                        onClick={() => handleCancelRental(rental.id)}
                        style={{ background: '#fee2e2', color: '#dc2626', border: 'none', padding: '6px 10px', borderRadius: '8px', fontWeight: '700', fontSize: '12px', cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                    )}

                    <button
                      onClick={() => handleDeleteRental(rental.id)}
                      title="Delete Record"
                      style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', padding: '6px 8px', borderRadius: '8px', cursor: 'pointer' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {filteredRentals.length === 0 && !loading && (
            <div style={{ padding: '48px', textAlign: 'center', background: 'white', borderRadius: '20px', color: '#64748b', border: '1px solid #f1f5f9' }}>
              <Bike size={44} color="#94a3b8" style={{ marginBottom: '12px', opacity: 0.5 }} />
              <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#0f172a', margin: '0 0 4px 0' }}>No Rental Records Found</h3>
              <p style={{ margin: '0 0 16px 0', fontSize: '13px' }}>No rentals match your current search or status filter.</p>
              <button 
                onClick={handleOpenCreateModal}
                style={{ background: '#0f172a', color: 'white', border: 'none', padding: '10px 18px', borderRadius: '10px', fontWeight: '700', fontSize: '13px', cursor: 'pointer' }}
              >
                + Record a Rental Booking
              </button>
            </div>
          )}
        </div>
      )}

      {/* Record / Edit Rental Modal */}
      {modalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            background: 'white',
            borderRadius: '24px',
            width: '100%',
            maxWidth: '650px',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '32px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            position: 'relative'
          }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Settings size={22} color="#059669" />
                </div>
                <div>
                  <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                    {modalMode === 'create' ? 'Record / Assign Rental Booking' : `Edit Rental Record #${editingRentalId}`}
                  </h2>
                  <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
                    {modalMode === 'create' ? 'Assign a bike to a rider or backdate a previous rental.' : 'Update rider assignment, duration, price, or rental status.'}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setModalOpen(false)}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveRental} style={{ display: 'grid', gap: '18px' }}>
              {/* Rider Selector */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Rider / Customer <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  required
                  value={formData.user_id}
                  onChange={(e) => setFormData({ ...formData, user_id: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                >
                  <option value="">-- Select Rider --</option>
                  {users.map(u => (
                    <option key={u.id} value={u.raw_id || u.user_id || u.id}>
                      {u.name} (📞 {u.phone}) {u.kyc_status === 'verified' ? '✓ Verified' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Vehicle Selector */}
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Vehicle / Bike Assignment ({uniqueVehicles.length} Bikes in Fleet)
                </label>
                <select
                  value={formData.vehicle_id}
                  onChange={(e) => setFormData({ ...formData, vehicle_id: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                >
                  <option value="">-- No Vehicle Assigned (Pending) --</option>
                  {uniqueVehicles.map(v => {
                    const vStatus = (v.status || 'available').toLowerCase().trim();
                    const isAssigned = Boolean(v.renter) || vStatus === 'rented' || vStatus === 'in_use';
                    const statusLabel = isAssigned ? `RENTED (${v.renter})` : vStatus === 'maintenance' ? 'MAINTENANCE' : 'AVAILABLE';
                    return (
                      <option key={v.id} value={v.id}>
                        {v.model || v.id} {v.id !== v.model ? `(ID: ${v.id})` : ''} — [{statusLabel}]
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Plan & Pricing */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    Rental Plan
                  </label>
                  <select
                    value={formData.plan_id}
                    onChange={(e) => handlePlanChange(e.target.value)}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                  >
                    <option value="">-- No Plan --</option>
                    {plans.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{p.price} / {p.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    Rent Collected / Total Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formData.total_cost}
                    onChange={(e) => setFormData({ ...formData, total_cost: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                  />
                </div>
              </div>

              {/* Dates & Status */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    Start Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.start_time}
                    onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    End Date & Time (Optional for Active)
                  </label>
                  <input
                    type="datetime-local"
                    value={formData.end_time}
                    onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '700', color: '#334155' }}>
                      Next Payment Due Date
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const selectedPlan = plans.find(p => String(p.id) === String(formData.plan_id));
                        const base = formData.start_time ? new Date(formData.start_time) : new Date();
                        const snapped = computeCycleNextDueDate({
                          baseDate: isNaN(base.getTime()) ? new Date() : base,
                          planType: selectedPlan?.type || 'weekly',
                          weeklyPaymentDay,
                          cyclesCount: 1
                        });
                        setFormData(prev => ({ ...prev, next_payment_date: formatForDateLocal(snapped.toISOString()) }));
                      }}
                      style={{ background: '#fef3c7', border: '1px solid #fde68a', color: '#b45309', fontSize: '11px', fontWeight: '700', borderRadius: '6px', padding: '2px 8px', cursor: 'pointer' }}
                    >
                      Snap to {getWeeklyPaymentDayName(weeklyPaymentDay)}
                    </button>
                  </div>
                  <input
                    type="date"
                    value={formData.next_payment_date}
                    onChange={(e) => setFormData({ ...formData, next_payment_date: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                    Rental Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14px', background: '#f8fafc', color: '#0f172a', outline: 'none', fontWeight: '700' }}
                  >
                    <option value="active">Active Rental (In-Use)</option>
                    <option value="completed">Completed (Past Booking)</option>
                    <option value="pending_return">Return Pending</option>
                    <option value="pending_assignment">Pending Assignment</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {/* Status Note */}
              <div style={{ background: '#f0fdf4', padding: '12px 16px', borderRadius: '12px', border: '1px solid #bbf7d0', fontSize: '12px', color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Check size={16} color="#16a34a" />
                <span>
                  {formData.status === 'active' 
                    ? 'Setting this to "Active" will automatically mark the selected bike as Rented (Green) in the Vehicle Fleet and Calendar.' 
                    : 'Setting this to "Completed" stores the booking history and releases the vehicle back to Available.'}
                </span>
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  style={{ padding: '12px 20px', borderRadius: '10px', border: '1px solid #cbd5e1', background: 'white', color: '#64748b', fontWeight: '700', fontSize: '14px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '12px 24px', borderRadius: '10px', border: 'none', background: '#0f172a', color: 'white', fontWeight: '700', fontSize: '14px', cursor: submitting ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  {submitting ? 'Saving...' : modalMode === 'create' ? 'Create & Assign Booking' : 'Update Rental Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Printable / PDF Receipt & Invoice Modal */}
      <ReceiptModal 
        isOpen={receiptModalOpen} 
        onClose={() => setReceiptModalOpen(false)} 
        data={selectedReceiptData} 
      />
    </div>
  );
}
