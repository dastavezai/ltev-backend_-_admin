import { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Wrench, DollarSign, Calendar, CalendarPlus, CalendarCheck, Search, Plus, RefreshCw, 
  CheckCircle, Clock, Send, X, Check, ExternalLink, 
  Bike, AlertCircle, ArrowRight, RotateCcw, User, Phone, MapPin, Trash2, FileText, ShieldCheck, CreditCard, AlertTriangle,
  Package, Upload, Image as ImageIcon, Tag, Zap, Eye
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { handleOpenInvoiceWindow, getShortBookingId } from '../utils/invoice';
import { 
  recordAssignmentSwaps, 
  getVehicleSwapCount, 
  getSwapSettings, 
  getMonthDisplayName 
} from '../utils/batterySwapService';
import {
  computeCycleNextDueDate,
  getWeeklyPaymentDayName,
  getIstDateString,
  getIstWeekdayName,
  istCalendarDaysDiff,
  isAlignedToWeeklyDay,
  getUpcomingWeeklyCycleTargets,
  istDateStringToNoonIso
} from '../utils/billingCycle';

const SERVICE_PRESETS = [
  'General Periodic Service & Tuning',
  'Brake Shoes / Pads Replacement',
  'Tyre Tube Replacement / Puncture',
  'Battery Health & Electrical Inspection',
  'Mirror, Light & Indicator Repair',
  'Throttle & Acceleration Cable Fix',
  'Motor Hub & Greasing',
  'Body Panel Guard Repair'
];

// Helper to format local Date for datetime-local input
const getLocalDatetimeString = (dateObj = new Date()) => {
  const d = new Date(dateObj.getTime() - dateObj.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

const API_BASE = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, '') : '';

export default function ManagementDashboard() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const authToken = token || localStorage.getItem('token');
  const authHeaders = useMemo(() => ({
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
  }), [authToken]);

  // Main Quick Tab: 'service' | 'rent' | 'advance-bookings'
  const [activeTab, setActiveTab] = useState('service');

  // Core Data States
  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState([]);
  const [stands, setStands] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState([]);
  const [walletApprovals, setWalletApprovals] = useState([]);
  const [weeklyPaymentDay, setWeeklyPaymentDay] = useState('tuesday');

  // Search
  const [searchQuery, setSearchQuery] = useState('');

  // -------------------------------------------------------------
  // -------------------------------------------------------------
  // TAB 1: SERVICE BILLING STATE & CATALOG
  // -------------------------------------------------------------
  const [catalogServices, setCatalogServices] = useState([]);
  const [catalogParts, setCatalogParts] = useState([]);
  const [selectedParts, setSelectedParts] = useState([]);
  const [vehicleSearchQuery, setVehicleSearchQuery] = useState('');
  const [vehicleDropdownOpen, setVehicleDropdownOpen] = useState(false);

  const [serviceSearchPlate, setServiceSearchPlate] = useState('');
  const [selectedServiceVehicle, setSelectedServiceVehicle] = useState(null);
  const [serviceVehicleFilter, setServiceVehicleFilter] = useState('assigned'); // 'assigned' | 'all' | 'maintenance'
  const [serviceVehicleSearch, setServiceVehicleSearch] = useState('');
  const [serviceForm, setServiceForm] = useState({
    vehicle_id: '',
    service_type: 'General Periodic Service & Tuning',
    issue_description: '',
    parts_replaced: '',
    cost: '350',
    status: 'in_progress', // 'in_progress' | 'completed'
    billed_to: 'company', // 'company' | 'rider'
    payment_status: 'pending' // pending by default when in progress
  });
  const [waiveServiceCharge, setWaiveServiceCharge] = useState(false);
  const [selectedServicesList, setSelectedServicesList] = useState([]); // [{ id, name, price, waived: boolean }]
  const [selectedServiceRider, setSelectedServiceRider] = useState(null); // manually picked old or active rider
  const [serviceRiderSearch, setServiceRiderSearch] = useState('');
  const [serviceRiderDropdownOpen, setServiceRiderDropdownOpen] = useState(false);
  const [isManualVehicle, setIsManualVehicle] = useState(false);
  const [riderUsedVehicles, setRiderUsedVehicles] = useState([]);
  const [loadingRiderVehicles, setLoadingRiderVehicles] = useState(false);
  const [systemUpiId, setSystemUpiId] = useState('9113750231@oksbi');
  const [submittingService, setSubmittingService] = useState(false);
  const [serviceRecordsFilter, setServiceRecordsFilter] = useState('all'); // 'all' | 'reported' | 'in_progress' | 'completed'

  // Direct Add Product / Spare Part Modal & Filter State
  const [addProductModalOpen, setAddProductModalOpen] = useState(false);
  const [productModalTab, setProductModalTab] = useState('catalog'); // 'catalog' | 'adhoc'
  const [productForm, setProductForm] = useState({
    name: '',
    part_number: '',
    category: 'Brakes & Cables',
    mrp: '',
    price: '',
    stock_quantity: '50',
    image_url: '',
    description: '',
    status: 'active',
    also_add_to_bill: true
  });
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingProductImage, setUploadingProductImage] = useState(false);
  const [partSearchQuery, setPartSearchQuery] = useState('');

  // Inline Quick Add Product State (No modal needed)
  const [inlineAddOpen, setInlineAddOpen] = useState(false);
  const [inlinePartForm, setInlinePartForm] = useState({
    name: '',
    category: 'General & Consumables',
    selling_price: '',
    stock_quantity: '50',
    image_url: '',
    description: '',
    showMore: false
  });
  const [inlineSaving, setInlineSaving] = useState(false);
  const [inlineUploadingImage, setInlineUploadingImage] = useState(false);
  const [inlineSuccessMsg, setInlineSuccessMsg] = useState('');

  // Service Payment Update Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedServiceForPayment, setSelectedServiceForPayment] = useState(null);
  const [paymentUpdateForm, setPaymentUpdateForm] = useState({
    payment_status: 'paid',
    payment_mode: 'cash',
    paid_at: getLocalDatetimeString(),
    payment_remarks: ''
  });
  const [submittingPaymentUpdate, setSubmittingPaymentUpdate] = useState(false);

  // -------------------------------------------------------------
  // TAB 2: RENT & PAYMENTS STATE
  // -------------------------------------------------------------
  const [rentFilter, setRentFilter] = useState('all'); // 'all' | 'weekly' | 'monthly' | 'overdue' | 'due_soon' | 'off_cycle'
  const [rentViewMode, setRentViewMode] = useState('list'); // 'list' | 'weekly_sheet'
  const [weeklySheetMonth, setWeeklySheetMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [weeklySheetData, setWeeklySheetData] = useState({ month: '', weeks: [], vehicles: [] });
  const [loadingWeeklySheet, setLoadingWeeklySheet] = useState(false);
  useEffect(() => {
    if (activeTab === 'rent' && rentViewMode === 'weekly_sheet' && token) {
      setLoadingWeeklySheet(true);
      axios.get(`${API_BASE}/api/rentals/weekly-sheet?month=${weeklySheetMonth}`, authHeaders)
        .then(res => setWeeklySheetData(res.data || { month: weeklySheetMonth, weeks: [], vehicles: [] }))
        .catch(err => console.error('Error fetching weekly rent sheet:', err))
        .finally(() => setLoadingWeeklySheet(false));
    }
  }, [activeTab, rentViewMode, weeklySheetMonth, token]);

  const [rentPaymentModalOpen, setRentPaymentModalOpen] = useState(false);
  const [selectedRentalForPayment, setSelectedRentalForPayment] = useState(null);
  const [rentPaymentForm, setRentPaymentForm] = useState({
    cycle_count: '1',
    target_due_date: '',
    reference_amount: '1600',
    round_off_amount: '0',
    shortfall_handling: 'waive',
    auto_approve_proofs: true,
    remarks: ''
  });
  const [rentProofLightbox, setRentProofLightbox] = useState({
    open: false,
    proof: null,
    rental: null
  });
  const [rentPaymentRows, setRentPaymentRows] = useState([
    { mode: 'cash', amount: '1600', remarks: '' }
  ]);
  const [submittingRentPayment, setSubmittingRentPayment] = useState(false);
  const [paymentSuccessReceipt, setPaymentSuccessReceipt] = useState(null);

  // -------------------------------------------------------------
  // TAB 3: ADVANCE BOOKINGS & ALLOCATION STATE
  // -------------------------------------------------------------
  const [bookingFilter, setBookingFilter] = useState('waiting'); // 'waiting' | 'assigned' | 'all'
  const [assignSlotModalOpen, setAssignSlotModalOpen] = useState(false);
  const [assignSlotStep, setAssignSlotStep] = useState(1);
  const [assignSlotEvSearch, setAssignSlotEvSearch] = useState('');
  const [assignSlotOnlyUnassigned, setAssignSlotOnlyUnassigned] = useState(true);
  const [selectedBookingForSlot, setSelectedBookingForSlot] = useState(null);
  const [showMoreSlotOptions, setShowMoreSlotOptions] = useState(false);
  const [assignSlotForm, setAssignSlotForm] = useState({
    vehicle_id: '',
    remarks: '',
    assignment_date: getLocalDatetimeString(),
    initial_swaps: 0
  });
  const [assignSlotPaymentRows, setAssignSlotPaymentRows] = useState([
    { mode: 'cash', amount: '3600', remarks: '' }
  ]);
  const [submittingAssignSlot, setSubmittingAssignSlot] = useState(false);

  // Return Old Vehicle Modal
  const [returnVehicleModalOpen, setReturnVehicleModalOpen] = useState(false);
  const [selectedVehicleToReturn, setSelectedVehicleToReturn] = useState(null);
  const [returnVehicleForm, setReturnVehicleForm] = useState({
    stand_location: '',
    battery_level: '85',
    remarks: 'Vehicle returned by rider'
  });
  const [submittingReturn, setSubmittingReturn] = useState(false);

  // Create Advance Booking Modal
  const [createBookingModalOpen, setCreateBookingModalOpen] = useState(false);
  const [createBookingForm, setCreateBookingForm] = useState({
    user_id: '',
    name: '',
    phone: '',
    email: '',
    kyc_status: 'verified',
    plan_id: '',
    security_deposit: '3500',
    booking_type: 'pre_booking', // 'pre_booking' | 'direct'
    vehicle_id: '',
    initial_swaps: 0,
    pre_booking_date: getLocalDatetimeString(),
    remarks: ''
  });
  const [createBookingEvSearch, setCreateBookingEvSearch] = useState('');
  const [createBookingOnlyAvailable, setCreateBookingOnlyAvailable] = useState(true);
  const [createBookingPaymentRows, setCreateBookingPaymentRows] = useState([
    { mode: 'cash', amount: '1500', remarks: '' }
  ]);
  const [submittingCreateBooking, setSubmittingCreateBooking] = useState(false);

  // Fetch all operations data
  const fetchOperationsData = useCallback(async () => {
    setLoading(true);
    try {
      const [vehRes, standsRes, bkgRes, usrRes, plnRes, mntRes, catSvcRes, catPrtRes, upiRes, pubCfgRes, wapRes] = await Promise.all([
        axios.get(`${API_BASE}/api/vehicles`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/stands`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/bookings/all`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/users`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/plans`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/maintenance`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/catalog/services`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/catalog/parts`, authHeaders).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/api/system/upi-settings`, authHeaders).catch(() => ({ data: {} })),
        axios.get(`${API_BASE}/api/config/public`).catch(() => ({ data: {} })),
        axios.get(`${API_BASE}/api/wallet_approvals`, authHeaders).catch(() => ({ data: [] }))
      ]);

      setVehicles(vehRes.data || []);
      setStands(standsRes.data || []);
      setBookings(bkgRes.data || []);
      setUsers(usrRes.data || []);
      setPlans(plnRes.data || []);
      setMaintenanceLogs(mntRes.data || []);
      setCatalogServices(catSvcRes.data || []);
      setCatalogParts(catPrtRes.data || []);
      setWalletApprovals(wapRes.data || []);
      if (upiRes?.data?.upi_id) {
        setSystemUpiId(upiRes.data.upi_id.trim());
      }
      if (pubCfgRes?.data?.weekly_payment_day) {
        setWeeklyPaymentDay(pubCfgRes.data.weekly_payment_day);
      }

      if (usrRes.data?.length > 0) {
        setCreateBookingForm(prev => prev.user_id ? prev : ({ ...prev, user_id: String(usrRes.data[0].id) }));
      }
      if (plnRes.data?.length > 0) {
        const firstPlan = plnRes.data[0];
        setCreateBookingForm(prev => prev.plan_id ? prev : ({
          ...prev,
          plan_id: String(firstPlan.id),
          security_deposit: String(firstPlan.security_deposit ?? 3500)
        }));
      }
    } catch (err) {
      console.error('Error loading operations data:', err);
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchOperationsData();
  }, [fetchOperationsData]);

  // Available and Rented Vehicles (Robust status normalization)
  const availableVehicles = useMemo(() => {
    return vehicles.filter(v => {
      const s = (v.status || 'available').toLowerCase().trim();
      const isRented = Boolean(v.renter) || s === 'rented' || s === 'in_use';
      const isMaintenance = s === 'maintenance';
      return !isRented && !isMaintenance;
    });
  }, [vehicles]);

  const rentedVehicles = useMemo(() => {
    return vehicles.filter(v => {
      const s = (v.status || '').toLowerCase().trim();
      return Boolean(v.renter) || s === 'rented' || s === 'in_use';
    });
  }, [vehicles]);

  const assignedVehicles = rentedVehicles;

  // Helper: Source of truth vehicle code (preserves prefixes like TT001, LT025, EV01, etc.)
  const getVehicleCode = useCallback((v) => {
    if (!v) return '';
    if (typeof v === 'string') {
      const found = vehicles.find(item => item.id === v || item.model === v || item.registration_number === v);
      if (found) return getVehicleCode(found);
      const str = v.trim();
      // If pure legacy 1-3 digits like '001', format to LT001
      if (/^\d{1,3}$/.test(str)) {
        const num = parseInt(str, 10);
        return `LT${String(num).padStart(3, '0')}`;
      }
      return str.toUpperCase();
    }

    // If v is a vehicle object
    if (v.model && v.model.trim()) {
      return v.model.trim().toUpperCase();
    }
    if (v.id && String(v.id).trim()) {
      const idStr = String(v.id).trim();
      if (/^\d{1,3}$/.test(idStr)) {
        const num = parseInt(idStr, 10);
        return `LT${String(num).padStart(3, '0')}`;
      }
      return idStr.toUpperCase();
    }
    if (v.registration_number && v.registration_number.trim()) {
      return v.registration_number.trim().toUpperCase();
    }
    return '';
  }, [vehicles]);

  // Matching vehicles for Single Searchable Select Box (Strictly by LT code or Driver details)
  const matchingSearchVehicles = useMemo(() => {
    if (!vehicleSearchQuery || !vehicleSearchQuery.trim()) return vehicles.slice(0, 8);
    const q = vehicleSearchQuery.toLowerCase().trim();
    const rawDigits = q.replace(/\D/g, ''); // e.g. "005" or "5" -> "5"

    return vehicles.filter(v => {
      const code = getVehicleCode(v).toLowerCase(); // e.g. "lt005"
      const renterStr = (v.renter || '').toLowerCase();
      const phoneStr = (v.renter_phone || '');

      if (code.includes(q) || renterStr.includes(q) || phoneStr.includes(q)) {
        return true;
      }
      // If user typed numeric search like "5" or "005" or "05", match against LT005
      if (rawDigits && code.includes(rawDigits)) {
        return true;
      }
      return false;
    }).slice(0, 8);
  }, [vehicles, vehicleSearchQuery, getVehicleCode]);

  // Matching riders (including past / old riders) for Service Billing
  const matchingSearchRiders = useMemo(() => {
    if (!serviceRiderSearch || !serviceRiderSearch.trim()) {
      return (users || []).slice(0, 10);
    }
    const q = serviceRiderSearch.toLowerCase().trim();
    return (users || []).filter(u => {
      const name = (u.name || '').toLowerCase();
      const phone = (u.phone || '');
      const email = (u.email || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || email.includes(q);
    }).slice(0, 10);
  }, [users, serviceRiderSearch]);

  const applyVehicleToServiceForm = (targetVehId) => {
    if (!targetVehId) return;
    const cleanTarget = String(targetVehId).trim();
    const matched = vehicles.find(v => {
      const code = getVehicleCode(v).toLowerCase();
      return code === cleanTarget.toLowerCase() || 
             String(v.id).toLowerCase() === cleanTarget.toLowerCase() || 
             (v.model && v.model.toLowerCase() === cleanTarget.toLowerCase()) ||
             (v.registration_number && v.registration_number.toLowerCase() === cleanTarget.toLowerCase());
    });

    if (matched) {
      const code = getVehicleCode(matched);
      setSelectedServiceVehicle(matched);
      setServiceSearchPlate(code);
      setVehicleSearchQuery(`${code} • ${matched.model || 'LT Scooter'} (${matched.registration_number || matched.id})`);
      setServiceForm(prev => ({ ...prev, vehicle_id: code }));
    } else {
      setSelectedServiceVehicle(null);
      setServiceSearchPlate(cleanTarget.toUpperCase());
      setVehicleSearchQuery(cleanTarget.toUpperCase());
      setServiceForm(prev => ({ ...prev, vehicle_id: cleanTarget.toUpperCase() }));
    }
  };

  const handleSelectServiceRider = async (u) => {
    setSelectedServiceRider(u);
    setServiceRiderSearch(`${u.name} (${u.phone || 'No phone'})`);
    setServiceRiderDropdownOpen(false);
    setServiceForm(prev => ({ ...prev, billed_to: 'rider' }));

    // Auto-populate vehicle from rider's current or last used vehicle
    const initialVehId = u.assigned_vehicle_id || u.last_used_vehicle_id || u.vehicle_id;
    if (initialVehId) {
      applyVehicleToServiceForm(initialVehId);
    }

    // Fetch full vehicle history for this rider to show suggestions
    const rawNumId = u.raw_id || (typeof u.id === 'string' ? u.id.replace(/^USR-/i, '') : u.id);
    if (rawNumId) {
      setLoadingRiderVehicles(true);
      try {
        const res = await axios.get(`${API_BASE}/api/riders/${rawNumId}/used-vehicles`, authHeaders);
        if (res.data) {
          const list = res.data.vehicles || [];
          setRiderUsedVehicles(list);
          const chosen = res.data.active_vehicle?.vehicle_id || res.data.last_used_vehicle?.vehicle_id || initialVehId;
          if (chosen) {
            applyVehicleToServiceForm(chosen);
          }
        }
      } catch (err) {
        console.error('Error fetching used vehicles for rider:', err);
      } finally {
        setLoadingRiderVehicles(false);
      }
    }
  };

  const handleClearServiceRider = () => {
    setSelectedServiceRider(null);
    setServiceRiderSearch('');
    setServiceRiderDropdownOpen(false);
    setRiderUsedVehicles([]);
    if (!selectedServiceVehicle?.renter) {
      setServiceForm(prev => ({ ...prev, billed_to: 'company' }));
    }
  };

  // Filtered vehicles for Service tab
  const filteredServiceVehicles = useMemo(() => {
    return vehicles.filter(v => {
      const isAssigned = v.status === 'rented' || v.status === 'in_use' || Boolean(v.renter);
      if (serviceVehicleFilter === 'assigned' && !isAssigned) return false;
      if (serviceVehicleFilter === 'maintenance' && v.status !== 'maintenance') return false;

      if (!serviceVehicleSearch) return true;
      const q = serviceVehicleSearch.toLowerCase().trim();
      const code = getVehicleCode(v).toLowerCase();
      return (
        code.includes(q) ||
        (v.renter || '').toLowerCase().includes(q) ||
        (v.renter_phone || '').includes(q) ||
        (v.location || '').toLowerCase().includes(q)
      );
    });
  }, [vehicles, serviceVehicleFilter, serviceVehicleSearch, getVehicleCode]);

  // Handle vehicle selection for Service Billing
  const handleSelectServiceVehicle = (veh) => {
    const code = getVehicleCode(veh);
    setSelectedServiceVehicle(veh);
    setServiceSearchPlate(code);
    setVehicleSearchQuery(`${code} ${veh.renter ? `• ${veh.renter}` : ''} ${veh.renter_phone ? `(${veh.renter_phone})` : ''}`);
    setVehicleDropdownOpen(false);

    if (veh.renter) {
      const matchedRider = users.find(u => u.name === veh.renter || (veh.renter_phone && u.phone === veh.renter_phone));
      if (matchedRider) {
        setSelectedServiceRider(matchedRider);
        setServiceRiderSearch(`${matchedRider.name} (${matchedRider.phone || 'No phone'})`);
      } else {
        setSelectedServiceRider({ name: veh.renter, phone: veh.renter_phone || '' });
        setServiceRiderSearch(`${veh.renter} (${veh.renter_phone || ''})`);
      }
    }

    setServiceForm(prev => ({
      ...prev,
      vehicle_id: code,
      billed_to: veh.renter ? 'rider' : 'company'
    }));
  };

  const handleServicePlateInputChange = (val) => {
    setServiceSearchPlate(val);
    setVehicleSearchQuery(val);
    const valClean = val.trim().toLowerCase();
    const matched = vehicles.find(v => {
      const code = getVehicleCode(v).toLowerCase();
      return code === valClean || String(v.id).toLowerCase() === valClean || (v.model && v.model.toLowerCase() === valClean);
    });
    if (matched) {
      const code = getVehicleCode(matched);
      setSelectedServiceVehicle(matched);
      setServiceForm(prev => ({
        ...prev,
        vehicle_id: code,
        billed_to: matched.renter ? 'rider' : 'company'
      }));
    } else {
      setSelectedServiceVehicle(null);
      setServiceForm(prev => ({ ...prev, vehicle_id: val.trim().toUpperCase() }));
    }
  };

  // Recalculate bill cost based on catalog pricing & selected parts & services
  const recalculateServiceCost = (servicesList, currentSelectedParts, isFullWaived = waiveServiceCharge) => {
    let serviceTotal = 0;
    if (!isFullWaived) {
      serviceTotal = servicesList.reduce((sum, s) => sum + (s.waived ? 0 : parseFloat(s.price || 0)), 0);
    }
    const partsTotal = currentSelectedParts.reduce((sum, p) => sum + parseFloat(p.mrp || p.price || 0), 0);
    const grandTotal = serviceTotal + partsTotal;

    const serviceNames = servicesList.map(s => s.name).join(', ') || 'General Periodic Service & Tuning';
    const partsReplaced = currentSelectedParts.map(p => `${p.name} (₹${parseFloat(p.mrp || p.price || 0)})`).join(', ');

    setServiceForm(prev => ({
      ...prev,
      service_type: serviceNames,
      parts_replaced: partsReplaced,
      cost: String(grandTotal)
    }));
  };

  const handleToggleAddService = (svc) => {
    let updated = [];
    if (selectedServicesList.some(s => s.id === svc.id)) {
      updated = selectedServicesList.filter(s => s.id !== svc.id);
    } else {
      updated = [...selectedServicesList, { ...svc, waived: false }];
    }
    setSelectedServicesList(updated);
    recalculateServiceCost(updated, selectedParts, waiveServiceCharge);
  };

  const handleToggleWaiveSingleService = (svcId) => {
    const updated = selectedServicesList.map(s => s.id === svcId ? { ...s, waived: !s.waived } : s);
    setSelectedServicesList(updated);
    recalculateServiceCost(updated, selectedParts, waiveServiceCharge);
  };

  const handleToggleFullServiceWaiver = (fullWaived) => {
    setWaiveServiceCharge(fullWaived);
    recalculateServiceCost(selectedServicesList, selectedParts, fullWaived);
  };

  const handleServiceTypeChange = (val) => {
    const sObj = catalogServices.find(s => s.name === val);
    const updated = sObj ? [{ ...sObj, waived: false }] : (val ? [{ id: 'custom', name: val, price: 350, waived: false }] : []);
    setSelectedServicesList(updated);
    recalculateServiceCost(updated, selectedParts, waiveServiceCharge);
  };

  const togglePartSelection = (part) => {
    let updated = [];
    if (selectedParts.some(p => p.id === part.id)) {
      updated = selectedParts.filter(p => p.id !== part.id);
    } else {
      updated = [...selectedParts, part];
    }
    setSelectedParts(updated);
    recalculateServiceCost(selectedServicesList, updated, waiveServiceCharge);
  };

  // Filtered spare parts / products for Service Billing
  const filteredCatalogParts = useMemo(() => {
    if (!partSearchQuery || !partSearchQuery.trim()) return catalogParts;
    const q = partSearchQuery.toLowerCase().trim();
    return catalogParts.filter(p => 
      (p.name || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      (p.part_number || '').toLowerCase().includes(q)
    );
  }, [catalogParts, partSearchQuery]);

  // Live Price Estimate Totals for Service Billing (Used for sticky mobile summary & cards)
  const liveEstimateTotals = useMemo(() => {
    const selectedSvcTotal = selectedServicesList.reduce((sum, s) => {
      const isW = waiveServiceCharge || Boolean(s.waived);
      return sum + (isW ? 0 : (parseFloat(s.price) || 0));
    }, 0);

    let singleSvcTotal = 0;
    if (selectedServicesList.length === 0 && serviceForm.service_type) {
      const sObj = catalogServices.find(s => s.name === serviceForm.service_type);
      const orig = sObj ? parseFloat(sObj.price || 0) : 350;
      singleSvcTotal = waiveServiceCharge ? 0 : orig;
    }

    const laborTotal = selectedServicesList.length > 0 ? selectedSvcTotal : singleSvcTotal;
    const partsTotal = selectedParts.reduce((sum, p) => sum + (parseFloat(p.mrp || p.price || 0)), 0);
    const total = laborTotal + partsTotal;

    return {
      laborTotal,
      partsTotal,
      total,
      itemCount: (selectedServicesList.length || (serviceForm.service_type ? 1 : 0)) + selectedParts.length
    };
  }, [selectedServicesList, serviceForm.service_type, waiveServiceCharge, catalogServices, selectedParts]);

  // Filtered maintenance logs for both desktop table and mobile touch cards
  const filteredMaintenanceLogs = useMemo(() => {
    return maintenanceLogs.filter(log => {
      if (serviceRecordsFilter === 'reported') return log.status === 'reported';
      if (serviceRecordsFilter === 'in_progress') return log.status === 'in_progress';
      if (serviceRecordsFilter === 'completed') return log.status === 'completed';
      return true;
    });
  }, [maintenanceLogs, serviceRecordsFilter]);

  // Open Direct Add Product Modal
  const handleOpenAddProductModal = (prefillName = '', mode = 'catalog') => {
    setProductModalTab(mode);
    setProductForm({
      name: prefillName,
      part_number: `PRT-${Math.floor(1000 + Math.random() * 9000)}`,
      category: 'Brakes & Cables',
      mrp: '',
      price: '',
      stock_quantity: '50',
      image_url: '',
      description: '',
      status: 'active',
      also_add_to_bill: activeTab === 'service'
    });
    setAddProductModalOpen(true);
  };

  // Upload Product Photo to Server
  const handleProductImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file (PNG, JPG, WEBP).');
      return;
    }

    const formData = new FormData();
    formData.append('image', file);

    setUploadingProductImage(true);
    try {
      const res = await axios.post(`${API_BASE}/api/upload/part-image`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        }
      });
      if (res.data?.imageUrl) {
        setProductForm(prev => ({ ...prev, image_url: res.data.imageUrl }));
      }
    } catch (err) {
      console.error('Error uploading product image:', err);
      alert('Failed to upload image. You can also paste an image URL directly.');
    } finally {
      setUploadingProductImage(false);
    }
  };

  // Save Product Directly to Database Catalog & Inventory
  const handleSaveProductDirectly = async (e) => {
    e.preventDefault();
    if (!productForm.name || !productForm.name.trim()) {
      alert('Please enter a product / spare part name.');
      return;
    }

    const parsedPrice = parseFloat(productForm.price) || parseFloat(productForm.mrp) || 0;
    const parsedMrp = parseFloat(productForm.mrp) || parsedPrice;

    if (parsedMrp <= 0 && parsedPrice <= 0) {
      alert('Please enter a valid price / MRP for this product.');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        name: productForm.name.trim(),
        part_number: (productForm.part_number && productForm.part_number.trim()) || `PRT-${Math.floor(1000 + Math.random() * 9000)}`,
        category: productForm.category || 'General & Consumables',
        mrp: parsedMrp,
        price: parsedPrice || parsedMrp,
        stock_quantity: parseInt(productForm.stock_quantity, 10) >= 0 ? parseInt(productForm.stock_quantity, 10) : 50,
        image_url: productForm.image_url || '',
        description: (productForm.description || '').trim(),
        status: productForm.status || 'active'
      };

      const res = await axios.post(`${API_BASE}/api/catalog/parts`, payload, authHeaders);
      const createdProduct = res.data;

      // Update catalog parts in state immediately
      setCatalogParts(prev => [createdProduct, ...prev]);

      // If also_add_to_bill is true, automatically append to selectedParts and update bill total
      if (productForm.also_add_to_bill) {
        const updatedParts = [...selectedParts, createdProduct];
        setSelectedParts(updatedParts);
        recalculateServiceCost(selectedServicesList, updatedParts, waiveServiceCharge);
      }

      setAddProductModalOpen(false);
      setPartSearchQuery('');
      alert(`Product "${createdProduct.name}" added to catalog successfully!${productForm.also_add_to_bill ? ' Added to current service bill.' : ''}`);
    } catch (err) {
      console.error('Error creating product:', err);
      alert('Error creating product: ' + (err.response?.data?.error || err.message));
    } finally {
      setSavingProduct(false);
    }
  };

  // Add One-Off Ad-Hoc Item directly to Service Bill without saving to Inventory
  const handleAddAdhocProductToBill = (e) => {
    e.preventDefault();
    if (!productForm.name || !productForm.name.trim()) {
      alert('Please enter a product / item name.');
      return;
    }
    const parsedPrice = parseFloat(productForm.mrp) || parseFloat(productForm.price) || 0;
    if (parsedPrice <= 0) {
      alert('Please enter a valid price for this item.');
      return;
    }

    const adhocProduct = {
      id: `adhoc-${Date.now()}`,
      name: productForm.name.trim(),
      mrp: parsedPrice,
      price: parsedPrice,
      is_adhoc: true
    };

    const updatedParts = [...selectedParts, adhocProduct];
    setSelectedParts(updatedParts);
    recalculateServiceCost(selectedServicesList, updatedParts, waiveServiceCharge);
    setAddProductModalOpen(false);
    alert(`Item "${adhocProduct.name}" (₹${parsedPrice}) added to current service bill!`);
  };

  // Handle Inline Product Image Upload
  const handleInlineProductImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file (PNG, JPG, WEBP).');
      return;
    }

    const formData = new FormData();
    formData.append('image', file);

    setInlineUploadingImage(true);
    try {
      const res = await axios.post(`${API_BASE}/api/upload/part-image`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        }
      });
      if (res.data?.imageUrl) {
        setInlinePartForm(prev => ({ ...prev, image_url: res.data.imageUrl }));
      }
    } catch (err) {
      console.error('Error uploading inline product image:', err);
      alert('Failed to upload image. You can also paste an image URL directly.');
    } finally {
      setInlineUploadingImage(false);
    }
  };

  // Save Product Directly from Inline Form (No Dedicated Modal Needed!)
  const handleSaveInlineProduct = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const finalName = (inlinePartForm.name || partSearchQuery || '').trim();
    if (!finalName) {
      alert('Please enter a product / spare part name.');
      return;
    }

    const price = parseFloat(inlinePartForm.selling_price) || 0;
    if (price <= 0) {
      alert('Please enter a valid selling price (₹) for this product.');
      return;
    }

    setInlineSaving(true);
    try {
      const payload = {
        name: finalName,
        part_number: `PRT-${Math.floor(1000 + Math.random() * 9000)}`,
        category: inlinePartForm.category || 'General & Consumables',
        mrp: price,
        price: price,
        stock_quantity: parseInt(inlinePartForm.stock_quantity, 10) >= 0 ? parseInt(inlinePartForm.stock_quantity, 10) : 50,
        image_url: inlinePartForm.image_url || '',
        description: (inlinePartForm.description || '').trim(),
        status: 'active'
      };

      const res = await axios.post(`${API_BASE}/api/catalog/parts`, payload, authHeaders);
      const createdProduct = res.data;

      // Update catalog parts in state immediately
      setCatalogParts(prev => [createdProduct, ...prev]);

      // Automatically select this new product for the active service bill & update total
      const updatedParts = [...selectedParts, createdProduct];
      setSelectedParts(updatedParts);
      recalculateServiceCost(selectedServicesList, updatedParts, waiveServiceCharge);

      // Reset inline form & search
      setInlinePartForm({
        name: '',
        category: 'General & Consumables',
        selling_price: '',
        stock_quantity: '50',
        image_url: '',
        description: '',
        showMore: false
      });
      setPartSearchQuery('');
      setInlineAddOpen(false);

      // Show inline success message
      setInlineSuccessMsg(`✓ Product "${createdProduct.name}" (₹${price}) added to inventory and selected for this bill!`);
      setTimeout(() => setInlineSuccessMsg(''), 5000);
    } catch (err) {
      console.error('Error creating inline product:', err);
      alert('Error creating product: ' + (err.response?.data?.error || err.message));
    } finally {
      setInlineSaving(false);
    }
  };

  // Open Official Service & Parts Invoice
  const handleOpenServiceInvoice = (log) => {
    const vCode = getVehicleCode(log.vehicle_id);
    const vObj = vehicles.find(v => getVehicleCode(v) === vCode || String(v.id) === String(log.vehicle_id));
    const riderName = log.user_name || (vObj && vObj.renter) || 'Company Fleet Maintenance';
    const riderPhone = log.user_phone || (vObj && vObj.renter_phone) || '';

    handleOpenInvoiceWindow({
      id: log.id,
      user_name: riderName,
      user_phone: riderPhone,
      vehicle_id: vCode,
      service_type: log.service_type || 'General Periodic Service & Tuning',
      billed_to: log.billed_to || 'company',
      payment_status: log.payment_status || 'paid',
      cost: log.cost || 0,
      date_reported: log.date_reported || log.created_at || new Date().toISOString(),
      invoice_time: new Date().toISOString(),
      issue_description: log.issue_description || '',
      parts_replaced: log.parts_replaced || '',
      items_breakdown: log.items_breakdown || null
    }, 'service_parts');
  };

  // Submit Service Record
  const handleSubmitServiceBilling = async (e) => {
    e.preventDefault();
    if (!serviceForm.vehicle_id) {
      alert('Please enter or select vehicle number.');
      return;
    }

    setSubmittingService(true);
    try {
      let linkedUserId = selectedServiceRider ? selectedServiceRider.id : null;
      let linkedUserName = selectedServiceRider ? selectedServiceRider.name : null;
      let linkedUserPhone = selectedServiceRider ? selectedServiceRider.phone : null;

      if (!linkedUserId && selectedServiceVehicle?.renter) {
        const foundUser = users.find(u => u.name === selectedServiceVehicle.renter);
        if (foundUser) {
          linkedUserId = foundUser.id;
          linkedUserName = foundUser.name;
          linkedUserPhone = foundUser.phone;
        }
      }

      // Prepare itemized breakdown for backend and invoice
      const itemsBreakdown = [];
      if (selectedServicesList.length > 0) {
        selectedServicesList.forEach(s => {
          const isWaived = waiveServiceCharge || s.waived;
          const originalPrice = parseFloat(s.price || 0);
          itemsBreakdown.push({
            name: s.name + (isWaived ? ' (Service Charge Waived Off)' : ''),
            type: 'Labor & Service',
            qty: 1,
            rate: isWaived ? 0 : originalPrice,
            amount: isWaived ? 0 : originalPrice,
            is_labor: true
          });
        });
      } else if (serviceForm.service_type) {
        const sObj = catalogServices.find(s => s.name === serviceForm.service_type);
        const originalServiceCharge = sObj ? parseFloat(sObj.price || 0) : 350;
        itemsBreakdown.push({
          name: serviceForm.service_type + (waiveServiceCharge ? ' (Service Charge Waived Off)' : ''),
          type: 'Labor & Service',
          qty: 1,
          rate: waiveServiceCharge ? 0 : originalServiceCharge,
          amount: waiveServiceCharge ? 0 : originalServiceCharge,
          is_labor: true
        });
      }

      selectedParts.forEach(p => {
        const mrp = parseFloat(p.mrp || p.price || 0);
        itemsBreakdown.push({
          name: p.name,
          type: 'Spare Part',
          qty: 1,
          rate: mrp,
          amount: mrp,
          is_labor: false
        });
      });

      const targetVehicleId = isManualVehicle 
        ? serviceForm.vehicle_id 
        : (selectedServiceVehicle?.id || serviceForm.vehicle_id);
      const finalIssueDesc = serviceForm.issue_description.trim() || serviceForm.service_type || 'General Workshop Service';

      const res = await axios.post(`${API_BASE}/api/maintenance`, {
        ...serviceForm,
        issue_description: finalIssueDesc,
        vehicle_id: targetVehicleId,
        user_id: linkedUserId,
        billed_to: linkedUserId ? 'rider' : serviceForm.billed_to,
        date_reported: new Date().toISOString(),
        items_breakdown: itemsBreakdown
      }, authHeaders);

      const createdLog = res.data?.log || {
        id: Date.now(),
        vehicle_id: serviceForm.vehicle_id,
        user_name: linkedUserName,
        user_phone: linkedUserPhone,
        service_type: serviceForm.service_type + (waiveServiceCharge ? ' (Charge Waived)' : ''),
        issue_description: finalIssueDesc,
        parts_replaced: serviceForm.parts_replaced,
        cost: serviceForm.cost,
        billed_to: linkedUserId ? 'rider' : serviceForm.billed_to,
        payment_status: serviceForm.payment_status,
        date_reported: new Date().toISOString(),
        items_breakdown: itemsBreakdown
      };

      if (!createdLog.items_breakdown) {
        createdLog.items_breakdown = itemsBreakdown;
      }

      // Automatically open downloadable & printable service invoice
      handleOpenServiceInvoice(createdLog);

      alert(`Service billing logged for EV ${serviceForm.vehicle_id}!\nStatus: ${serviceForm.status === 'in_progress' ? 'Under Service (Vehicle marked Maintenance)' : 'Completed (Ready)'}`);

      // Reset form
      setServiceForm({
        vehicle_id: '',
        service_type: 'General Periodic Service & Tuning',
        issue_description: '',
        parts_replaced: '',
        cost: '350',
        status: 'in_progress',
        billed_to: 'company',
        payment_status: 'pending'
      });
      setSelectedServicesList([]);
      setWaiveServiceCharge(false);
      setSelectedParts([]);
      setSelectedServiceVehicle(null);
      setSelectedServiceRider(null);
      setRiderUsedVehicles([]);
      setIsManualVehicle(false);
      setServiceSearchPlate('');
      setVehicleSearchQuery('');
      setServiceRiderSearch('');
      fetchOperationsData();
    } catch (err) {
      alert('Failed to log service: ' + (err.response?.data?.error || err.message));
    } finally {
      setSubmittingService(false);
    }
  };

  // Mark existing service ticket as completed and restore vehicle to Available
  const handleMarkServiceCompleted = async (logId, vehicleId) => {
    if (!window.confirm(`Mark service on EV ${vehicleId} as completed? This will set the vehicle back to Available.`)) return;
    try {
      await axios.put(`${API_BASE}/api/maintenance/${logId}`, {
        status: 'completed',
        vehicle_id: vehicleId,
        issue_description: 'General Workshop Service'
      }, authHeaders);

      alert(`Service on EV ${vehicleId} marked completed! Vehicle is now set to Available.`);
      fetchOperationsData();
    } catch (err) {
      alert('Failed to update service: ' + (err.response?.data?.error || err.message));
    }
  };

  // Open Update Payment Modal for any service bill
  const handleOpenUpdatePaymentModal = (log) => {
    setSelectedServiceForPayment(log);
    setPaymentUpdateForm({
      payment_status: log.payment_status === 'pending' || log.status === 'in_progress' ? 'paid' : (log.payment_status || 'paid'),
      payment_mode: log.payment_mode || (log.payment_status === 'deducted_from_deposit' ? 'deposit' : 'cash'),
      paid_at: log.paid_at ? getLocalDatetimeString(new Date(log.paid_at)) : getLocalDatetimeString(),
      payment_remarks: log.payment_remarks || ''
    });
    setPaymentModalOpen(true);
  };

  // Submit Payment Update
  const handleSubmitPaymentUpdate = async (e) => {
    e.preventDefault();
    if (!selectedServiceForPayment) return;
    setSubmittingPaymentUpdate(true);
    try {
      const isDeposit = paymentUpdateForm.payment_mode === 'deposit';
      if (isDeposit && paymentUpdateForm.payment_status === 'paid') {
        const res = await axios.post(`${API_BASE}/api/maintenance/${selectedServiceForPayment.id}/deduct-deposit`, {}, authHeaders);
        alert(res.data?.message || 'Payment deducted from rider security deposit!');
      } else {
        await axios.put(`${API_BASE}/api/maintenance/${selectedServiceForPayment.id}`, {
          payment_status: paymentUpdateForm.payment_status,
          payment_mode: paymentUpdateForm.payment_mode,
          paid_at: paymentUpdateForm.paid_at,
          payment_remarks: paymentUpdateForm.payment_remarks
        }, authHeaders);
        alert(`Payment status updated to ${paymentUpdateForm.payment_status === 'paid' ? 'PAID & SETTLED' : 'PENDING'}!`);
      }
      setPaymentModalOpen(false);
      fetchOperationsData();
    } catch (err) {
      alert('Failed to update payment: ' + (err.response?.data?.error || err.message));
    } finally {
      setSubmittingPaymentUpdate(false);
    }
  };

  // Send WhatsApp bill / payment request to rider
  const handleSendServiceWhatsApp = (log) => {
    const vCode = getVehicleCode(log.vehicle_id);
    const vObj = vehicles.find(v => getVehicleCode(v) === vCode || String(v.id) === String(log.vehicle_id));
    const phone = (log.user_phone || (vObj && vObj.renter_phone) || '').replace(/\D/g, '').slice(-10);
    const cost = parseFloat(log.cost || 0);
    const isPaid = (log.payment_status === 'paid' || log.payment_status === 'deducted_from_deposit') && log.status !== 'in_progress';
    const upiId = systemUpiId || '9113750231@oksbi';

    const msg = `*🛠️ LT EV MOBILITY - SERVICE INVOICE*
----------------------------------------
*🛵 EV Code:* ${vCode}
*👤 Rider:* ${log.user_name || (vObj && vObj.renter) || 'Rider'}
*🔧 Service:* ${log.service_type || 'General Service'}
*📝 Details:* ${log.issue_description || 'Maintenance & repair'}
${log.parts_replaced ? `*🔩 Parts Replaced:* ${log.parts_replaced}\n` : ''}*💰 Total Bill:* ₹${cost.toLocaleString('en-IN')}
*📊 Status:* ${isPaid ? 'PAID & SETTLED' : log.status === 'in_progress' ? 'UNDER SERVICE (PAYMENT PENDING)' : 'PAYMENT PENDING / DUE'}
${!isPaid ? `\n*📲 Pay via UPI:* ${upiId}\n_After payment, please share screenshot or UTR number._` : ''}
----------------------------------------
_Support: +91 78705 72429 | LocalToto Workshop Patna_`;

    const url = phone ? `https://wa.me/91${phone}?text=${encodeURIComponent(msg)}` : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  // -------------------------------------------------------------
  // TAB 2: RENT & PAYMENTS CALCULATIONS
  // -------------------------------------------------------------
  const pendingRentProofsByUser = useMemo(() => {
    const map = {};
    (walletApprovals || []).forEach(app => {
      if ((app.status || '').toLowerCase() !== 'pending') return;
      const utrUp = (app.utr || '').toUpperCase();
      // Exclude deposit refund requests & standalone new plan bookings; include rent/due & general UPI proofs
      if (utrUp.includes('DEPOSIT_REFUND') || utrUp.includes('PLAN_BOOKING')) return;
      const uid = String(app.user_id || '');
      if (!uid) return;
      if (!map[uid]) map[uid] = [];
      map[uid].push(app);
    });
    return map;
  }, [walletApprovals]);

  const activeRentalsList = useMemo(() => {
    return bookings.filter(b => {
      return b.status === 'active' || (b.vehicle_id && b.status !== 'completed' && b.status !== 'cancelled');
    }).map(b => {
      const vObj = vehicles.find(v => String(v.id) === String(b.vehicle_id) || (v.model && v.model === b.vehicle_id));
      const vehicleCode = vObj ? getVehicleCode(vObj) : getVehicleCode(b.vehicle_model || b.vehicle_reg || b.vehicle_id);

      const paid = parseFloat(b.total_cost || b.collected_amount || 0);
      const planPrice = parseFloat(b.plan_price || 1600);
      const planType = (b.plan_type || '').toLowerCase();
      const isMonthly = planType.includes('monthly');
      const cycleDays = isMonthly ? 30 : 7;
      const dailyRate = Math.round(planPrice / cycleDays);
      const explicitDue = parseFloat(b.due_amount || 0);

      const now = new Date();
      let isOverdue = false;
      let daysOverdue = 0;
      let daysRemaining = cycleDays;
      let calculatedDue = 0;

      if (b.next_payment_date) {
        const nextDue = new Date(b.next_payment_date);
        const diffMs = nextDue.getTime() - now.getTime();
        const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
        if (diffDays <= 0) {
          isOverdue = true;
          daysOverdue = Math.abs(diffDays);
          const cyclesLate = Math.max(1, Math.ceil(daysOverdue / cycleDays));
          calculatedDue = cyclesLate * planPrice;
        } else {
          daysRemaining = diffDays;
        }
      } else {
        const start = new Date(b.start_time || b.pre_booking_date || now);
        const daysElapsed = Math.floor((now.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
        if (daysElapsed > cycleDays) {
          isOverdue = true;
          daysOverdue = daysElapsed - cycleDays;
          calculatedDue = planPrice;
        }
      }

      if (explicitDue > 0) {
        isOverdue = true;
      }

      const effectiveDue = Math.max(calculatedDue, explicitDue, isOverdue ? planPrice : 0);
      const dueDayShort = b.next_payment_date ? getIstWeekdayName(b.next_payment_date, true) : '';
      const dueDayFull = b.next_payment_date ? getIstWeekdayName(b.next_payment_date, false) : '';
      const isCycleAligned = isMonthly || !b.next_payment_date
        ? true
        : isAlignedToWeeklyDay(b.next_payment_date, weeklyPaymentDay);
      const pendingProofs = pendingRentProofsByUser[String(b.user_id || '')] || [];

      return {
        ...b,
        vehicle_code: vehicleCode,
        isRentOverdue: isOverdue,
        rentDaysOverdue: daysOverdue,
        rentDaysRemaining: daysRemaining,
        currentRentDue: calculatedDue > 0 ? Math.max(calculatedDue, explicitDue) : (explicitDue > 0 ? explicitDue : (isOverdue ? planPrice : 0)),
        effectiveDue,
        explicitDue,
        paidTotal: paid,
        dailyRate,
        dueDayShort,
        dueDayFull,
        isCycleAligned,
        pendingProofs,
        hasPendingProof: pendingProofs.length > 0,
        planRate: planPrice,
        isMonthlyPlan: isMonthly
      };
    });
  }, [bookings, vehicles, getVehicleCode, weeklyPaymentDay, pendingRentProofsByUser]);

  const filteredRentals = useMemo(() => {
    return activeRentalsList.filter(r => {
      const q = searchQuery.toLowerCase().trim();
      const matches = !q || (
        (r.user_name || '').toLowerCase().includes(q) ||
        (r.user_phone || '').includes(q) ||
        (r.vehicle_code || '').toLowerCase().includes(q) ||
        (r.vehicle_id || '').toLowerCase().includes(q)
      );
      if (!matches) return false;

      if (rentFilter === 'weekly') return !r.isMonthlyPlan;
      if (rentFilter === 'monthly') return r.isMonthlyPlan;
      if (rentFilter === 'overdue') return r.isRentOverdue;
      if (rentFilter === 'due_soon') return !r.isRentOverdue && r.rentDaysRemaining <= 2;
      if (rentFilter === 'off_cycle') return !r.isMonthlyPlan && !r.isCycleAligned;
      if (rentFilter === 'proof_pending') return r.hasPendingProof;

      return true;
    });
  }, [activeRentalsList, searchQuery, rentFilter]);

  const overdueRentals = activeRentalsList.filter(r => r.isRentOverdue);
  const offCycleRentals = activeRentalsList.filter(r => !r.isMonthlyPlan && !r.isCycleAligned);
  const rentalsWithProof = activeRentalsList.filter(r => r.hasPendingProof);
  const totalRentDues = overdueRentals.reduce((sum, r) => sum + (r.currentRentDue || r.planRate || 1600), 0);

  // Open Rent Payment / Weekly Cycle Adjustment Modal
  const handleOpenRentPaymentModal = (rental, openMode = 'collect') => {
    setSelectedRentalForPayment(rental);
    const planRate = parseFloat(rental.planRate || 1600);
    const cycleDays = rental.isMonthlyPlan ? 30 : 7;
    const anchorDate = rental.next_payment_date || rental.start_time || new Date();

    let defaultTargetDateObj = computeCycleNextDueDate({
      baseDate: anchorDate,
      planType: rental.plan_type || 'weekly',
      weeklyPaymentDay,
      cyclesCount: 1
    });
    let defaultRefAmt = Math.round(rental.currentRentDue > planRate ? rental.currentRentDue : planRate);

    if (openMode === 'align' && !rental.isMonthlyPlan && weeklyPaymentDay !== 'rolling') {
      const targets = getUpcomingWeeklyCycleTargets({
        weeklyPaymentDay,
        anchorDateInput: anchorDate,
        minDateInput: new Date(),
        count: 2
      });
      if (targets.length > 0) {
        const picked = targets[0];
        defaultTargetDateObj = new Date(picked.isoNoon);
        const daysToBill = picked.daysCovered > 0 ? picked.daysCovered : cycleDays;
        defaultRefAmt = Math.round((planRate / cycleDays) * daysToBill);
      }
    }

    const latestProof = rental.pendingProofs?.[0] || null;
    const defaultDateStr = getIstDateString(defaultTargetDateObj);
    const defaultAmtStr = openMode === 'proof' && latestProof
      ? String(Math.round(parseFloat(latestProof.amount || defaultRefAmt)))
      : String(Math.max(0, defaultRefAmt));

    setRentPaymentForm({
      cycle_count: '1',
      target_due_date: defaultDateStr,
      reference_amount: String(Math.max(0, defaultRefAmt)),
      round_off_amount: openMode === 'proof' && latestProof
        ? String(Math.round(parseFloat(latestProof.amount || defaultRefAmt) - defaultRefAmt))
        : '0',
      shortfall_handling: 'waive',
      auto_approve_proofs: true,
      remarks: openMode === 'proof' && latestProof ? `Verified Rider Proof #${latestProof.id}` : ''
    });
    setRentPaymentRows([
      openMode === 'proof' && latestProof
        ? { mode: 'upi', amount: defaultAmtStr, remarks: latestProof.utr || `Proof #${latestProof.id}` }
        : { mode: 'cash', amount: defaultAmtStr, remarks: '' }
    ]);
    setRentPaymentModalOpen(true);
  };

  const handleSubmitRentPayment = async (e) => {
    e.preventDefault();
    if (!selectedRentalForPayment) return;

    const totalPaidAmt = rentPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
    const targetDateStr = rentPaymentForm.target_due_date;
    const refAmt = Math.max(0, parseFloat(rentPaymentForm.reference_amount) || 0);
    const diff = Math.round(totalPaidAmt - refAmt);
    const isCarryForward = diff < 0 && rentPaymentForm.shortfall_handling === 'carry_forward';
    const carryForwardDue = isCarryForward ? Math.abs(diff) : 0;

    if (totalPaidAmt <= 0 && !targetDateStr) {
      alert('Please enter a valid payment amount or select a Next Due Date to adjust the cycle.');
      return;
    }

    setSubmittingRentPayment(true);
    try {
      const breakdownStr = totalPaidAmt > 0
        ? rentPaymentRows.map(r => {
            const modeLabel = r.mode === 'cash' ? 'Cash' : r.mode === 'upi' ? 'UPI' : r.mode === 'credit' ? 'Credit' : 'Deposit';
            const rem = r.remarks ? ` (${r.remarks})` : '';
            return `${modeLabel}: ₹${r.amount || 0}${rem}`;
          }).join(' + ')
        : 'Schedule Adjustment Only (₹0)';

      let adjNote = '';
      if (diff !== 0) {
        if (isCarryForward) {
          adjNote = `Partial payment (Pending Balance: ₹${carryForwardDue})`;
        } else if (diff < 0) {
          adjNote = `Round-off / Adjusted: -₹${Math.abs(diff)} waived`;
        } else {
          adjNote = `Adjusted: +₹${diff}`;
        }
      }

      const targetIso = targetDateStr ? istDateStringToNoonIso(targetDateStr) : null;
      const combinedRemarks = [rentPaymentForm.remarks, adjNote, breakdownStr].filter(Boolean).join(' | ');
      const primaryMode = rentPaymentRows.length === 1 ? rentPaymentRows[0].mode : 'mixed';
      const approvalIds = (selectedRentalForPayment.pendingProofs || []).map(p => p.id);
      const shouldAutoApprove = rentPaymentForm.auto_approve_proofs !== false;

      const isOnlyDeposit = totalPaidAmt > 0 && rentPaymentRows.length === 1 && rentPaymentRows[0].mode === 'deposit';
      if (isOnlyDeposit) {
        const depositBal = parseFloat(selectedRentalForPayment.security_deposit_balance || 0);
        if (depositBal < totalPaidAmt) {
          alert(`Insufficient security deposit (Available: ₹${depositBal}, Required: ₹${totalPaidAmt}).`);
          setSubmittingRentPayment(false);
          return;
        }

        const res = await axios.post(
          `${API_BASE}/api/bookings/${selectedRentalForPayment.id}/deduct-deposit`,
          {
            amount: totalPaidAmt,
            next_payment_date: targetIso,
            carry_forward_due: carryForwardDue,
            approval_ids: approvalIds,
            auto_approve_pending: shouldAutoApprove,
            remarks: combinedRemarks
          },
          authHeaders
        );

        setPaymentSuccessReceipt({
          riderName: selectedRentalForPayment.user_name,
          phone: selectedRentalForPayment.user_phone,
          vehicleId: getVehicleCode(selectedRentalForPayment.vehicle_id),
          amount: totalPaidAmt,
          mode: 'Deposit Deduction',
          autoApprovedCount: res.data.autoApprovedCount || 0,
          nextDueDate: res.data.newNextDue || targetIso || computeCycleNextDueDate({ baseDate: selectedRentalForPayment.next_payment_date || new Date(), planType: selectedRentalForPayment.plan_type || 'weekly', weeklyPaymentDay }).toISOString(),
          bookingId: selectedRentalForPayment.id
        });
        setRentPaymentModalOpen(false);
      } else {
        const res = await axios.post(
          `${API_BASE}/api/bookings/${selectedRentalForPayment.id}/collect-payment`,
          {
            amount: totalPaidAmt,
            payment_mode: primaryMode,
            weeks_count: rentPaymentForm.cycle_count,
            next_payment_date: targetIso,
            carry_forward_due: carryForwardDue,
            approval_ids: approvalIds,
            auto_approve_pending: shouldAutoApprove,
            adjustment_note: adjNote || (targetDateStr ? `Cycle set to ${getIstWeekdayName(targetIso, true)}, ${new Date(targetIso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}` : ''),
            remarks: combinedRemarks
          },
          authHeaders
        );

        setPaymentSuccessReceipt({
          riderName: selectedRentalForPayment.user_name,
          phone: selectedRentalForPayment.user_phone,
          vehicleId: getVehicleCode(selectedRentalForPayment.vehicle_id),
          amount: totalPaidAmt,
          mode: breakdownStr,
          autoApprovedCount: res.data.autoApprovedCount || 0,
          nextDueDate: res.data.newNextDue || targetIso || computeCycleNextDueDate({ baseDate: selectedRentalForPayment.next_payment_date || new Date(), planType: selectedRentalForPayment.plan_type || 'weekly', weeklyPaymentDay, cyclesCount: rentPaymentForm.cycle_count }).toISOString(),
          bookingId: selectedRentalForPayment.id
        });
        setRentPaymentModalOpen(false);
      }

      fetchOperationsData();
    } catch (err) {
      alert('Failed to record payment: ' + (err.response?.data?.error || err.message));
    } finally {
      setSubmittingRentPayment(false);
    }
  };

  // -------------------------------------------------------------
  // TAB 3: ADVANCE BOOKINGS & SLOT ALLOCATION
  // -------------------------------------------------------------
  const activeAssignedUserIds = useMemo(() => {
    const ids = new Set();
    bookings.forEach(b => {
      if (b.vehicle_id && (b.status === 'active' || b.status === 'in_use')) {
        ids.add(String(b.user_id));
      }
    });
    return ids;
  }, [bookings]);

  const isBookingWaiting = (b) => {
    if (b.status === 'completed' || b.status === 'cancelled') return false;
    if (activeAssignedUserIds.has(String(b.user_id)) && (b.status === 'pre_booking' || !b.vehicle_id)) {
      return false;
    }
    return b.status === 'pre_booking' || !b.vehicle_id;
  };

  const advanceBookingsQueue = useMemo(() => {
    return bookings.filter(b => isBookingWaiting(b));
  }, [bookings, activeAssignedUserIds]);

  const waitingBookingsCount = useMemo(() => {
    return advanceBookingsQueue.length;
  }, [advanceBookingsQueue]);

  const assignedBookingsCount = useMemo(() => {
    return bookings.filter(b => b.vehicle_id && b.status !== 'pre_booking').length;
  }, [bookings]);

  const filteredAdvanceBookings = useMemo(() => {
    return bookings.filter(b => {
      const isAssigned = Boolean(b.vehicle_id && b.status !== 'pre_booking');
      const isWaiting = isBookingWaiting(b);

      if (bookingFilter === 'waiting' && !isWaiting) return false;
      if (bookingFilter === 'assigned' && !isAssigned) return false;
      if (bookingFilter === 'all' && !isWaiting && !isAssigned) return false;

      const q = searchQuery.toLowerCase().trim();
      const matches = !q || (
        (b.user_name || '').toLowerCase().includes(q) ||
        (b.user_phone || '').includes(q) ||
        (b.id || '').toLowerCase().includes(q) ||
        (b.vehicle_id || '').toLowerCase().includes(q)
      );
      return matches;
    });
  }, [bookings, searchQuery, bookingFilter]);

  // Open Vehicle Handover Receipt (RNT)
  const handleOpenHandoverReceipt = (bkgOrRental) => {
    const vCode = getVehicleCode(bkgOrRental.vehicle_id);
    const vObj = vehicles.find(v => getVehicleCode(v) === vCode || String(v.id) === String(bkgOrRental.vehicle_id));
    const paid = parseFloat(bkgOrRental.total_cost || bkgOrRental.collected_amount || 0);
    const advPaid = bkgOrRental.advance_paid !== null && bkgOrRental.advance_paid !== undefined ? parseFloat(bkgOrRental.advance_paid) : (paid <= 2500 ? paid : 1500);
    const hndCollected = bkgOrRental.handover_amount !== null && bkgOrRental.handover_amount !== undefined ? parseFloat(bkgOrRental.handover_amount) : Math.max(0, paid - advPaid);
    const pkgTotal = (parseFloat(bkgOrRental.plan_price || 0) + parseFloat(bkgOrRental.plan_deposit || 3500)) || 5100;

    handleOpenInvoiceWindow({
      ...bkgOrRental,
      id: bkgOrRental.id,
      user_name: bkgOrRental.user_name || (vObj && vObj.renter) || 'Rider',
      user_phone: bkgOrRental.user_phone || (vObj && vObj.renter_phone) || '',
      vehicle_id: vCode,
      vehicle_name: vCode,
      vehicle_model: (vObj && vObj.model) || bkgOrRental.vehicle_model || 'LT Commercial EV',
      location: (vObj && vObj.location) || bkgOrRental.location || 'Khajpura Stand',
      total_cost: paid || pkgTotal,
      advance_paid: advPaid,
      handover_amount: hndCollected,
      advance_payment_mode: bkgOrRental.advance_payment_mode || (bkgOrRental.status === 'pre_booking' ? bkgOrRental.payment_mode : 'cash'),
      handover_payment_mode: bkgOrRental.handover_payment_mode || bkgOrRental.payment_mode || 'cash',
      advance_remarks: bkgOrRental.advance_remarks || '',
      handover_remarks: bkgOrRental.handover_remarks || '',
      pre_booking_date: bkgOrRental.pre_booking_date,
      assignment_date: bkgOrRental.assignment_date || bkgOrRental.start_time || new Date().toISOString(),
      advance_booking_id: bkgOrRental.advance_booking_id || bkgOrRental.id,
      handover_id: bkgOrRental.handover_id || (`HND-${(bkgOrRental.id || '').replace(/\D/g, '') || Date.now().toString().slice(-6)}`)
    }, 'booking_confirm');
  };

  // Open Advance Booking Receipt (BKG)
  const handleOpenAdvanceReceipt = (bkg) => {
    const adv = bkg.advance_paid !== null && bkg.advance_paid !== undefined ? parseFloat(bkg.advance_paid) : (parseFloat(bkg.total_cost || 0) <= 2500 ? parseFloat(bkg.total_cost) : 1500);
    handleOpenInvoiceWindow({
      ...bkg,
      advance_paid: adv,
      total_cost: adv,
      collected_amount: adv,
      paid_amount: adv,
      payment_mode: bkg.advance_payment_mode || (bkg.status === 'pre_booking' ? bkg.payment_mode : 'cash'),
      remarks: bkg.advance_remarks || (bkg.remarks && !bkg.remarks.includes('Handover') ? bkg.remarks : ''),
      pre_booking_date: bkg.pre_booking_date
    }, 'advance_booking');
  };

  // Open Assign Slot Modal
  const handleOpenAssignSlotModal = (booking) => {
    setSelectedBookingForSlot(booking);
    setAssignSlotStep(1);
    setAssignSlotEvSearch('');
    setAssignSlotOnlyUnassigned(true);
    setShowMoreSlotOptions(false);
    const paid = parseFloat(booking.total_cost || booking.collected_amount || 0);
    const pkg = (parseFloat(booking.plan_price || 0) + parseFloat(booking.plan_deposit || 3500)) 
      || (booking.base_package ? parseFloat(booking.base_package) : 0) 
      || 5100;
    let due = (booking.status === 'active' || booking.vehicle_id)
      ? parseFloat(booking.due_amount || 0)
      : Math.max(0, pkg - paid);
    if (due <= 10) due = 0;

    const defaultVehId = availableVehicles[0]?.id || '';
    setAssignSlotForm({
      vehicle_id: defaultVehId,
      remarks: 'Handover balance collected',
      assignment_date: getLocalDatetimeString(),
      initial_swaps: defaultVehId ? getVehicleSwapCount(defaultVehId) : 0
    });
    setAssignSlotPaymentRows([
      { mode: 'cash', amount: String(due), remarks: '' }
    ]);
    setAssignSlotModalOpen(true);

    // Refresh live vehicles list immediately
    if (token) {
      axios.get(`${API_BASE}/api/vehicles`, authHeaders)
        .then(res => { if (res.data) setVehicles(res.data); })
        .catch(err => console.error('Error refreshing vehicles on slot modal open:', err));
    }
  };

  const handleSubmitAssignSlot = async (e) => {
    e.preventDefault();
    if (!selectedBookingForSlot || !assignSlotForm.vehicle_id) {
      alert('Please select an available vehicle.');
      return;
    }

    setSubmittingAssignSlot(true);
    try {
      const prevPaid = parseFloat(selectedBookingForSlot.advance_paid !== null && selectedBookingForSlot.advance_paid !== undefined ? selectedBookingForSlot.advance_paid : (selectedBookingForSlot.collected_amount || selectedBookingForSlot.total_cost || 0));
      const addedPaid = assignSlotPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const totalPaidNow = prevPaid + addedPaid;

      const breakdownStr = assignSlotPaymentRows.map(r => {
        const modeLabel = r.mode === 'cash' ? 'Cash' : r.mode === 'upi' ? 'UPI' : r.mode === 'credit' ? 'Credit' : 'Deposit';
        const rem = r.remarks ? ` (${r.remarks})` : '';
        return `${modeLabel}: ₹${r.amount || 0}${rem}`;
      }).join(' + ');

      const combinedRemarks = [assignSlotForm.remarks, breakdownStr].filter(Boolean).join(' | ');
      const primaryMode = assignSlotPaymentRows.length === 1 ? assignSlotPaymentRows[0].mode : 'mixed';

      await axios.put(
        `${API_BASE}/api/bookings/${selectedBookingForSlot.id}`,
        {
          vehicle_id: assignSlotForm.vehicle_id,
          status: 'active',
          collected_amount: totalPaidNow,
          advance_paid: prevPaid,
          handover_amount: addedPaid,
          advance_payment_mode: selectedBookingForSlot.advance_payment_mode || selectedBookingForSlot.payment_mode || 'cash',
          handover_payment_mode: primaryMode,
          advance_remarks: selectedBookingForSlot.advance_remarks || selectedBookingForSlot.remarks || '',
          handover_remarks: combinedRemarks,
          payment_mode: primaryMode,
          remarks: combinedRemarks || selectedBookingForSlot.remarks,
          start_time: assignSlotForm.assignment_date,
          assignment_date: assignSlotForm.assignment_date,
          pre_booking_date: selectedBookingForSlot.pre_booking_date,
          deposit_amount: Math.min(3500, totalPaidNow),
          cycle_amount: Math.max(0, totalPaidNow - Math.min(3500, totalPaidNow)),
          due_amount: 0
        },
        authHeaders
      );

      const selectedVeh = vehicles.find(v => v.id === assignSlotForm.vehicle_id);
      const updatedBooking = {
        ...selectedBookingForSlot,
        vehicle_id: getVehicleCode(assignSlotForm.vehicle_id),
        vehicle_name: getVehicleCode(assignSlotForm.vehicle_id),
        vehicle_model: selectedVeh?.model || selectedBookingForSlot.vehicle_model || 'LT Commercial EV',
        status: 'active',
        total_cost: totalPaidNow,
        collected_amount: totalPaidNow,
        advance_paid: prevPaid,
        handover_amount: addedPaid,
        advance_payment_mode: selectedBookingForSlot.advance_payment_mode || selectedBookingForSlot.payment_mode || 'cash',
        handover_payment_mode: primaryMode,
        advance_remarks: selectedBookingForSlot.advance_remarks || selectedBookingForSlot.remarks || '',
        handover_remarks: combinedRemarks,
        location: selectedVeh?.location || 'Khajpura Stand',
        payment_mode: primaryMode,
        remarks: combinedRemarks || selectedBookingForSlot.remarks,
        start_time: assignSlotForm.assignment_date,
        assignment_date: assignSlotForm.assignment_date,
        pre_booking_date: selectedBookingForSlot.pre_booking_date || selectedBookingForSlot.created_at,
        advance_booking_id: selectedBookingForSlot.id,
        handover_id: selectedBookingForSlot.handover_id || (`HND-${(selectedBookingForSlot.id || '').replace(/\D/g, '') || Date.now().toString().slice(-6)}`)
      };

      // Record battery swaps for this vehicle assignment in local monthly swap registry
      recordAssignmentSwaps({
        vehicleId: assignSlotForm.vehicle_id,
        vehicleCode: getVehicleCode(assignSlotForm.vehicle_id),
        riderName: selectedBookingForSlot.user_name || '',
        riderPhone: selectedBookingForSlot.user_phone || '',
        swapsCount: assignSlotForm.initial_swaps !== undefined ? assignSlotForm.initial_swaps : 0,
        note: `Vehicle assigned to ${selectedBookingForSlot.user_name || 'Rider'} (Booking #${getShortBookingId(selectedBookingForSlot.id)})`
      });

      setAssignSlotModalOpen(false);
      fetchOperationsData();

      // Automatically download & view official handover receipt
      handleOpenInvoiceWindow(updatedBooking, 'booking_confirm');
    } catch (err) {
      alert('Failed to assign vehicle: ' + (err.response?.data?.error || err.message));
    } finally {
      setSubmittingAssignSlot(false);
    }
  };

  // Open Return Vehicle Modal (Frees up slot)
  const handleOpenReturnVehicleModal = (veh) => {
    setSelectedVehicleToReturn(veh);
    setReturnVehicleForm({
      stand_location: veh.location || stands[0]?.name || 'Rukanpura Stand',
      battery_level: '85',
      remarks: 'Vehicle returned by rider'
    });
    setReturnVehicleModalOpen(true);
  };

  const handleSubmitReturnVehicle = async (e) => {
    e.preventDefault();
    if (!selectedVehicleToReturn) return;

    setSubmittingReturn(true);
    try {
      // Unassign rider and complete rental
      await axios.post(`${API_BASE}/api/vehicles/${selectedVehicleToReturn.id}/unassign-rider`, {}, authHeaders);
      
      if (returnVehicleForm.stand_location) {
        await axios.put(`${API_BASE}/api/vehicles/${selectedVehicleToReturn.id}`, {
          location: returnVehicleForm.stand_location,
          status: 'available'
        }, authHeaders);
      }

      alert(`Vehicle ${selectedVehicleToReturn.id} returned to stand!\nSlot is now FREE and ready to assign to waiting advance bookings.`);
      setReturnVehicleModalOpen(false);
      fetchOperationsData();
    } catch (err) {
      alert('Failed to return vehicle: ' + (err.response?.data?.error || err.message));
    } finally {
      setSubmittingReturn(false);
    }
  };

  // Open Create Advance / Direct Booking Modal (starts fresh with no user selected)
  const handleOpenCreateBookingModal = (defaultType = 'pre_booking') => {
    const mode = typeof defaultType === 'string' ? defaultType : 'pre_booking';
    const defaultPlan = plans.length > 0 ? plans[0] : null;
    const defaultPlanId = defaultPlan ? String(defaultPlan.id) : '';
    const defaultDeposit = defaultPlan?.security_deposit !== undefined && defaultPlan?.security_deposit !== null
      ? String(defaultPlan.security_deposit)
      : '3500';
    const defaultPlanPrice = defaultPlan ? parseFloat(defaultPlan.price || 0) : 1600;
    const defaultPkgTotal = (parseFloat(defaultDeposit || 0) || 0) + defaultPlanPrice;
    const defaultVehId = mode === 'direct' ? (availableVehicles[0]?.id || '') : '';

    setCreateBookingEvSearch('');
    setCreateBookingOnlyAvailable(true);
    setCreateBookingForm({
      user_id: '',
      name: '',
      phone: '',
      email: '',
      kyc_status: 'verified',
      plan_id: defaultPlanId,
      security_deposit: defaultDeposit,
      booking_type: mode,
      vehicle_id: defaultVehId,
      initial_swaps: defaultVehId ? getVehicleSwapCount(defaultVehId) : 0,
      pre_booking_date: getLocalDatetimeString(),
      remarks: ''
    });
    setCreateBookingPaymentRows([
      {
        mode: 'cash',
        amount: mode === 'direct' ? String(defaultPkgTotal) : '1500',
        remarks: ''
      }
    ]);
    setCreateBookingModalOpen(true);
  };

  // Create Advance or Direct Booking
  const handleCreateAdvanceBookingSubmit = async (e) => {
    e.preventDefault();
    if ((!createBookingForm.user_id && (!createBookingForm.name || !createBookingForm.phone)) || !createBookingForm.plan_id) {
      alert('Please enter rider Full Name, Mobile Number and select a Subscription Plan.');
      return;
    }
    if (createBookingForm.booking_type === 'direct' && !createBookingForm.vehicle_id) {
      alert('Please select an EV Scooter to assign for Direct Booking.');
      return;
    }
    setSubmittingCreateBooking(true);
    try {
      const isDirect = createBookingForm.booking_type === 'direct';
      const totalPaid = createBookingPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const selectedPlan = plans.find(p => String(p.id) === String(createBookingForm.plan_id));
      const targetDeposit = createBookingForm.security_deposit !== '' && !isNaN(parseFloat(createBookingForm.security_deposit))
        ? Math.max(0, parseFloat(createBookingForm.security_deposit))
        : (selectedPlan ? parseFloat(selectedPlan.security_deposit ?? 3500) : 3500);
      const allocatedDeposit = Math.min(targetDeposit, totalPaid);
      const allocatedCycle = Math.max(0, totalPaid - allocatedDeposit);

      const breakdownStr = createBookingPaymentRows.map(r => {
        const modeLabel = r.mode === 'cash' ? 'Cash' : r.mode === 'upi' ? 'UPI' : r.mode === 'credit' ? 'Credit' : 'Deposit';
        const rem = r.remarks ? ` (${r.remarks})` : '';
        return `${modeLabel}: ₹${r.amount || 0}${rem}`;
      }).join(' + ');

      const primaryMode = createBookingPaymentRows.length === 1 ? createBookingPaymentRows[0].mode : 'mixed';
      const combinedRemarks = [createBookingForm.remarks, breakdownStr].filter(Boolean).join(' | ');

      const res = await axios.post(`${API_BASE}/api/bookings/create`, {
        ...createBookingForm,
        vehicle_id: isDirect ? createBookingForm.vehicle_id : undefined,
        user_name: createBookingForm.name,
        user_phone: createBookingForm.phone,
        security_deposit: targetDeposit,
        collected_amount: String(totalPaid),
        deposit_amount: allocatedDeposit,
        cycle_amount: allocatedCycle,
        payment_mode: primaryMode,
        remarks: combinedRemarks
      }, authHeaders);

      const selectedVeh = isDirect ? vehicles.find(v => v.id === createBookingForm.vehicle_id) : null;
      const vehCode = isDirect ? getVehicleCode(createBookingForm.vehicle_id) : null;

      if (isDirect && createBookingForm.vehicle_id) {
        recordAssignmentSwaps({
          vehicleId: createBookingForm.vehicle_id,
          vehicleCode: vehCode,
          riderName: createBookingForm.name || '',
          riderPhone: createBookingForm.phone || '',
          swapsCount: createBookingForm.initial_swaps !== undefined ? createBookingForm.initial_swaps : 0,
          note: `Direct EV assignment to ${createBookingForm.name || 'Rider'}`
        });
      }

      const createdBooking = res.data.booking || {
        id: `ADV-${Date.now().toString().slice(-4)}`,
        user_name: createBookingForm.name,
        user_phone: createBookingForm.phone,
        total_cost: totalPaid,
        collected_amount: totalPaid,
        pre_booking_date: createBookingForm.pre_booking_date,
        payment_mode: primaryMode,
        remarks: combinedRemarks
      };

      setCreateBookingModalOpen(false);
      fetchOperationsData();

      // Automatically open downloadable & printable receipt (Handover invoice for Direct, Advance token receipt for Pre-Booking)
      handleOpenInvoiceWindow(
        {
          ...createdBooking,
          user_name: createBookingForm.name || createdBooking.user_name,
          user_phone: createBookingForm.phone || createdBooking.user_phone,
          vehicle_id: isDirect ? vehCode : createdBooking.vehicle_id,
          vehicle_name: isDirect ? vehCode : createdBooking.vehicle_name,
          vehicle_model: isDirect ? (selectedVeh?.model || 'LT Commercial EV') : createdBooking.vehicle_model,
          location: isDirect ? (selectedVeh?.location || 'Rukanpura Stand') : createdBooking.location,
          plan_name: selectedPlan?.name || createdBooking.plan_name || 'Weekly Commercial Rental',
          total_cost: totalPaid,
          collected_amount: totalPaid,
          advance_paid: isDirect ? 0 : totalPaid,
          handover_amount: isDirect ? totalPaid : 0,
          payment_mode: primaryMode,
          remarks: combinedRemarks,
          pre_booking_date: createBookingForm.pre_booking_date,
          assignment_date: isDirect ? createBookingForm.pre_booking_date : undefined
        },
        isDirect ? 'booking_confirm' : undefined
      );
    } catch (err) {
      alert('Error creating booking: ' + (err.response?.data?.error || err.message));
    } finally {
      setSubmittingCreateBooking(false);
    }
  };

  const renderPaymentRowsBuilder = (rows, setRows, targetTotal = null, allowDeposit = false) => {
    const totalEntered = rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
    const hasUpi = rows.some(r => r.mode === 'upi');
    const totalUpiAmount = rows.filter(r => r.mode === 'upi').reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);

    const handleRowChange = (index, field, value) => {
      const updated = [...rows];
      updated[index] = { ...updated[index], [field]: value };
      setRows(updated);
    };

    const handleAddSpecificMode = (mode) => {
      let initialAmt = '';
      if (targetTotal && targetTotal > totalEntered) {
        initialAmt = String(targetTotal - totalEntered);
      }
      setRows([...rows, { mode, amount: initialAmt, remarks: '' }]);
    };

    const handleRemoveRow = (index) => {
      if (rows.length <= 1) return;
      setRows(rows.filter((_, i) => i !== index));
    };

    return (
      <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <label style={{ fontSize: '12px', fontWeight: '700', color: '#0f172a' }}>
            Payment Method Entries
          </label>
          {targetTotal !== null && targetTotal > 0 && (
            <span style={{ fontSize: '11px', fontWeight: '600', color: '#64748b' }}>
              Target Due: <strong style={{ color: '#0f172a' }}>₹{targetTotal.toLocaleString('en-IN')}</strong>
            </span>
          )}
        </div>

        {/* Dynamic Payment Rows */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
          {rows.map((row, idx) => (
            <div key={idx} className="mgmt-payment-row">
              {/* Payment Mode */}
              <select
                value={row.mode}
                onChange={(e) => handleRowChange(idx, 'mode', e.target.value)}
                style={{ padding: '7px 6px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: '600', background: 'white' }}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI / QR</option>
                <option value="credit">Credit / Udhar</option>
                {allowDeposit && <option value="deposit">Security Deposit</option>}
              </select>

              {/* Amount */}
              <input
                type="number"
                min="0"
                placeholder="Amount ₹"
                value={row.amount}
                onChange={(e) => handleRowChange(idx, 'amount', e.target.value)}
                style={{ padding: '7px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: '700', background: 'white', boxSizing: 'border-box' }}
                required
              />

              {/* Remarks */}
              <input
                type="text"
                placeholder={row.mode === 'upi' ? 'UTR Ref No.' : row.mode === 'credit' ? 'Promise Date / Udhar note' : 'Remark (optional)'}
                value={row.remarks}
                onChange={(e) => handleRowChange(idx, 'remarks', e.target.value)}
                style={{ padding: '7px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '11px', background: 'white', boxSizing: 'border-box' }}
              />

              {/* Trash icon button */}
              {rows.length > 1 ? (
                <button
                  type="button"
                  onClick={() => handleRemoveRow(idx)}
                  style={{ background: '#fee2e2', color: '#ef4444', border: '1px solid #fca5a5', borderRadius: '6px', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  title="Remove Method"
                >
                  <Trash2 size={13} />
                </button>
              ) : (
                <div style={{ width: '28px' }} />
              )}
            </div>
          ))}
        </div>

        {/* Quick Add Bar for Adding Payment Methods Multiple Times */}
        <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '8px', marginBottom: '8px' }}>
          <div style={{ fontSize: '11px', fontWeight: '600', color: '#64748b', marginBottom: '6px' }}>
            + Click to Add Payment Method:
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleAddSpecificMode('cash')}
              style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', borderRadius: '6px', padding: '4px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
            >
              <Plus size={12} /> Cash
            </button>
            <button
              type="button"
              onClick={() => handleAddSpecificMode('upi')}
              style={{ background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', borderRadius: '6px', padding: '4px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
            >
              <Plus size={12} /> UPI
            </button>
            <button
              type="button"
              onClick={() => handleAddSpecificMode('credit')}
              style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '6px', padding: '4px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
            >
              <Plus size={12} /> Credit / Udhar
            </button>
          </div>
        </div>

        {/* Total Summary Counter */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <div style={{ fontSize: '12px', fontWeight: '700', color: targetTotal !== null && targetTotal > 0 && totalEntered < targetTotal ? '#d97706' : '#16a34a' }}>
            Total Payment Added: ₹{totalEntered.toLocaleString('en-IN')}
          </div>
        </div>
      </div>
    );
  };

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setSearchQuery('');
  };

  return (
    <div>
      {/* ============================================================ */}
      {/* 3 QUICK MAIN ACTION TABS */}
      {/* ============================================================ */}
      <div className="mgmt-tabs-bar">
        <div className="mgmt-tabs-container">
          
          {/* Tab 1: Service Billing */}
          <button
            onClick={() => handleTabSwitch('service')}
            className="mgmt-tab-btn"
            style={{
              borderBottom: activeTab === 'service' ? '3px solid #0284c7' : '3px solid transparent',
              background: activeTab === 'service' ? '#f0f9ff' : 'white',
              color: activeTab === 'service' ? '#0369a1' : '#475569',
              fontWeight: activeTab === 'service' ? '700' : '500'
            }}
          >
            <Wrench size={16} color={activeTab === 'service' ? '#0284c7' : '#64748b'} />
            <span>1. Service Billing</span>
            <span style={{ fontSize: '11px', background: '#e2e8f0', color: '#475569', padding: '1px 6px', borderRadius: '4px', fontWeight: '600' }}>
              {maintenanceLogs.filter(m => m.status === 'in_progress').length} In Service
            </span>
          </button>

          {/* Tab 2: Rent & Payments */}
          <button
            onClick={() => handleTabSwitch('rent')}
            className="mgmt-tab-btn"
            style={{
              borderLeft: '1px solid #e2e8f0',
              borderRight: '1px solid #e2e8f0',
              borderBottom: activeTab === 'rent' ? '3px solid #0284c7' : '3px solid transparent',
              background: activeTab === 'rent' ? '#f0f9ff' : 'white',
              color: activeTab === 'rent' ? '#0369a1' : '#475569',
              fontWeight: activeTab === 'rent' ? '700' : '500'
            }}
          >
            <DollarSign size={16} color={activeTab === 'rent' ? '#0284c7' : '#64748b'} />
            <span>2. Rent & Payments</span>
            {rentalsWithProof.length > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', background: '#fef3c7', color: '#b45309', padding: '1px 6px', borderRadius: '4px', fontWeight: '700', border: '1px solid #fde68a' }}>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#d97706', display: 'inline-block' }} />
                {rentalsWithProof.length} Proof
              </span>
            )}
            {overdueRentals.length > 0 && (
              <span style={{ fontSize: '11px', background: '#fee2e2', color: '#dc2626', padding: '1px 6px', borderRadius: '4px', fontWeight: '700' }}>
                {overdueRentals.length} Due
              </span>
            )}
          </button>

          {/* Tab 3: Advance Bookings & Allocations */}
          <button
            onClick={() => handleTabSwitch('advance-bookings')}
            className="mgmt-tab-btn"
            style={{
              borderBottom: activeTab === 'advance-bookings' ? '3px solid #0284c7' : '3px solid transparent',
              background: activeTab === 'advance-bookings' ? '#f0f9ff' : 'white',
              color: activeTab === 'advance-bookings' ? '#0369a1' : '#475569',
              fontWeight: activeTab === 'advance-bookings' ? '700' : '500'
            }}
          >
            <Calendar size={16} color={activeTab === 'advance-bookings' ? '#0284c7' : '#64748b'} />
            <span>3. Advance Bookings & Slots</span>
            <span style={{ fontSize: '11px', background: '#e0f2fe', color: '#0369a1', padding: '1px 6px', borderRadius: '4px', fontWeight: '600' }}>
              {advanceBookingsQueue.length} Queued
            </span>
          </button>

          {/* Quick Hub: Dues Management */}
          <button
            onClick={() => navigate('/dues')}
            className="mgmt-tab-btn"
            style={{
              borderLeft: '1px solid #e2e8f0',
              borderBottom: '3px solid transparent',
              background: '#fef2f2',
              color: '#dc2626',
              fontWeight: '700'
            }}
            title="Open Dedicated Dues Management Hub"
          >
            <AlertTriangle size={16} color="#dc2626" />
            <span>Manage All Dues</span>
            {overdueRentals.length > 0 && (
              <span style={{ fontSize: '11px', background: '#fee2e2', color: '#b91c1c', padding: '1px 6px', borderRadius: '4px', fontWeight: '800' }}>
                {overdueRentals.length} Action Needed
              </span>
            )}
          </button>
        </div>

        <div className="mgmt-tabs-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Direct Add Product Button */}
          <button
            onClick={() => handleOpenAddProductModal('', 'catalog')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '12px 16px',
              background: '#0284c7',
              border: 'none',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: '700',
              color: 'white',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)',
              transition: 'all 0.15s ease'
            }}
            title="Directly add a new product or spare part to inventory"
          >
            <Plus size={15} />
            <span>Add Product</span>
          </button>

          {/* Refresh Button */}
          <button
            onClick={fetchOperationsData}
            disabled={loading}
            className="mgmt-sync-btn"
          >
            <RefreshCw size={14} />
            <span>{loading ? 'Refreshing...' : 'Sync Fleet'}</span>
          </button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* TAB 1 CONTENT: SERVICE BILLING */}
      {/* ============================================================ */}
      {activeTab === 'service' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

          
          {/* Two-column layout: Form Left + Pricing Panel Right */}
          <div className="mgmt-service-grid">

          {/* LEFT: Service & Billing Entry Form */}
          <div className="mgmt-service-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#0f172a', margin: '0 0 4px 0' }}>
                  Service Billing & Time Estimation
                </h3>
                <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>
                  Search any vehicle number (e.g. LT001, LT005) or driver name to load rider details and generate bill.
                </p>
              </div>
              {selectedServiceVehicle && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedServiceVehicle(null);
                    setServiceSearchPlate('');
                    setServiceForm(prev => ({ ...prev, vehicle_id: '', billed_to: 'company' }));
                  }}
                  style={{
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    padding: '4px 9px',
                    fontSize: '11px',
                    fontWeight: '700',
                    color: '#64748b',
                    cursor: 'pointer'
                  }}
                >
                  Clear Selection
                </button>
              )}
            </div>

            {/* Selected Vehicle & Driver Summary Banner */}
            {selectedServiceVehicle ? (
              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div className="mgmt-tabs-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '16px', fontWeight: '800', color: '#0369a1' }}>{getVehicleCode(selectedServiceVehicle)}</span>
                    <span style={{ fontSize: '11px', background: '#e0f2fe', color: '#0284c7', padding: '2px 8px', borderRadius: '4px', fontWeight: '700' }}>
                      EV Scooter
                    </span>
                  </div>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    background: selectedServiceVehicle.status === 'maintenance' ? '#fef3c7' : '#dcfce7',
                    color: selectedServiceVehicle.status === 'maintenance' ? '#b45309' : '#16a34a'
                  }}>
                    {selectedServiceVehicle.status === 'maintenance' ? 'In Service' : 'On Road'}
                  </span>
                </div>
                <div className="mgmt-vehicle-summary-grid">
                  <div>Driver / Rider: <strong style={{ color: '#0f172a' }}>{selectedServiceVehicle.renter || 'Fleet (Unassigned)'}</strong></div>
                  <div>Driver Mobile: <strong style={{ color: '#0f172a' }}>{selectedServiceVehicle.renter_phone || 'N/A'}</strong></div>
                  <div>Station Location: <strong>{selectedServiceVehicle.location || 'Rukanpura Stand'}</strong></div>
                  <div>Vehicle Number: <strong>{getVehicleCode(selectedServiceVehicle)}</strong></div>
                </div>
              </div>
            ) : (
              <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '12px', color: '#64748b', textAlign: 'center' }}>
                🔍 Type vehicle number (e.g. LT001, LT005) or driver name to load rider details.
              </div>
            )}

            <form onSubmit={handleSubmitServiceBilling}>
              
              {/* Single Searchable Vehicle Input with Dropdown OR Manual Vehicle Entry */}
              <div style={{ position: 'relative', marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '600', color: '#475569', margin: 0 }}>
                    {isManualVehicle ? 'Enter Vehicle Number Manually' : 'Search & Select Vehicle / Driver'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualVehicle(!isManualVehicle);
                      setVehicleDropdownOpen(false);
                    }}
                    style={{
                      background: isManualVehicle ? '#e0f2fe' : '#f8fafc',
                      color: isManualVehicle ? '#0284c7' : '#475569',
                      border: '1px solid ' + (isManualVehicle ? '#0284c7' : '#cbd5e1'),
                      borderRadius: '6px',
                      padding: '3px 8px',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    {isManualVehicle ? '📋 Select from Fleet' : '✏️ Enter Manually'}
                  </button>
                </div>

                {isManualVehicle ? (
                  <div>
                    <input
                      type="text"
                      placeholder="Type any vehicle # (e.g. LT016, DL01AB1234, Custom Bike)..."
                      value={serviceForm.vehicle_id}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setServiceForm(prev => ({ ...prev, vehicle_id: val }));
                        setVehicleSearchQuery(val);
                      }}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1.5px solid #0284c7',
                        background: '#f0f9ff',
                        fontSize: '13px',
                        fontWeight: '700',
                        boxSizing: 'border-box'
                      }}
                      required
                    />
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                      ✏️ Manual entry mode: Any custom or unregistered vehicle number will be saved.
                    </div>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="text"
                      placeholder="Type vehicle number (e.g. LT001, LT005, Ajeet, 9128)..."
                      value={vehicleSearchQuery}
                      onFocus={() => setVehicleDropdownOpen(true)}
                      onChange={(e) => {
                        setVehicleSearchQuery(e.target.value);
                        handleServicePlateInputChange(e.target.value);
                        setVehicleDropdownOpen(true);
                      }}
                      style={{
                        width: '100%',
                        padding: '9px 34px 9px 32px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14px',
                        fontWeight: '600',
                        boxSizing: 'border-box',
                        minHeight: '42px'
                      }}
                      required
                    />
                    {vehicleSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setVehicleSearchQuery('');
                          setServiceSearchPlate('');
                          setVehicleDropdownOpen(false);
                        }}
                        style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px', fontSize: '13px', fontWeight: '700' }}
                        title="Clear vehicle input"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )}

                {/* Floating Search Dropdown */}
                {!isManualVehicle && vehicleDropdownOpen && matchingSearchVehicles.length > 0 && (
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    background: 'white',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    marginTop: '4px',
                    maxHeight: '220px',
                    overflowY: 'auto',
                    zIndex: 50,
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                  }}>
                    {matchingSearchVehicles.map(v => {
                      const vCode = getVehicleCode(v);
                      return (
                        <div
                          key={v.id}
                          onClick={() => handleSelectServiceVehicle(v)}
                          style={{
                            padding: '10px 14px',
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: selectedServiceVehicle?.id === v.id ? '#f0f9ff' : 'white'
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: '800', fontSize: '14px', color: '#0369a1' }}>
                              {vCode}
                            </div>
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                              Driver: <strong>{v.renter || 'Fleet (Unassigned)'}</strong> {v.renter_phone ? `• 📞 ${v.renter_phone}` : ''}
                            </div>
                          </div>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: '600',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            background: v.renter ? '#dcfce7' : (v.status === 'maintenance' ? '#fef3c7' : '#f1f5f9'),
                            color: v.renter ? '#16a34a' : (v.status === 'maintenance' ? '#b45309' : '#475569')
                          }}>
                            {v.renter ? 'Assigned' : (v.status === 'maintenance' ? 'In Service' : 'Stand')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Auto-fetched Vehicle / Past Vehicles for Selected Rider */}
                {selectedServiceRider && riderUsedVehicles.length > 0 && (
                  <div style={{ marginTop: '8px', padding: '8px 10px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: '700', color: '#166534' }}>
                        🛵 Vehicles used by {selectedServiceRider.name}:
                      </span>
                      <span style={{ fontSize: '10px', color: '#15803d' }}>
                        Click to apply
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {riderUsedVehicles.map((uv, idx) => {
                        const isSelected = serviceForm.vehicle_id === uv.vehicle_id;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => applyVehicleToServiceForm(uv.vehicle_id)}
                            style={{
                              background: isSelected ? '#15803d' : 'white',
                              color: isSelected ? 'white' : '#166534',
                              border: '1px solid #86efac',
                              borderRadius: '4px',
                              padding: '3px 8px',
                              fontSize: '11px',
                              fontWeight: isSelected ? '700' : '500',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <span>{uv.vehicle_id}</span>
                            <span style={{ opacity: 0.85, fontSize: '10px' }}>({uv.model || 'LT.ev'})</span>
                            {uv.source === 'active_rental' && <span style={{ fontSize: '9px', background: '#22c55e', color: 'white', borderRadius: '3px', padding: '0 3px' }}>Active</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Manual Rider Selection (Old Riders or Current Riders) */}
              <div style={{ position: 'relative', marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '600', color: '#475569', margin: 0 }}>
                    Billed Rider (Old or Current Rider)
                  </label>
                  {selectedServiceRider && (
                    <button
                      type="button"
                      onClick={handleClearServiceRider}
                      style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '11px', cursor: 'pointer', fontWeight: '600', padding: 0 }}
                    >
                      ✕ Clear / Unlink Rider
                    </button>
                  )}
                </div>

                <div style={{ position: 'relative' }}>
                  <User size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    placeholder="Search rider by name, phone or email (e.g. Roushan, 74849...)"
                    value={serviceRiderSearch}
                    onFocus={() => setServiceRiderDropdownOpen(true)}
                    onChange={(e) => {
                      setServiceRiderSearch(e.target.value);
                      setServiceRiderDropdownOpen(true);
                    }}
                    style={{
                      width: '100%',
                      padding: '9px 34px 9px 32px',
                      borderRadius: '6px',
                      border: selectedServiceRider ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                      background: selectedServiceRider ? '#f0f9ff' : 'white',
                      fontSize: '14px',
                      fontWeight: selectedServiceRider ? '700' : 'normal',
                      boxSizing: 'border-box',
                      minHeight: '42px'
                    }}
                  />
                  {serviceRiderSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setServiceRiderSearch('');
                        setServiceRiderDropdownOpen(false);
                      }}
                      style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px', fontSize: '13px', fontWeight: '700' }}
                      title="Clear rider search"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {serviceRiderDropdownOpen && matchingSearchRiders.length > 0 && (
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    background: 'white',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    marginTop: '4px',
                    maxHeight: '200px',
                    overflowY: 'auto',
                    zIndex: 50,
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)'
                  }}>
                    {matchingSearchRiders.map(u => (
                      <div
                        key={u.id}
                        onClick={() => handleSelectServiceRider(u)}
                        style={{
                          padding: '8px 12px',
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          background: selectedServiceRider?.id === u.id ? '#f0f9ff' : 'white'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: '700', fontSize: '13px', color: '#0f172a' }}>
                            {u.name}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            📞 {u.phone || 'No phone'} {u.assigned_vehicle_id ? `• EV: ${u.assigned_vehicle_id}` : '• Past / Unassigned Rider'}
                          </div>
                        </div>
                        <span style={{ fontSize: '11px', color: '#0284c7', fontWeight: '600' }}>
                          Select
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Workshop Services from Catalog with Per-Service & Full Waiver */}
              <div style={{ marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '600', color: '#475569', margin: 0 }}>
                    Workshop Services (Catalog & Pricing)
                  </label>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>
                    Select services to add to bill
                  </span>
                </div>

                {/* Service Selection Chips from Catalog */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '140px', overflowY: 'auto', padding: '8px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '8px' }}>
                  {catalogServices.map(svc => {
                    const isSelected = selectedServicesList.some(s => s.id === svc.id);
                    const selectedItem = selectedServicesList.find(s => s.id === svc.id);
                    const isWaived = waiveServiceCharge || Boolean(selectedItem?.waived);
                    const price = parseFloat(svc.price || 0);

                    return (
                      <div
                        key={svc.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          border: isSelected ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                          background: isSelected ? '#f0f9ff' : 'white',
                          fontSize: '12px'
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleAddService(svc)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            fontWeight: isSelected ? '700' : '500',
                            color: isSelected ? '#0369a1' : '#334155',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <span>{isSelected ? '✓ ' : '+ '}{svc.name}</span>
                          <span style={{
                            fontWeight: '700',
                            color: isWaived ? '#16a34a' : (isSelected ? '#0284c7' : '#059669'),
                            textDecoration: isWaived ? 'line-through' : 'none'
                          }}>
                            ₹{price}
                          </span>
                        </button>

                        {/* Per-Service Waiver Button when service is selected */}
                        {isSelected && !waiveServiceCharge && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleWaiveSingleService(svc.id);
                            }}
                            title={isWaived ? "Restore labor charge" : "Waive charge for this specific service"}
                            style={{
                              border: 'none',
                              borderRadius: '3px',
                              padding: '2px 5px',
                              fontSize: '10px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              background: isWaived ? '#bbf7d0' : '#f1f5f9',
                              color: isWaived ? '#166534' : '#64748b'
                            }}
                          >
                            {isWaived ? '✨ Waived' : 'Waive'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {catalogServices.length === 0 && (
                    <div style={{ fontSize: '11px', color: '#64748b' }}>No services in catalog. Add them in Assets &gt; Services.</div>
                  )}
                </div>

                {/* Master Waiver Toggle: Waive ALL services */}
                <div
                  onClick={() => handleToggleFullServiceWaiver(!waiveServiceCharge)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    border: waiveServiceCharge ? '1.5px solid #16a34a' : '1px dashed #cbd5e1',
                    background: waiveServiceCharge ? '#f0fdf4' : '#f8fafc',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      margin: 0,
                      fontSize: '12px',
                      fontWeight: waiveServiceCharge ? '700' : '600',
                      color: waiveServiceCharge ? '#15803d' : '#475569'
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      id="waive-all-service-charges-toggle"
                      checked={waiveServiceCharge}
                      onChange={(e) => handleToggleFullServiceWaiver(e.target.checked)}
                      style={{
                        width: '16px',
                        height: '16px',
                        cursor: 'pointer',
                        accentColor: '#16a34a'
                      }}
                    />
                    <span>Waive Off All Service Charges (100% Free Labor / Inspection)</span>
                  </label>

                  {waiveServiceCharge ? (
                    <span style={{
                      fontSize: '10.5px',
                      fontWeight: '700',
                      background: '#bbf7d0',
                      color: '#166534',
                      padding: '2px 8px',
                      borderRadius: '4px'
                    }}>
                      ✓ ALL SERVICES WAIVED
                    </span>
                  ) : (
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                      Click to waive all
                    </span>
                  )}
                </div>
              </div>

              {/* Spare Parts / Products Replaced Multi-Select from Catalog */}
              <div style={{ marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '600', color: '#475569', margin: 0 }}>
                    Spare Parts / Products Replaced (Auto-Calculates Bill)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setInlineAddOpen(!inlineAddOpen);
                      if (!inlineAddOpen) {
                        setInlinePartForm(prev => ({ ...prev, name: partSearchQuery.trim() }));
                      }
                    }}
                    style={{
                      background: inlineAddOpen ? '#dcfce7' : '#ecfdf5',
                      border: '1px solid #10b981',
                      color: '#047857',
                      borderRadius: '6px',
                      padding: '3px 9px',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.15s ease'
                    }}
                    title="Quickly add a new product directly in this section"
                  >
                    <Plus size={12} />
                    <span>{inlineAddOpen ? 'Close Quick Add' : '+ Add New Product'}</span>
                  </button>
                </div>

                {/* Inline Success Notice */}
                {inlineSuccessMsg && (
                  <div style={{
                    background: '#f0fdf4',
                    border: '1px solid #86efac',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    marginBottom: '8px',
                    fontSize: '11px',
                    color: '#15803d',
                    fontWeight: '700',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <span>{inlineSuccessMsg}</span>
                    <button
                      type="button"
                      onClick={() => setInlineSuccessMsg('')}
                      style={{ background: 'none', border: 'none', color: '#15803d', cursor: 'pointer', fontSize: '12px', padding: 0 }}
                    >
                      ✕
                    </button>
                  </div>
                )}

                {/* Quick Search & Filter for Parts */}
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <Search size={12} color="#94a3b8" style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="text"
                      placeholder="Type part name to search or auto-add if not in catalog..."
                      value={partSearchQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPartSearchQuery(val);
                        setInlinePartForm(prev => ({ ...prev, name: val }));
                      }}
                      style={{
                        width: '100%',
                        padding: '6px 8px 6px 26px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '11px',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                  {partSearchQuery.trim() && !inlineAddOpen && filteredCatalogParts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setInlinePartForm(prev => ({ ...prev, name: partSearchQuery.trim() }));
                        setInlineAddOpen(true);
                      }}
                      style={{
                        background: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        color: '#0369a1',
                        borderRadius: '6px',
                        padding: '4px 9px',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Plus size={11} />
                      <span>Add as New Product</span>
                    </button>
                  )}
                </div>

                {/* AUTO-SHOW INLINE PRODUCT CREATION BOX (No dedicated card/modal needed!) */}
                {(inlineAddOpen || (partSearchQuery.trim().length > 0 && filteredCatalogParts.length === 0)) && (
                  <div style={{
                    background: '#f0fdf4',
                    border: '1.5px solid #86efac',
                    borderRadius: '10px',
                    padding: '12px 14px',
                    marginBottom: '10px',
                    boxShadow: '0 2px 6px rgba(22, 163, 74, 0.08)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '13px' }}>✨</span>
                        <span style={{ fontSize: '12px', fontWeight: '800', color: '#166534' }}>
                          {filteredCatalogParts.length === 0 && partSearchQuery.trim() 
                            ? `Part not found in catalog. Add "${partSearchQuery.trim()}" directly below:` 
                            : 'Directly Add New Product to Catalog & Bill:'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setInlineAddOpen(false);
                          setPartSearchQuery('');
                        }}
                        style={{ background: 'none', border: 'none', color: '#166534', cursor: 'pointer', fontSize: '11px', fontWeight: '600' }}
                      >
                        ✕ Close
                      </button>
                    </div>

                    {/* Inline Fields Row: Name, Category, Price, Qty */}
                    <div className="mgmt-inline-add-grid">
                      <div>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#166534', marginBottom: '3px' }}>
                          Part Name *
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Brake Lever, Rear Bulb"
                          value={inlinePartForm.name || partSearchQuery}
                          onChange={(e) => {
                            setInlinePartForm(prev => ({ ...prev, name: e.target.value }));
                            setPartSearchQuery(e.target.value);
                          }}
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: '1px solid #86efac',
                            fontSize: '11px',
                            fontWeight: '600',
                            background: 'white',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#166534', marginBottom: '3px' }}>
                          Category
                        </label>
                        <select
                          value={inlinePartForm.category}
                          onChange={(e) => setInlinePartForm(prev => ({ ...prev, category: e.target.value }))}
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: '1px solid #86efac',
                            fontSize: '11px',
                            background: 'white',
                            boxSizing: 'border-box'
                          }}
                        >
                          <option value="Brakes & Cables">Brakes & Cables</option>
                          <option value="Tyres & Wheels">Tyres & Wheels</option>
                          <option value="Electrical & Lights">Electrical & Lights</option>
                          <option value="Battery & Charger">Battery & Charger</option>
                          <option value="Body & Fiber Guards">Body & Fiber Guards</option>
                          <option value="Motor & Suspension">Motor & Suspension</option>
                          <option value="General & Consumables">General & Consumables</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#166534', marginBottom: '3px' }}>
                          Selling Price (₹) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 250"
                          value={inlinePartForm.selling_price}
                          onChange={(e) => setInlinePartForm(prev => ({ ...prev, selling_price: e.target.value }))}
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: '1.5px solid #16a34a',
                            fontSize: '11px',
                            fontWeight: '700',
                            color: '#15803d',
                            background: 'white',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#166534', marginBottom: '3px' }}>
                          Initial Qty
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="50"
                          value={inlinePartForm.stock_quantity}
                          onChange={(e) => setInlinePartForm(prev => ({ ...prev, stock_quantity: e.target.value }))}
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: '1px solid #86efac',
                            fontSize: '11px',
                            background: 'white',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>
                    </div>

                    {/* Optional "More" Dropdown Toggle */}
                    <div style={{ marginBottom: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setInlinePartForm(prev => ({ ...prev, showMore: !prev.showMore }))}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#047857',
                          fontSize: '11px',
                          fontWeight: '700',
                          cursor: 'pointer',
                          padding: '2px 0',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <span>{inlinePartForm.showMore ? '▲ Hide Optional Details' : '▼ More Optional Details (Image & Description)'}</span>
                      </button>

                      {inlinePartForm.showMore && (
                        <div style={{ marginTop: '6px', padding: '8px', background: 'white', borderRadius: '6px', border: '1px solid #d1fae5', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#334155', marginBottom: '3px' }}>
                              Photo (Upload or URL)
                            </label>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                              <label style={{
                                background: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                fontSize: '10px',
                                fontWeight: '600',
                                cursor: inlineUploadingImage ? 'not-allowed' : 'pointer',
                                whiteSpace: 'nowrap'
                              }}>
                                <Upload size={10} style={{ display: 'inline', marginRight: '3px' }} />
                                {inlineUploadingImage ? 'Uploading...' : 'Upload'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  onChange={handleInlineProductImageUpload}
                                  disabled={inlineUploadingImage}
                                />
                              </label>
                              <input
                                type="text"
                                placeholder="Or paste image URL"
                                value={inlinePartForm.image_url}
                                onChange={(e) => setInlinePartForm(prev => ({ ...prev, image_url: e.target.value }))}
                                style={{ flex: 1, padding: '4px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '10px' }}
                              />
                            </div>
                            {inlinePartForm.image_url && (
                              <div style={{ marginTop: '4px', fontSize: '10px', color: '#16a34a' }}>✓ Image attached</div>
                            )}
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#334155', marginBottom: '3px' }}>
                              Description / Notes
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. LocalToto EV 2.0 compatible"
                              value={inlinePartForm.description}
                              onChange={(e) => setInlinePartForm(prev => ({ ...prev, description: e.target.value }))}
                              style={{ width: '100%', padding: '4px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '10px', boxSizing: 'border-box' }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Submit Button */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={inlineSaving}
                        onClick={handleSaveInlineProduct}
                        style={{
                          background: '#15803d',
                          color: 'white',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '6px 14px',
                          fontSize: '11px',
                          fontWeight: '700',
                          cursor: inlineSaving ? 'not-allowed' : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          boxShadow: '0 2px 4px rgba(21, 128, 61, 0.25)'
                        }}
                      >
                        <Plus size={13} />
                        <span>{inlineSaving ? 'Adding...' : 'Add Product & Select'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', maxHeight: '140px', overflowY: 'auto', padding: '10px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  {filteredCatalogParts.map(part => {
                    const isSelected = selectedParts.some(p => p.id === part.id);
                    const mrp = parseFloat(part.mrp || part.price || 0);
                    return (
                      <button
                        key={part.id}
                        type="button"
                        onClick={() => togglePartSelection(part)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '8px',
                          border: isSelected ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                          background: isSelected ? '#f0f9ff' : 'white',
                          color: isSelected ? '#0369a1' : '#334155',
                          fontSize: '11px',
                          fontWeight: isSelected ? '700' : '500',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          boxShadow: isSelected ? '0 2px 6px rgba(2, 132, 199, 0.15)' : 'none',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {part.image_url ? (
                          <img 
                            src={part.image_url.startsWith('http') || part.image_url.startsWith('/') ? part.image_url : `/${part.image_url}`} 
                            alt={part.name} 
                            style={{ width: '20px', height: '20px', borderRadius: '4px', objectFit: 'cover', border: '1px solid #e2e8f0' }} 
                          />
                        ) : (
                          <span style={{ fontSize: '12px' }}>📦</span>
                        )}
                        <span>{isSelected ? '✓ ' : '+ '}{part.name}</span>
                        <span style={{ fontWeight: '700', color: isSelected ? '#0284c7' : '#059669', background: isSelected ? '#e0f2fe' : '#ecfdf5', padding: '1px 5px', borderRadius: '4px' }}>
                          ₹{mrp}
                        </span>
                        <span style={{ 
                          fontSize: '10px', 
                          color: part.stock_quantity <= 5 ? '#dc2626' : '#64748b', 
                          background: part.stock_quantity <= 5 ? '#fee2e2' : '#f1f5f9', 
                          padding: '1px 5px', 
                          borderRadius: '4px',
                          fontWeight: '600'
                        }}>
                          {part.stock_quantity > 0 ? `${part.stock_quantity} left` : 'Out of stock'}
                        </span>
                      </button>
                    );
                  })}
                  {filteredCatalogParts.length === 0 && !inlineAddOpen && !partSearchQuery.trim() && (
                    <div style={{ fontSize: '11px', color: '#64748b', padding: '4px' }}>No spare parts in catalog.</div>
                  )}
                </div>
              </div>

              {/* Issue Description */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '6px' }}>
                  Work Details / Issue Description (Optional)
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g. Replaced rear tyre tube and adjusted brake wire (Optional)"
                  value={serviceForm.issue_description}
                  onChange={(e) => setServiceForm(prev => ({ ...prev, issue_description: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              {/* Cost & Billed To in Grid */}
              <div className="mgmt-form-grid-2" style={{ marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '6px' }}>
                    Bill Amount (₹) {waiveServiceCharge && <span style={{ color: '#16a34a', fontWeight: '700' }}>(Service Waived)</span>}
                  </label>
                  <input
                    type="number"
                    placeholder="0"
                    value={serviceForm.cost}
                    onChange={(e) => setServiceForm(prev => ({ ...prev, cost: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: waiveServiceCharge ? '1.5px solid #86efac' : '1px solid #cbd5e1',
                      background: waiveServiceCharge ? '#f0fdf4' : 'white',
                      fontSize: '13px',
                      fontWeight: '600',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '6px' }}>
                    Billed To
                  </label>
                  <select
                    value={serviceForm.billed_to}
                    onChange={(e) => setServiceForm(prev => ({ ...prev, billed_to: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                  >
                    <option value="company">Company (Fleet Expense)</option>
                    <option value="rider">Rider (Charge to Renter)</option>
                  </select>
                </div>
              </div>

              {/* Status Selector: Touch-Friendly Segmented Buttons */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Work Status
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setServiceForm(prev => ({ ...prev, status: 'in_progress', payment_status: 'pending' }))}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: serviceForm.status === 'in_progress' ? '2px solid #d97706' : '1px solid #cbd5e1',
                      background: serviceForm.status === 'in_progress' ? '#fef3c7' : '#ffffff',
                      color: serviceForm.status === 'in_progress' ? '#b45309' : '#475569',
                      cursor: 'pointer',
                      fontWeight: '700',
                      fontSize: '12.5px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      transition: 'all 0.15s ease',
                      minHeight: '42px'
                    }}
                  >
                    <span>🔧 In Progress</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setServiceForm(prev => ({ ...prev, status: 'completed' }))}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: serviceForm.status === 'completed' ? '2px solid #16a34a' : '1px solid #cbd5e1',
                      background: serviceForm.status === 'completed' ? '#dcfce7' : '#ffffff',
                      color: serviceForm.status === 'completed' ? '#15803d' : '#475569',
                      cursor: 'pointer',
                      fontWeight: '700',
                      fontSize: '12.5px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      transition: 'all 0.15s ease',
                      minHeight: '42px'
                    }}
                  >
                    <span>✅ Completed</span>
                  </button>
                </div>
              </div>

              {/* Initial Payment Status Selector */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Initial Payment Status
                </label>
                <select
                  value={serviceForm.payment_status}
                  onChange={(e) => setServiceForm(prev => ({ ...prev, payment_status: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box', fontWeight: '700', color: serviceForm.payment_status === 'paid' ? '#16a34a' : '#ea580c', minHeight: '42px' }}
                >
                  <option value="pending">⚠️ Payment Pending / Due (Update Payment Later)</option>
                  <option value="paid">✓ Paid & Settled Now</option>
                </select>
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                  💡 Generate and send invoice first — you can update payment method (Cash, UPI, Deposit) anytime later!
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={submittingService}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#0284c7',
                  color: 'white',
                  fontWeight: '700',
                  fontSize: '14px',
                  cursor: submittingService ? 'not-allowed' : 'pointer',
                  minHeight: '46px',
                  boxShadow: '0 2px 8px rgba(2, 132, 199, 0.3)',
                  transition: 'all 0.15s ease'
                }}
              >
                {submittingService ? 'Saving Service Bill...' : 'Save Service Bill & Update Vehicle →'}
              </button>
            </form>
          </div>

          {/* RIGHT: Live Pricing Panel */}
          <div id="mgmt-price-estimate-panel" className="mgmt-pricing-panel" style={{ position: 'sticky', top: '20px' }}>
            {/* Summary Card */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              borderRadius: '12px',
              padding: '20px',
              color: 'white',
              marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                <span style={{ fontSize: '18px' }}>🧾</span>
                <h3 style={{ margin: 0, fontSize: '14px', fontWeight: '700', color: 'white', letterSpacing: '0.5px' }}>LIVE PRICE ESTIMATE</h3>
              </div>

              {/* Vehicle badge */}
              {selectedServiceVehicle ? (
                <div style={{
                  background: 'rgba(255,255,255,0.1)',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  marginBottom: '14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: '800', color: '#7dd3fc' }}>{getVehicleCode(selectedServiceVehicle)}</div>
                    <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>{selectedServiceVehicle.renter || 'Fleet Vehicle'}</div>
                  </div>
                  <span style={{
                    fontSize: '10px', fontWeight: '700', padding: '3px 8px', borderRadius: '6px',
                    background: serviceForm.billed_to === 'rider' ? '#fbbf24' : '#34d399',
                    color: '#0f172a'
                  }}>
                    {serviceForm.billed_to === 'rider' ? 'RIDER BILLED' : 'COMPANY EXP.'}
                  </span>
                </div>
              ) : (
                <div style={{
                  background: 'rgba(255,255,255,0.06)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  marginBottom: '14px',
                  fontSize: '12px',
                  color: '#64748b',
                  textAlign: 'center'
                }}>
                  Select a vehicle to begin
                </div>
              )}

              {/* Line items */}
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px' }}>

                {/* Service charge line items */}
                {selectedServicesList.length > 0 ? (
                  selectedServicesList.map(s => {
                    const originalPrice = parseFloat(s.price || 0);
                    const isWaived = waiveServiceCharge || Boolean(s.waived);
                    return (
                      <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                        <div style={{ flex: 1, paddingRight: '8px' }}>
                          <div style={{ fontSize: '12px', color: '#cbd5e1', fontWeight: '500' }}>🔧 {s.name}</div>
                          <div style={{ fontSize: '10px', color: isWaived ? '#4ade80' : '#64748b', marginTop: '2px', fontWeight: isWaived ? '600' : 'normal' }}>
                            {isWaived ? '✨ Service charge waived off' : 'Labor charge'}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {isWaived ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '11px', color: '#94a3b8', textDecoration: 'line-through' }}>₹{originalPrice.toLocaleString('en-IN')}</span>
                              <span style={{ fontSize: '13px', fontWeight: '800', color: '#4ade80' }}>₹0</span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '13px', fontWeight: '700', color: '#7dd3fc' }}>₹{originalPrice.toLocaleString('en-IN')}</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  serviceForm.service_type && (() => {
                    const sObj = catalogServices.find(s => s.name === serviceForm.service_type);
                    const sPrice = sObj ? parseFloat(sObj.price || 0) : 350;
                    return (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                        <div style={{ flex: 1, paddingRight: '8px' }}>
                          <div style={{ fontSize: '12px', color: '#cbd5e1', fontWeight: '500' }}>🔧 {serviceForm.service_type}</div>
                          <div style={{ fontSize: '10px', color: waiveServiceCharge ? '#4ade80' : '#64748b', marginTop: '2px', fontWeight: waiveServiceCharge ? '600' : 'normal' }}>
                            {waiveServiceCharge ? '✨ Service charge waived off' : 'Service charge'}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {waiveServiceCharge ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '11px', color: '#94a3b8', textDecoration: 'line-through' }}>₹{sPrice.toLocaleString('en-IN')}</span>
                              <span style={{ fontSize: '13px', fontWeight: '800', color: '#4ade80' }}>₹0</span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '13px', fontWeight: '700', color: '#7dd3fc' }}>₹{sPrice.toLocaleString('en-IN')}</span>
                          )}
                        </div>
                      </div>
                    );
                  })()
                )}

                {/* Parts line items */}
                {selectedParts.length > 0 && (
                  <>
                    <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '600', letterSpacing: '0.5px', marginBottom: '6px', marginTop: '4px' }}>PARTS REPLACED</div>
                    {selectedParts.map(part => {
                      const mrp = parseFloat(part.mrp || part.price || 0);
                      return (
                        <div key={part.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, paddingRight: '8px' }}>
                            {part.image_url ? (
                              <img src={part.image_url.startsWith('http') || part.image_url.startsWith('/') ? part.image_url : `/${part.image_url}`}
                                alt={part.name} style={{ width: '18px', height: '18px', borderRadius: '3px', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.1)' }} />
                            ) : (
                              <span style={{ fontSize: '12px' }}>📦</span>
                            )}
                            <span style={{ fontSize: '11px', color: '#e2e8f0' }}>{part.name}</span>
                          </div>
                          <span style={{ fontSize: '12px', fontWeight: '700', color: '#34d399', whiteSpace: 'nowrap' }}>₹{mrp.toLocaleString('en-IN')}</span>
                        </div>
                      );
                    })}
                  </>
                )}

                {/* Empty state */}
                {!serviceForm.service_type && selectedParts.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '16px 0', fontSize: '12px', color: '#475569' }}>
                    Select a service type or parts<br/>to see pricing
                  </div>
                )}
              </div>

              {/* Totals */}
              {(serviceForm.service_type || selectedParts.length > 0) && (() => {
                const sObj = catalogServices.find(s => s.name === serviceForm.service_type);
                const originalServiceCharge = sObj ? parseFloat(sObj.price || 0) : (serviceForm.service_type ? 350 : 0);
                const effectiveServiceCharge = waiveServiceCharge ? 0 : originalServiceCharge;
                const partsTotal = selectedParts.reduce((sum, p) => sum + parseFloat(p.mrp || p.price || 0), 0);
                const grandTotal = effectiveServiceCharge + partsTotal;

                return (
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.12)', marginTop: '12px', paddingTop: '12px' }}>
                    {partsTotal > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '12px', color: '#94a3b8' }}>Parts Subtotal</span>
                        <span style={{ fontSize: '12px', color: '#e2e8f0', fontWeight: '600' }}>₹{partsTotal.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    {originalServiceCharge > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '12px', color: '#94a3b8' }}>Service Charge</span>
                        {waiveServiceCharge ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '11px', color: '#94a3b8', textDecoration: 'line-through' }}>₹{originalServiceCharge.toLocaleString('en-IN')}</span>
                            <span style={{ fontSize: '12px', color: '#4ade80', fontWeight: '700' }}>₹0 (Waived)</span>
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#e2e8f0', fontWeight: '600' }}>₹{originalServiceCharge.toLocaleString('en-IN')}</span>
                        )}
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', paddingTop: '10px', borderTop: '1px dashed rgba(255,255,255,0.15)' }}>
                      <span style={{ fontSize: '14px', fontWeight: '700', color: 'white' }}>Grand Total</span>
                      <span style={{ fontSize: '18px', fontWeight: '800', color: '#7dd3fc' }}>₹{grandTotal.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Status Badge */}
            <div style={{
              background: serviceForm.status === 'in_progress' ? '#fef3c7' : '#dcfce7',
              border: `1px solid ${serviceForm.status === 'in_progress' ? '#fde68a' : '#bbf7d0'}`,
              borderRadius: '8px',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              fontWeight: '600',
              color: serviceForm.status === 'in_progress' ? '#b45309' : '#15803d'
            }}>
              <span style={{ fontSize: '16px' }}>{serviceForm.status === 'in_progress' ? '🔧' : '✅'}</span>
              <div>
                <div>{serviceForm.status === 'in_progress' ? 'In Progress' : 'Completed'}</div>
                <div style={{ fontSize: '10px', fontWeight: '400', color: serviceForm.status === 'in_progress' ? '#92400e' : '#166534', marginTop: '2px' }}>
                  {serviceForm.status === 'in_progress' ? 'EV will be marked under maintenance' : 'EV will be marked ready'}
                </div>
              </div>
            </div>

            {/* Selected Parts Count Chip */}
            {selectedParts.length > 0 && (
              <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', width: '100%', marginBottom: '2px' }}>
                  {selectedParts.length} part{selectedParts.length > 1 ? 's' : ''} selected:
                </div>
                {selectedParts.map(p => (
                  <span key={p.id} style={{
                    fontSize: '11px', background: '#f0f9ff', color: '#0284c7',
                    border: '1px solid #bae6fd', borderRadius: '4px', padding: '2px 7px', fontWeight: '600'
                  }}>{p.name}</span>
                ))}
              </div>
            )}
          </div>

          </div>{/* end two-column grid */}

          {/* Mobile Sticky Bottom Summary & Quick Save Bar */}
          <div className="mgmt-mobile-sticky-bar">
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span>Live Estimate</span>
                {liveEstimateTotals.itemCount > 0 && (
                  <span style={{ background: 'rgba(255,255,255,0.15)', padding: '0 5px', borderRadius: '4px', fontSize: '10px' }}>
                    {liveEstimateTotals.itemCount} items
                  </span>
                )}
              </div>
              <div style={{ fontSize: '18px', fontWeight: '900', color: '#38bdf8' }}>
                ₹{liveEstimateTotals.total.toLocaleString('en-IN')}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('mgmt-price-estimate-panel');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                style={{
                  background: 'rgba(255,255,255,0.1)',
                  color: '#e2e8f0',
                  border: '1px solid rgba(255,255,255,0.2)',
                  padding: '7px 11px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                Breakdown ▾
              </button>

              <button
                type="button"
                disabled={submittingService}
                onClick={handleSubmitServiceBilling}
                style={{
                  background: '#0284c7',
                  color: '#ffffff',
                  border: 'none',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: '700',
                  cursor: submittingService ? 'not-allowed' : 'pointer',
                  boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)'
                }}
              >
                {submittingService ? 'Saving...' : 'Save Bill →'}
              </button>
            </div>
          </div>

          {/* Bottom Table & Mobile Cards: Active / Recent Service Records & Rider Issue Reports */}
          <div style={{ gridColumn: '1 / -1', background: 'white', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '800', color: '#0f172a' }}>
                  Service Records & Rider Reports
                </h3>
                <span style={{ fontSize: '12px', background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '6px', fontWeight: '700' }}>
                  Total: {maintenanceLogs.length}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                {[
                  { id: 'all', label: `All (${maintenanceLogs.length})` },
                  { id: 'reported', label: `🚨 Rider Reports (${maintenanceLogs.filter(m => m.status === 'reported').length})`, urgent: maintenanceLogs.filter(m => m.status === 'reported').length > 0 },
                  { id: 'in_progress', label: `In Progress (${maintenanceLogs.filter(m => m.status === 'in_progress').length})` },
                  { id: 'completed', label: 'Completed' }
                ].map(flt => (
                  <button
                    key={flt.id}
                    type="button"
                    onClick={() => setServiceRecordsFilter(flt.id)}
                    style={{
                      background: serviceRecordsFilter === flt.id ? (flt.urgent ? '#dc2626' : '#0284c7') : (flt.urgent ? '#fee2e2' : '#f8fafc'),
                      color: serviceRecordsFilter === flt.id ? '#ffffff' : (flt.urgent ? '#dc2626' : '#475569'),
                      border: flt.urgent && serviceRecordsFilter !== flt.id ? '1px solid #fca5a5' : '1px solid #cbd5e1',
                      padding: '5px 12px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Desktop Table View */}
            <div className="mgmt-service-records-table-wrapper mgmt-table-scroll">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px', minWidth: '620px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontSize: '12px', fontWeight: '600' }}>
                  <th style={{ padding: '12px 16px' }}>Vehicle</th>
                  <th style={{ padding: '12px 16px' }}>Service / Problem Description</th>
                  <th style={{ padding: '12px 16px' }}>Cost</th>
                  <th style={{ padding: '12px 16px' }}>Billed To</th>
                  <th style={{ padding: '12px 16px' }}>Work Status</th>
                  <th style={{ padding: '12px 16px' }}>Payment Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredMaintenanceLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px 16px', color: '#94a3b8' }}>
                      <Wrench size={32} color="#cbd5e1" style={{ marginBottom: '8px' }} />
                      <div style={{ fontWeight: '700', color: '#475569' }}>No service or maintenance records found</div>
                      <div style={{ fontSize: '12px' }}>Filter: {serviceRecordsFilter}</div>
                    </td>
                  </tr>
                ) : (
                  filteredMaintenanceLogs.slice(0, 25).map(log => {
                    const isReported = log.status === 'reported';
                    const hasPhoto = Boolean(log.image_url || (Array.isArray(log.images) && log.images.length > 0));
                    return (
                      <tr key={log.id} style={{ borderBottom: '1px solid #f1f5f9', background: isReported ? '#fffbeb' : 'transparent' }}>
                        <td style={{ padding: '12px 16px', fontWeight: '800', color: '#0369a1' }}>
                          {getVehicleCode(log.vehicle_id)}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ fontWeight: '700', color: '#0f172a' }}>{log.service_type || 'General Service'}</div>
                          {log.issue_description && (
                            <div style={{ fontSize: '12px', color: isReported ? '#b45309' : '#64748b', marginTop: '2px' }}>
                              {log.issue_description}
                            </div>
                          )}
                          {log.user_name && (
                            <div style={{ fontSize: '11px', color: '#0284c7', fontWeight: '600', marginTop: '3px' }}>
                              👤 Rider: {log.user_name} ({log.user_phone})
                            </div>
                          )}
                          {hasPhoto && (
                            <a 
                              href={log.image_url || log.images[0]} 
                              target="_blank" 
                              rel="noreferrer"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#d97706', fontWeight: '700', marginTop: '4px', textDecoration: 'none' }}
                            >
                              📷 View Issue Photo
                            </a>
                          )}
                        </td>
                        <td style={{ padding: '12px 16px', fontWeight: '600' }}>
                          ₹{parseFloat(log.cost || 0).toLocaleString('en-IN')}
                        </td>
                        <td style={{ padding: '12px 16px', textTransform: 'capitalize' }}>
                          {log.billed_to}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          {isReported ? (
                            <span style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '800' }}>
                              🚨 REPORTED
                            </span>
                          ) : log.status === 'in_progress' ? (
                            <span style={{ background: '#fef3c7', color: '#b45309', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>
                              In Progress
                            </span>
                          ) : (
                            <span style={{ background: '#dcfce7', color: '#16a34a', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '600' }}>
                              Completed
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          {(() => {
                            const isPaid = (log.payment_status === 'paid' || log.payment_status === 'deducted_from_deposit') && log.status !== 'in_progress';
                            if (isPaid) {
                              const modeLabel = log.payment_status === 'deducted_from_deposit' ? 'Deposit' : (log.payment_mode || 'Cash');
                              return (
                                <span style={{ background: '#dcfce7', color: '#16a34a', border: '1px solid #bbf7d0', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700' }}>
                                  ✓ Paid ({modeLabel})
                                </span>
                              );
                            }
                            return (
                              <span style={{ background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700' }}>
                                ⚠️ Due (₹{parseFloat(log.cost || 0).toLocaleString('en-IN')})
                              </span>
                            );
                          })()}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenServiceInvoice(log)}
                              style={{
                                background: '#f0f9ff',
                                color: '#0284c7',
                                border: '1px solid #bae6fd',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                              title="Download / Print Service Invoice"
                            >
                              <FileText size={12} />
                              <span>Invoice</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendServiceWhatsApp(log)}
                              style={{
                                background: '#ecfdf5',
                                color: '#059669',
                                border: '1px solid #a7f3d0',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '600',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                              title="Send Bill & Payment Link on WhatsApp"
                            >
                              <Send size={12} />
                              <span>Send</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenUpdatePaymentModal(log)}
                              style={{
                                background: '#f8fafc',
                                color: '#0f172a',
                                border: '1px solid #cbd5e1',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                              title="Update Payment Method / Record Payment"
                            >
                              <CreditCard size={12} />
                              <span>Payment</span>
                            </button>
                            {isReported && (
                              <button
                                onClick={() => navigate('/services')}
                                style={{ background: '#dc2626', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                              >
                                Resolve Issue
                              </button>
                            )}
                            {log.status === 'in_progress' && (
                              <button
                                onClick={() => handleMarkServiceCompleted(log.id, log.vehicle_id)}
                                style={{ background: '#0f172a', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '600', cursor: 'pointer' }}
                                title="Mark repair completed and set EV Available"
                              >
                                Mark Ready
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              </table>
            </div>

            {/* Mobile Touch Cards View */}
            <div className="mgmt-service-records-mobile-cards">
              {filteredMaintenanceLogs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: '#94a3b8', background: '#f8fafc', borderRadius: '10px' }}>
                  <Wrench size={30} color="#cbd5e1" style={{ marginBottom: '6px' }} />
                  <div style={{ fontWeight: '700', color: '#475569', fontSize: '13px' }}>No service records found</div>
                  <div style={{ fontSize: '11px', marginTop: '2px' }}>Filter: {serviceRecordsFilter}</div>
                </div>
              ) : (
                filteredMaintenanceLogs.slice(0, 30).map(log => {
                  const isReported = log.status === 'reported';
                  const isPaid = (log.payment_status === 'paid' || log.payment_status === 'deducted_from_deposit') && log.status !== 'in_progress';
                  const modeLabel = log.payment_status === 'deducted_from_deposit' ? 'Deposit' : (log.payment_mode || 'Cash');
                  const hasPhoto = Boolean(log.image_url || (Array.isArray(log.images) && log.images.length > 0));

                  return (
                    <div
                      key={log.id}
                      className="mgmt-mobile-service-card"
                      style={{
                        borderLeft: isReported ? '4px solid #dc2626' : (log.status === 'in_progress' ? '4px solid #f59e0b' : '4px solid #10b981')
                      }}
                    >
                      {/* Top: EV Number, Job #, Status, Payment */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '15px', fontWeight: '900', color: '#0369a1' }}>
                              {getVehicleCode(log.vehicle_id)}
                            </span>
                            <span style={{ fontSize: '10px', background: '#e0f2fe', color: '#0284c7', padding: '1px 6px', borderRadius: '4px', fontWeight: '700' }}>
                              #{log.id}
                            </span>
                          </div>
                          <div style={{ fontSize: '13px', fontWeight: '800', color: '#0f172a', marginTop: '3px' }}>
                            {log.service_type || 'General Service'}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                          {isReported ? (
                            <span style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca', padding: '2px 7px', borderRadius: '4px', fontSize: '10.5px', fontWeight: '800' }}>
                              🚨 REPORTED
                            </span>
                          ) : log.status === 'in_progress' ? (
                            <span style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', padding: '2px 7px', borderRadius: '4px', fontSize: '10.5px', fontWeight: '700' }}>
                              🔧 In Progress
                            </span>
                          ) : (
                            <span style={{ background: '#dcfce7', color: '#16a34a', border: '1px solid #bbf7d0', padding: '2px 7px', borderRadius: '4px', fontSize: '10.5px', fontWeight: '700' }}>
                              ✓ Ready
                            </span>
                          )}

                          {isPaid ? (
                            <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 7px', borderRadius: '4px', fontSize: '10.5px', fontWeight: '700' }}>
                              Paid ({modeLabel})
                            </span>
                          ) : (
                            <span style={{ background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa', padding: '2px 7px', borderRadius: '4px', fontSize: '10.5px', fontWeight: '800' }}>
                              Due: ₹{parseFloat(log.cost || 0).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Rider Info if available */}
                      {log.user_name && (
                        <div style={{ fontSize: '12px', color: '#334155', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: '700', color: '#0f172a' }}>👤 {log.user_name}</span>
                          {log.user_phone && (
                            <a
                              href={`tel:${log.user_phone}`}
                              style={{ color: '#0284c7', textDecoration: 'none', fontSize: '11px', fontWeight: '700', background: '#f0f9ff', padding: '2px 7px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              📞 {log.user_phone}
                            </a>
                          )}
                        </div>
                      )}

                      {/* Description & Photo */}
                      {log.issue_description && (
                        <div style={{ fontSize: '12px', color: isReported ? '#b45309' : '#64748b', background: '#f8fafc', padding: '6px 8px', borderRadius: '6px', marginBottom: '6px' }}>
                          {log.issue_description}
                        </div>
                      )}

                      {hasPhoto && (
                        <div style={{ marginBottom: '6px' }}>
                          <a
                            href={log.image_url || log.images[0]}
                            target="_blank"
                            rel="noreferrer"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#d97706', fontWeight: '700', textDecoration: 'none', background: '#fffbeb', border: '1px solid #fde68a', padding: '2px 8px', borderRadius: '4px' }}
                          >
                            📷 View Issue Photo
                          </a>
                        </div>
                      )}

                      {/* Price & Billed To Row */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderTop: '1px dashed #e2e8f0', marginTop: '6px' }}>
                        <span style={{ fontSize: '11.5px', color: '#64748b' }}>
                          Billed To: <strong style={{ textTransform: 'capitalize', color: '#0f172a' }}>{log.billed_to}</strong>
                        </span>
                        <span style={{ fontSize: '16px', fontWeight: '900', color: '#0f172a' }}>
                          ₹{parseFloat(log.cost || 0).toLocaleString('en-IN')}
                        </span>
                      </div>

                      {/* Touch Action Buttons Grid */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(78px, 1fr))', gap: '6px', marginTop: '8px' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenServiceInvoice(log)}
                          style={{
                            background: '#f0f9ff',
                            color: '#0284c7',
                            border: '1px solid #bae6fd',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            fontSize: '11.5px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            minHeight: '34px'
                          }}
                        >
                          <FileText size={12} />
                          <span>Invoice</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSendServiceWhatsApp(log)}
                          style={{
                            background: '#ecfdf5',
                            color: '#059669',
                            border: '1px solid #a7f3d0',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            fontSize: '11.5px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            minHeight: '34px'
                          }}
                        >
                          <Send size={12} />
                          <span>WhatsApp</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenUpdatePaymentModal(log)}
                          style={{
                            background: '#f8fafc',
                            color: '#0f172a',
                            border: '1px solid #cbd5e1',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            fontSize: '11.5px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            minHeight: '34px'
                          }}
                        >
                          <CreditCard size={12} />
                          <span>Payment</span>
                        </button>

                        {isReported && (
                          <button
                            type="button"
                            onClick={() => navigate('/services')}
                            style={{
                              background: '#dc2626',
                              color: 'white',
                              border: 'none',
                              padding: '6px 8px',
                              borderRadius: '6px',
                              fontSize: '11.5px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '34px'
                            }}
                          >
                            Resolve
                          </button>
                        )}

                        {log.status === 'in_progress' && (
                          <button
                            type="button"
                            onClick={() => handleMarkServiceCompleted(log.id, log.vehicle_id)}
                            style={{
                              background: '#0f172a',
                              color: 'white',
                              border: 'none',
                              padding: '6px 8px',
                              borderRadius: '6px',
                              fontSize: '11.5px',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minHeight: '34px'
                            }}
                          >
                            Mark Ready
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2 CONTENT: RENT & PAYMENTS (WEEKLY & MONTHLY) */}
      {/* ============================================================ */}
      {activeTab === 'rent' && (
        <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>

          {/* Top Sub-Tab Switcher: Active Rentals vs Weekly Payment Sheet */}
          <div style={{ padding: '10px 18px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setRentViewMode('list')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '6px',
                  border: '1px solid',
                  borderColor: rentViewMode === 'list' ? '#0284c7' : '#cbd5e1',
                  background: rentViewMode === 'list' ? '#0284c7' : 'white',
                  color: rentViewMode === 'list' ? 'white' : '#475569',
                  fontSize: '12.5px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                Active Rentals
              </button>
              <button
                type="button"
                onClick={() => setRentViewMode('weekly_sheet')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '6px',
                  border: '1px solid',
                  borderColor: rentViewMode === 'weekly_sheet' ? '#16a34a' : '#cbd5e1',
                  background: rentViewMode === 'weekly_sheet' ? '#16a34a' : 'white',
                  color: rentViewMode === 'weekly_sheet' ? 'white' : '#475569',
                  fontSize: '12.5px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                Weekly Payment Sheet
              </button>
            </div>

            {rentViewMode === 'weekly_sheet' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    const [y, m] = weeklySheetMonth.split('-').map(Number);
                    const prev = new Date(y, m - 2, 1);
                    setWeeklySheetMonth(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
                  }}
                  style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', background: 'white', cursor: 'pointer', fontSize: '12px', fontWeight: '600' }}
                >
                  ◀ Prev
                </button>
                <input
                  type="month"
                  value={weeklySheetMonth}
                  onChange={(e) => e.target.value && setWeeklySheetMonth(e.target.value)}
                  style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12.5px', fontWeight: '600', color: '#0f172a' }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const [y, m] = weeklySheetMonth.split('-').map(Number);
                    const next = new Date(y, m, 1);
                    setWeeklySheetMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
                  }}
                  style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', background: 'white', cursor: 'pointer', fontSize: '12px', fontWeight: '600' }}
                >
                  Next ▶
                </button>
                <div style={{ position: 'relative', width: '180px' }}>
                  <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    placeholder="Search EV..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{ padding: '5px 10px 5px 30px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', width: '100%', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            )}
          </div>

          {rentViewMode === 'weekly_sheet' ? (
            <div style={{ overflowX: 'auto' }}>
              {loadingWeeklySheet ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                  Loading weekly payment sheet...
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px', minWidth: '820px' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #cbd5e1', background: '#f8fafc', color: '#64748b', fontSize: '12px', fontWeight: '700' }}>
                      <th style={{ padding: '10px 14px', position: 'sticky', left: 0, background: '#f8fafc', zIndex: 2, borderRight: '2px solid #cbd5e1' }}>Vehicle</th>
                      {(weeklySheetData.weeks || []).map(w => {
                        const nowMs = Date.now();
                        const isCurrentWeek = w.startMs && w.endMs && nowMs >= w.startMs && nowMs <= w.endMs;
                        return (
                          <th
                            key={w.index}
                            style={{
                              padding: '10px 12px',
                              textAlign: 'center',
                              borderRight: '1px solid #cbd5e1',
                              background: isCurrentWeek ? '#e0f2fe' : (w.index % 2 === 0 ? '#f8fafc' : '#f1f5f9'),
                              color: isCurrentWeek ? '#0369a1' : '#475569',
                              minWidth: '105px'
                            }}
                          >
                            <div>{w.label}</div>
                            <div style={{ fontSize: '10.5px', fontWeight: '600', color: isCurrentWeek ? '#0284c7' : '#64748b', marginTop: '2px' }}>{w.range}</div>
                          </th>
                        );
                      })}
                      <th style={{ padding: '10px 14px', textAlign: 'right', background: '#f8fafc', borderLeft: '1px solid #cbd5e1' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(weeklySheetData.vehicles || [])
                      .filter(v => {
                        if (!searchQuery) return true;
                        const q = searchQuery.toLowerCase().trim();
                        return getVehicleCode(v).toLowerCase().includes(q) || String(v.id || '').toLowerCase().includes(q) || String(v.model || '').toLowerCase().includes(q);
                      })
                      .map(v => {
                        return (
                          <tr key={v.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                            <td style={{ padding: '10px 14px', fontWeight: '700', color: '#0f172a', position: 'sticky', left: 0, background: 'white', zIndex: 1, borderRight: '2px solid #cbd5e1' }}>
                              🛵 {getVehicleCode(v)}
                            </td>
                            {(v.weeks || []).map(cell => {
                              const wMeta = (weeklySheetData.weeks || [])[cell.index];
                              const nowMs = Date.now();
                              const isCurrentWeek = wMeta && wMeta.startMs && wMeta.endMs && nowMs >= wMeta.startMs && nowMs <= wMeta.endMs;
                              return (
                                <td
                                  key={cell.index}
                                  style={{
                                    padding: '8px 12px',
                                    textAlign: 'center',
                                    verticalAlign: 'middle',
                                    borderRight: '1px solid #e2e8f0',
                                    background: isCurrentWeek ? '#f0f9ff' : (cell.index % 2 === 0 ? '#ffffff' : '#f8fafc')
                                  }}
                                >
                                  {cell.paid ? (
                                    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                                      <span style={{ color: '#16a34a', fontWeight: '800', fontSize: '15px', lineHeight: 1 }}>✓</span>
                                      <span style={{ fontSize: '11px', fontWeight: '700', color: '#0f172a' }}>₹{cell.amount.toLocaleString('en-IN')}</span>
                                    </div>
                                  ) : (
                                    <span style={{ color: '#cbd5e1', fontSize: '13px' }}>—</span>
                                  )}
                                </td>
                              );
                            })}
                            <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: '700', color: v.totalPaid > 0 ? '#16a34a' : '#94a3b8', borderLeft: '1px solid #cbd5e1' }}>
                              ₹{(v.totalPaid || 0).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <>
          {/* Header & Sub-filters */}
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: `All Rentals (${activeRentalsList.length})` },
                { id: 'proof_pending', label: `Proof Uploaded (${rentalsWithProof.length})`, hasDot: rentalsWithProof.length > 0 },
                { id: 'weekly', label: 'Weekly Plans' },
                { id: 'monthly', label: 'Monthly Plans' },
                { id: 'off_cycle', label: `Off-Cycle (${offCycleRentals.length})` },
                { id: 'overdue', label: `Overdue Dues (${overdueRentals.length})` },
                { id: 'due_soon', label: 'Due Within 48h' },
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setRentFilter(f.id)}
                  style={{
                    background: rentFilter === f.id ? (f.id === 'off_cycle' || f.id === 'proof_pending' ? '#b45309' : '#0f172a') : (f.id === 'proof_pending' && f.hasDot ? '#fffbeb' : '#f8fafc'),
                    color: rentFilter === f.id ? 'white' : ((f.id === 'off_cycle' && offCycleRentals.length > 0) || f.hasDot ? '#b45309' : '#475569'),
                    border: (f.id === 'off_cycle' && offCycleRentals.length > 0) || f.hasDot ? '1px solid #fde68a' : '1px solid #e2e8f0',
                    padding: '5px 12px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  {f.hasDot && (
                    <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: rentFilter === f.id ? '#fef08a' : '#d97706', display: 'inline-block' }} />
                  )}
                  {f.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', width: '220px' }}>
                <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Search rider, phone, EV..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    padding: '6px 10px 6px 30px',
                    fontSize: '12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    width: '100%',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ fontSize: '12px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ background: '#fef3c7', color: '#b45309', padding: '4px 10px', borderRadius: '6px', fontWeight: '700', border: '1px solid #fde68a' }}>
                  📅 Weekly Day: {getWeeklyPaymentDayName(weeklyPaymentDay)}
                </span>
                <span>Total Overdue: <strong style={{ color: '#dc2626' }}>₹{totalRentDues.toLocaleString('en-IN')}</strong></span>
              </div>
            </div>
          </div>

          <div className="mgmt-rent-table-wrapper">
          <div className="mgmt-table-scroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px', minWidth: '820px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontSize: '12px', fontWeight: '600' }}>
                <th style={{ padding: '12px 16px' }}>Rider / Phone</th>
                <th style={{ padding: '12px 16px' }}>Assigned EV</th>
                <th style={{ padding: '12px 16px' }}>Plan & Payment Value</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px' }}>Deposit Bal</th>
                <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRentals.map(rental => {
                const depositBal = parseFloat(rental.security_deposit_balance || 0);
                const targetDayName = getWeeklyPaymentDayName(weeklyPaymentDay);
                const shortTargetDay = targetDayName.slice(0, 3);
                const formattedDueDate = rental.next_payment_date
                  ? new Date(rental.next_payment_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
                  : 'Not Set';

                return (
                  <tr key={rental.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {rental.hasPendingProof && (
                          <span
                            title="Rider uploaded payment proof awaiting approval"
                            style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#d97706', boxShadow: '0 0 0 3px #fef3c7', flexShrink: 0, display: 'inline-block' }}
                          />
                        )}
                        <div style={{ fontWeight: '700', color: '#0f172a' }}>{rental.user_name || 'Rider'}</div>
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>{rental.user_phone || 'No phone'}</div>
                      {rental.hasPendingProof && (() => {
                        const latestP = rental.pendingProofs[0];
                        return (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '4px', background: '#fffbeb', border: '1px solid #fde68a', color: '#b45309', padding: '2px 7px', borderRadius: '5px', fontSize: '10.5px', fontWeight: '700' }}>
                            <span>Proof ₹{parseFloat(latestP.amount || 0).toLocaleString('en-IN')}</span>
                            <button
                              type="button"
                              onClick={() => setRentProofLightbox({ open: true, proof: latestP, rental })}
                              style={{ background: '#fef3c7', border: '1px solid #f59e0b', color: '#92400e', borderRadius: '4px', padding: '1px 5px', fontSize: '10px', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <Eye size={10} /> View Proof
                            </button>
                          </div>
                        );
                      })()}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontWeight: '700', color: '#0284c7', fontSize: '13px', background: '#f0f9ff', padding: '3px 8px', borderRadius: '5px', border: '1px solid #bae6fd' }}>
                        {rental.vehicle_code || getVehicleCode(rental.vehicle_id) || 'Unassigned'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: '700', color: '#0f172a' }}>
                        ₹{rental.planRate.toLocaleString('en-IN')}{' '}
                        <span style={{ fontSize: '11px', fontWeight: '500', color: '#64748b' }}>
                          / {rental.isMonthlyPlan ? 'Mo' : 'Wk'}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: '#0369a1', fontWeight: '600', marginTop: '2px' }}>
                        Payment Day: {rental.dueDayShort || 'Not Set'}
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {rental.isRentOverdue ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'flex-start' }}>
                          <span style={{ background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                            Due: ₹{rental.currentRentDue.toLocaleString('en-IN')}
                          </span>
                          {rental.explicitDue > 0 && (
                            <span style={{ fontSize: '10px', color: '#b45309', fontWeight: '600' }}>
                              Includes ₹{rental.explicitDue.toLocaleString('en-IN')} partial bal
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ background: '#dcfce7', color: '#16a34a', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700' }}>
                          Current
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: '600', color: '#334155' }}>
                      ₹{depositBal.toLocaleString('en-IN')}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenRentPaymentModal(rental, 'align')}
                          title="Align to Weekly Payment Day & Round-off"
                          style={{
                            background: !rental.isMonthlyPlan && !rental.isCycleAligned ? '#fef3c7' : '#f8fafc',
                            color: !rental.isMonthlyPlan && !rental.isCycleAligned ? '#b45309' : '#475569',
                            border: !rental.isMonthlyPlan && !rental.isCycleAligned ? '1px solid #f59e0b' : '1px solid #cbd5e1',
                            padding: '6px 10px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          Adjust Cycle
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenRentPaymentModal(rental, 'collect')}
                          style={{
                            background: rental.isRentOverdue ? '#dc2626' : '#0284c7',
                            color: 'white',
                            border: 'none',
                            padding: '6px 14px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: '600',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          Collect Rent
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredRentals.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: '#94a3b8' }}>
                    No rentals match the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          </div>

          {/* Mobile Touch Cards for Rent Management */}
          <div className="mgmt-rent-mobile-cards">
            {filteredRentals.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                No rentals match the selected filter.
              </div>
            ) : (
              filteredRentals.map(rental => {
                const depositBal = parseFloat(rental.security_deposit_balance || 0);
                const targetDayName = getWeeklyPaymentDayName(weeklyPaymentDay);
                const shortTargetDay = targetDayName.slice(0, 3);
                const formattedDueDate = rental.next_payment_date
                  ? new Date(rental.next_payment_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
                  : 'Not Set';

                return (
                  <div key={rental.id} className="mgmt-mobile-service-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '8px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {rental.hasPendingProof && (
                            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: '#d97706', boxShadow: '0 0 0 3px #fef3c7', display: 'inline-block', flexShrink: 0 }} />
                          )}
                          <div style={{ fontWeight: '800', fontSize: '14px', color: '#0f172a' }}>{rental.user_name || 'Rider'}</div>
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>
                          {rental.user_phone || 'No phone'} • <strong style={{ color: '#0284c7' }}>{rental.vehicle_code || getVehicleCode(rental.vehicle_id) || 'EV'}</strong>
                        </div>
                      </div>
                      {rental.isRentOverdue ? (
                        <span style={{ background: '#fee2e2', color: '#dc2626', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700' }}>
                          Due ₹{rental.currentRentDue.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span style={{ background: '#dcfce7', color: '#16a34a', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700' }}>
                          Current
                        </span>
                      )}
                    </div>

                    {rental.hasPendingProof && (() => {
                      const latestP = rental.pendingProofs[0];
                      return (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', background: '#fffbeb', border: '1px solid #fde68a', padding: '7px 10px', borderRadius: '7px', marginBottom: '8px', fontSize: '11.5px' }}>
                          <div style={{ color: '#92400e', fontWeight: '700' }}>
                            🟡 Proof Uploaded: ₹{parseFloat(latestP.amount || 0).toLocaleString('en-IN')}
                            {rental.pendingProofs.length > 1 ? ` (+${rental.pendingProofs.length - 1} more)` : ''}
                          </div>
                          <button
                            type="button"
                            onClick={() => setRentProofLightbox({ open: true, proof: latestP, rental })}
                            style={{ background: 'white', border: '1px solid #f59e0b', color: '#b45309', borderRadius: '5px', padding: '4px 8px', fontSize: '11px', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Eye size={12} /> View Proof
                          </button>
                        </div>
                      );
                    })()}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', background: '#f8fafc', padding: '8px 10px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '11.5px', marginBottom: '10px' }}>
                      <div>
                        <div style={{ color: '#64748b', fontSize: '10.5px' }}>Payment Day</div>
                        <div style={{ fontWeight: '700', color: '#0f172a' }}>
                          {rental.dueDayShort ? `${rental.dueDayShort}, ` : ''}{formattedDueDate}
                        </div>
                        <div style={{ fontSize: '10px', fontWeight: '700', color: rental.isCycleAligned ? '#15803d' : '#b45309' }}>
                          {!rental.isMonthlyPlan && weeklyPaymentDay !== 'rolling'
                            ? (rental.isCycleAligned ? `✓ Every ${shortTargetDay}` : `⚠️ Shift → ${shortTargetDay}`)
                            : targetDayName}
                        </div>
                      </div>
                      <div>
                        <div style={{ color: '#64748b', fontSize: '10.5px' }}>Plan & Payment Day</div>
                        <div style={{ fontWeight: '700', color: '#0f172a' }}>
                          ₹{rental.planRate.toLocaleString('en-IN')}/{rental.isMonthlyPlan ? 'mo' : 'wk'}
                        </div>
                        <div style={{ fontSize: '10.5px', color: '#0369a1', fontWeight: '600' }}>
                          Payment Day: {rental.dueDayShort || 'Not Set'} • Dep: ₹{depositBal.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenRentPaymentModal(rental, 'align')}
                        style={{
                          flex: 1,
                          background: !rental.isMonthlyPlan && !rental.isCycleAligned ? '#fef3c7' : '#f1f5f9',
                          color: !rental.isMonthlyPlan && !rental.isCycleAligned ? '#b45309' : '#334155',
                          border: !rental.isMonthlyPlan && !rental.isCycleAligned ? '1px solid #f59e0b' : '1px solid #cbd5e1',
                          padding: '8px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        Adjust Cycle
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenRentPaymentModal(rental, 'collect')}
                        style={{
                          flex: 1.3,
                          background: rental.isRentOverdue ? '#dc2626' : '#0284c7',
                          color: 'white',
                          border: 'none',
                          padding: '8px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        Collect Rent
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 3 CONTENT: ADVANCE BOOKINGS & SLOT ALLOCATION */}
      {/* ============================================================ */}
      {activeTab === 'advance-bookings' && (
        <div className="mgmt-bookings-grid">
          
          {/* Column 1: Waiting Pre-Bookings Queue */}
          <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
            
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: '#0f172a' }}>
                  Advance Bookings & Handover Queue
                </h3>
                <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                  {[
                    { id: 'waiting', label: `Waiting Queue (${waitingBookingsCount})` },
                    { id: 'assigned', label: `Handover Complete (${assignedBookingsCount})` },
                    { id: 'all', label: `All (${bookings.length})` }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setBookingFilter(tab.id)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '4px',
                        border: '1px solid #cbd5e1',
                        fontSize: '11px',
                        fontWeight: '600',
                        cursor: 'pointer',
                        background: bookingFilter === tab.id ? '#0f172a' : '#f8fafc',
                        color: bookingFilter === tab.id ? 'white' : '#475569'
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              
              <div className="mgmt-tabs-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ position: 'relative', width: '180px' }}>
                  <Search size={13} color="#94a3b8" style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    placeholder="Search queue, phone, EV..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      padding: '5px 8px 5px 26px',
                      fontSize: '12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      width: '100%',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    onClick={() => handleOpenCreateBookingModal('direct')}
                    style={{ background: '#059669', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Zap size={13} /> Direct Assign EV
                  </button>
                  <button
                    onClick={() => handleOpenCreateBookingModal('pre_booking')}
                    style={{ background: '#0284c7', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    + Pre-Booking
                  </button>
                </div>
              </div>
            </div>

            <div className="mgmt-table-scroll">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px', minWidth: '650px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontSize: '12px', fontWeight: '600' }}>
                  <th style={{ padding: '10px 14px' }}>Rider</th>
                  <th style={{ padding: '10px 14px' }}>Status</th>
                  <th style={{ padding: '10px 14px' }}>Plan / EV</th>
                  <th style={{ padding: '10px 14px' }}>Advance Paid</th>
                  <th style={{ padding: '10px 14px' }}>Balance Due</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAdvanceBookings.map(bkg => {
                  const paid = parseFloat(bkg.total_cost || bkg.collected_amount || 0);
                  const pkg = (parseFloat(bkg.plan_price || 0) + parseFloat(bkg.plan_deposit || 3500)) || (bkg.base_package ? parseFloat(bkg.base_package) : 5100);
                  let due = (bkg.status === 'active' || bkg.vehicle_id)
                    ? parseFloat(bkg.due_amount || 0)
                    : Math.max(0, pkg - paid);
                  if (due <= 10) due = 0;
                  const isAssigned = Boolean(bkg.vehicle_id && bkg.status !== 'pre_booking');

                  return (
                    <tr key={bkg.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '10px 14px' }}>
                        <div style={{ fontWeight: '600', color: '#0f172a' }}>{bkg.user_name || 'Rider'}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>📞 {bkg.user_phone}</div>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        {isAssigned ? (
                          <span style={{ background: '#dcfce7', color: '#15803d', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            ✓ Active Rental
                          </span>
                        ) : (
                          <span style={{ background: '#fef3c7', color: '#b45309', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            ⏳ Waiting Queue
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px', color: '#475569' }}>
                        <div>{bkg.plan_name || 'Weekly'}</div>
                        {bkg.vehicle_id && (
                          <span style={{ fontSize: '11px', fontWeight: '700', color: '#0284c7', background: '#e0f2fe', padding: '1px 5px', borderRadius: '4px', display: 'inline-block', marginTop: '2px' }}>
                            🛵 {getVehicleCode(bkg.vehicle_id)}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px', color: '#16a34a', fontWeight: '600' }}>
                        ₹{paid.toLocaleString('en-IN')}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <span style={{ color: due > 0 ? '#dc2626' : '#16a34a', fontWeight: '600' }}>
                          ₹{due.toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {bkg.vehicle_id ? (
                            <>
                              <button
                                onClick={() => handleOpenHandoverReceipt(bkg)}
                                title="Download Vehicle Handover Receipt (RNT)"
                                style={{
                                  background: '#ecfdf5',
                                  color: '#059669',
                                  border: '1px solid #a7f3d0',
                                  padding: '5px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <FileText size={12} /> Handover
                              </button>
                              <button
                                onClick={() => handleOpenAdvanceReceipt(bkg)}
                                title="Download Advance Booking Receipt (RNT)"
                                style={{
                                  background: '#f0f9ff',
                                  color: '#0284c7',
                                  border: '1px solid #bae6fd',
                                  padding: '5px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                Advance
                              </button>
                              <button
                                onClick={async () => {
                                  if (!window.confirm(`Cancel handover/rental for ${bkg.user_name || 'Rider'} (${getVehicleCode(bkg.vehicle_id)})? The EV will be marked available.`)) return;
                                  try {
                                    await axios.post(`${API_BASE}/api/rentals/${bkg.id}/cancel`, {}, authHeaders);
                                    alert('Handover / Rental cancelled successfully.');
                                    fetchOperationsData();
                                  } catch (err) {
                                    alert('Failed to cancel: ' + (err.response?.data?.error || err.message));
                                  }
                                }}
                                title="Cancel Handover / Rental"
                                style={{
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  border: '1px solid #fecaca',
                                  padding: '5px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => handleOpenAdvanceReceipt(bkg)}
                                title="Download Advance Booking Receipt (RNT)"
                                style={{
                                  background: '#f0f9ff',
                                  color: '#0284c7',
                                  border: '1px solid #bae6fd',
                                  padding: '5px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                Receipt
                              </button>
                              <button
                                onClick={() => handleOpenAssignSlotModal(bkg)}
                                style={{
                                  background: '#0284c7',
                                  color: 'white',
                                  border: 'none',
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  fontSize: '12px',
                                  fontWeight: '600',
                                  cursor: 'pointer'
                                }}
                              >
                                Assign Slot
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredAdvanceBookings.length === 0 && (
                  <tr>
                    <td colSpan="6" style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>
                      {bookingFilter === 'assigned' ? 'No handed over bookings found.' : 'No waiting pre-bookings in the queue.'}
                    </td>
                  </tr>
                )}
              </tbody>
              </table>
            </div>
          </div>

          {/* Column 2: Free EV Slots & Returns Dock */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            
            {/* Free Slots Box */}
            <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: '700', color: '#0f172a' }}>
                  Available Free Slots ({availableVehicles.length})
                </h4>
                <span style={{ fontSize: '11px', background: '#e0f2fe', color: '#0369a1', padding: '2px 6px', borderRadius: '4px', fontWeight: '600' }}>
                  Ready to Deploy
                </span>
              </div>

              {availableVehicles.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {availableVehicles.map(veh => (
                    <div key={veh.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div>
                        <div style={{ fontWeight: '600', color: '#0f172a', fontSize: '13px' }}>{veh.id}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {veh.location || 'Stand'}</div>
                      </div>
                      <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: '600' }}>Available</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '12px', background: '#f8fafc', borderRadius: '6px' }}>
                  No free vehicles at the stand currently. Check in a returned vehicle below to free up a slot.
                </div>
              )}
            </div>

            {/* Old Rider Returns Dock (Free up slot) */}
            <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '14px', fontWeight: '700', color: '#0f172a' }}>
                    Old Rider Vehicle Returns
                  </h4>
                  <p style={{ margin: '2px 0 0 0', fontSize: '11px', color: '#64748b' }}>
                    When an old rider returns their EV, check it in to free up a slot for the queue.
                  </p>
                </div>
              </div>

              <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {rentedVehicles.map(veh => (
                  <div key={veh.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                    <div>
                      <div style={{ fontWeight: '600', color: '#0f172a', fontSize: '13px' }}>{veh.id}</div>
                      <div style={{ fontSize: '11px', color: '#475569' }}>Rider: {veh.renter || 'Renter'}</div>
                    </div>
                    <button
                      onClick={() => handleOpenReturnVehicleModal(veh)}
                      style={{ background: '#0f172a', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', fontSize: '11px', fontWeight: '600', cursor: 'pointer' }}
                    >
                      Return EV
                    </button>
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: COLLECT RENT PAYMENT & WEEKLY CYCLE ADJUSTMENT */}
      {/* ============================================================ */}
      {rentPaymentModalOpen && selectedRentalForPayment && (() => {
        const rental = selectedRentalForPayment;
        const planRate = parseFloat(rental.planRate || 1600);
        const cycleDays = rental.isMonthlyPlan ? 30 : 7;
        const dailyRate = Math.round(planRate / cycleDays);
        const anchorDate = rental.next_payment_date || rental.start_time || new Date();
        const targetDayName = getWeeklyPaymentDayName(weeklyPaymentDay);
        const shortTargetDay = targetDayName.slice(0, 3);
        const weeklyTargets = !rental.isMonthlyPlan
          ? getUpcomingWeeklyCycleTargets({
              weeklyPaymentDay,
              anchorDateInput: anchorDate,
              minDateInput: new Date(),
              count: 2
            })
          : [];

        const selectedTargetDateStr = rentPaymentForm.target_due_date;
        const selectedTargetWeekday = selectedTargetDateStr ? getIstWeekdayName(`${selectedTargetDateStr}T12:00:00+05:30`, false) : '';
        const selectedTargetShort = selectedTargetDateStr ? getIstWeekdayName(`${selectedTargetDateStr}T12:00:00+05:30`, true) : '';
        const selectedTargetAligned = selectedTargetDateStr
          ? isAlignedToWeeklyDay(`${selectedTargetDateStr}T12:00:00+05:30`, weeklyPaymentDay)
          : false;
        const daysCovered = selectedTargetDateStr
          ? Math.max(0, istCalendarDaysDiff(anchorDate, `${selectedTargetDateStr}T12:00:00+05:30`))
          : 0;

        const refAmount = Math.max(0, parseFloat(rentPaymentForm.reference_amount) || 0);
        const totalEntered = rentPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
        const roundDiff = Math.round(totalEntered - refAmount);
        const shortfall = Math.max(0, refAmount - totalEntered);

        const applyPaymentAmount = (newFinalAmount, newRefAmount = refAmount) => {
          const safeFinal = Math.max(0, Math.round(newFinalAmount));
          setRentPaymentForm(prev => ({
            ...prev,
            reference_amount: String(Math.max(0, Math.round(newRefAmount))),
            round_off_amount: String(Math.round(safeFinal - newRefAmount))
          }));
          setRentPaymentRows(prev => {
            const firstMode = prev[0]?.mode || 'cash';
            const firstRem = prev[0]?.remarks || '';
            return [{ mode: firstMode, amount: String(safeFinal), remarks: firstRem }];
          });
        };

        const handleSelectDateChange = (dateStr) => {
          if (!dateStr) {
            setRentPaymentForm(prev => ({ ...prev, target_due_date: '' }));
            return;
          }
          const dDiff = Math.max(0, istCalendarDaysDiff(anchorDate, `${dateStr}T12:00:00+05:30`));
          const suggestedAmt = dDiff > 0 ? Math.round((planRate / cycleDays) * dDiff) : 0;
          setRentPaymentForm(prev => ({
            ...prev,
            target_due_date: dateStr,
            cycle_count: String(Math.max(1, Math.round(dDiff / cycleDays))),
            reference_amount: String(suggestedAmt),
            round_off_amount: '0'
          }));
          setRentPaymentRows(prev => [{ mode: prev[0]?.mode || 'cash', amount: String(suggestedAmt), remarks: prev[0]?.remarks || '' }]);
        };

        const currentDueLabel = rental.next_payment_date
          ? `${rental.dueDayShort || getIstWeekdayName(rental.next_payment_date, true)}, ${new Date(rental.next_payment_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}`
          : 'Not Set';

        return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '12px' }}>
          <div style={{ background: 'white', width: '100%', maxWidth: '520px', maxHeight: '92vh', overflowY: 'auto', borderRadius: '12px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: 'white', zIndex: 2 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
                  Collect Rent & Adjust Weekly Cycle
                </h3>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                  {rental.user_name} • <strong style={{ color: '#0369a1' }}>{rental.vehicle_code || getVehicleCode(rental.vehicle_id)}</strong>
                </div>
              </div>
              <button type="button" onClick={() => setRentPaymentModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitRentPayment} style={{ padding: '18px 20px' }}>
              {/* Rider Cycle & Payment Info Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px' }}>
                <div>
                  <div style={{ color: '#64748b', fontSize: '10.5px', fontWeight: '600' }}>PLAN RATE & PAID VALUE</div>
                  <div style={{ fontWeight: '700', color: '#0f172a' }}>
                    ₹{planRate.toLocaleString('en-IN')}/{rental.isMonthlyPlan ? 'mo' : 'wk'} (~₹{dailyRate}/day)
                  </div>
                  <div style={{ fontSize: '11px', color: '#0369a1', fontWeight: '600' }}>
                    Total Paid: ₹{(rental.paidTotal || 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontSize: '10.5px', fontWeight: '600' }}>CURRENT DUE / TARGET DAY</div>
                  <div style={{ fontWeight: '700', color: '#0f172a' }}>{currentDueLabel}</div>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: rental.isCycleAligned ? '#15803d' : '#b45309' }}>
                    Admin Day: {targetDayName} {rental.isCycleAligned ? '✓' : '(Off-Cycle)'}
                  </div>
                </div>
              </div>

              {/* Uploaded Payment Proof(s) Waiting Approval */}
              {rental.pendingProofs && rental.pendingProofs.length > 0 && (
                <div style={{ background: '#fffbeb', border: '1px solid #f59e0b', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: '800', color: '#92400e', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#d97706', display: 'inline-block' }} />
                      Uploaded Rider Payment Proof ({rental.pendingProofs.length})
                    </span>
                    <span style={{ fontSize: '10.5px', fontWeight: '700', color: '#b45309', background: '#fef3c7', padding: '2px 6px', borderRadius: '4px' }}>
                      Pending Admin Approval
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '8px' }}>
                    {rental.pendingProofs.map(proof => {
                      const proofAmt = Math.round(parseFloat(proof.amount || 0));
                      return (
                        <div key={proof.id} style={{ background: 'white', border: '1px solid #fde68a', borderRadius: '6px', padding: '7px 9px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ fontSize: '11.5px', minWidth: '160px', flex: 1 }}>
                            <div style={{ fontWeight: '800', color: '#0f172a' }}>
                              ₹{proofAmt.toLocaleString('en-IN')} • <span style={{ fontSize: '10.5px', color: '#64748b', fontFamily: 'monospace' }}>#{proof.id}</span>
                            </div>
                            <div style={{ fontSize: '10.5px', color: '#475569', wordBreak: 'break-word' }}>
                              {proof.utr || 'UPI / QR Proof'} • {new Date(proof.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => setRentProofLightbox({ open: true, proof, rental })}
                              style={{ padding: '4px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0284c7', fontSize: '11px', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Eye size={12} /> Proof
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRentPaymentRows([{ mode: 'upi', amount: String(proofAmt), remarks: proof.utr || `Proof #${proof.id}` }]);
                                setRentPaymentForm(prev => ({
                                  ...prev,
                                  round_off_amount: String(Math.round(proofAmt - refAmount)),
                                  remarks: prev.remarks || `Verified Proof #${proof.id}`
                                }));
                              }}
                              style={{ padding: '4px 8px', borderRadius: '5px', border: 'none', background: '#059669', color: 'white', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                            >
                              Use ₹{proofAmt.toLocaleString('en-IN')} UPI
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '11.5px', fontWeight: '700', color: '#78350f', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={rentPaymentForm.auto_approve_proofs !== false}
                      onChange={(e) => setRentPaymentForm(prev => ({ ...prev, auto_approve_proofs: e.target.checked }))}
                      style={{ accentColor: '#059669', width: '14px', height: '14px' }}
                    />
                    Auto-approve {rental.pendingProofs.length} uploaded proof(s) in Admin Panel on confirm
                  </label>
                </div>
              )}

              {/* Standard Cycle Presets */}
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Standard Cycle Presets
                </label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {(rental.isMonthlyPlan ? [1, 2] : [1, 2, 3]).map(cycles => {
                    const presetAmt = Math.round(planRate * cycles);
                    const targetDt = computeCycleNextDueDate({
                      baseDate: anchorDate,
                      planType: rental.plan_type || 'weekly',
                      weeklyPaymentDay,
                      cyclesCount: cycles
                    });
                    const targetStr = getIstDateString(targetDt);
                    const isSelected = rentPaymentForm.target_due_date === targetStr && Math.round(refAmount) === presetAmt;
                    return (
                      <button
                        key={cycles}
                        type="button"
                        onClick={() => {
                          setRentPaymentForm(prev => ({
                            ...prev,
                            cycle_count: String(cycles),
                            target_due_date: targetStr,
                            reference_amount: String(presetAmt),
                            round_off_amount: '0'
                          }));
                          applyPaymentAmount(presetAmt, presetAmt);
                        }}
                        style={{
                          flex: 1,
                          minWidth: '90px',
                          padding: '7px 8px',
                          borderRadius: '6px',
                          border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                          background: isSelected ? '#f0f9ff' : 'white',
                          fontWeight: '700',
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                      >
                        ₹{presetAmt.toLocaleString('en-IN')} ({cycles} {rental.isMonthlyPlan ? 'Mo' : 'Wk'})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Align to Weekly Day Presets */}
              {!rental.isMonthlyPlan && weeklyPaymentDay !== 'rolling' && weeklyTargets.length > 0 && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: '800', color: '#92400e', marginBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>📅 Align Cycle to {targetDayName} (Pro-Rata)</span>
                    <span style={{ fontSize: '10.5px', fontWeight: '600' }}>~₹{dailyRate}/day</span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {weeklyTargets.map((t, idx) => {
                      const proAmt = t.daysCovered > 0 ? Math.round((planRate / 7) * t.daysCovered) : 0;
                      const isPicked = rentPaymentForm.target_due_date === t.dateStr && Math.round(refAmount) === proAmt;
                      return (
                        <button
                          key={t.dateStr}
                          type="button"
                          onClick={() => {
                            setRentPaymentForm(prev => ({
                              ...prev,
                              cycle_count: '1',
                              target_due_date: t.dateStr,
                              reference_amount: String(proAmt),
                              round_off_amount: '0'
                            }));
                            applyPaymentAmount(proAmt, proAmt);
                          }}
                          style={{
                            flex: 1,
                            minWidth: '130px',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            border: isPicked ? '2px solid #d97706' : '1px solid #fcd34d',
                            background: isPicked ? '#fef3c7' : 'white',
                            color: '#78350f',
                            fontSize: '11.5px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            textAlign: 'left'
                          }}
                        >
                          <div>{idx === 0 ? `Next ${shortTargetDay}` : `${shortTargetDay} +1 Wk`} ({t.shortDateLabel})</div>
                          <div style={{ fontSize: '10.5px', fontWeight: '600', color: '#b45309' }}>
                            {t.daysCovered}d pro-rata = ₹{proAmt.toLocaleString('en-IN')}
                          </div>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        const t0 = weeklyTargets[0];
                        setRentPaymentForm(prev => ({
                          ...prev,
                          cycle_count: '1',
                          target_due_date: t0.dateStr,
                          reference_amount: '0',
                          round_off_amount: '0'
                        }));
                        applyPaymentAmount(0, 0);
                      }}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: 'white',
                        color: '#475569',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      Shift Day Only (₹0)
                    </button>
                  </div>
                </div>
              )}

              {/* Next Due Date Override & Day Alignment Check */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#334155' }}>
                    Next Due Date ({daysCovered} {daysCovered === 1 ? 'day' : 'days'} from current due)
                  </label>
                  {selectedTargetWeekday && (
                    <span style={{
                      fontSize: '11px',
                      fontWeight: '700',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      background: selectedTargetAligned ? '#dcfce7' : '#fef3c7',
                      color: selectedTargetAligned ? '#15803d' : '#b45309'
                    }}>
                      {selectedTargetShort} {selectedTargetAligned ? `✓ Matches ${targetDayName}` : `(Target: ${targetDayName})`}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="date"
                    value={rentPaymentForm.target_due_date}
                    onChange={(e) => handleSelectDateChange(e.target.value)}
                    style={{ flex: 1, padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: '600', color: '#0f172a' }}
                  />
                  {!rental.isMonthlyPlan && weeklyPaymentDay !== 'rolling' && !selectedTargetAligned && weeklyTargets[0] && (
                    <button
                      type="button"
                      onClick={() => handleSelectDateChange(weeklyTargets[0].dateStr)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #f59e0b', background: '#fef3c7', color: '#b45309', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer', whiteSpace: 'nowrap' }}
                    >
                      Snap → {shortTargetDay}
                    </button>
                  )}
                </div>
              </div>

              {/* Round-Off & Amount Adjustment Panel */}
              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                  <span style={{ fontSize: '12px', fontWeight: '700', color: '#0369a1' }}>
                    Round Off & Weekly Adjustment
                  </span>
                  <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#0f172a' }}>
                    Cycle Value: ₹{refAmount.toLocaleString('en-IN')}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  {[
                    { label: 'Exact', val: refAmount },
                    { label: 'Round ₹10', val: Math.round(refAmount / 10) * 10 },
                    { label: 'Round ₹50', val: Math.round(refAmount / 50) * 50 },
                    { label: 'Round ₹100', val: Math.round(refAmount / 100) * 100 },
                  ].map(opt => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => applyPaymentAmount(opt.val, refAmount)}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '5px',
                        border: Math.round(totalEntered) === Math.round(opt.val) ? '1.5px solid #0284c7' : '1px solid #bae6fd',
                        background: Math.round(totalEntered) === Math.round(opt.val) ? '#0284c7' : 'white',
                        color: Math.round(totalEntered) === Math.round(opt.val) ? 'white' : '#0369a1',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      {opt.label} (₹{opt.val.toLocaleString('en-IN')})
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: '600', color: '#334155' }}>
                    Round-Off / Adj (±₹):
                  </label>
                  <input
                    type="number"
                    value={roundDiff === 0 ? '0' : String(roundDiff)}
                    onChange={(e) => {
                      const adj = parseFloat(e.target.value);
                      if (isNaN(adj)) {
                        setRentPaymentForm(prev => ({ ...prev, round_off_amount: e.target.value }));
                        return;
                      }
                      applyPaymentAmount(Math.max(0, refAmount + adj), refAmount);
                    }}
                    placeholder="e.g. -14 or -100"
                    style={{ width: '100px', padding: '5px 8px', borderRadius: '6px', border: '1px solid #7dd3fc', fontSize: '12px', fontWeight: '700', background: 'white' }}
                  />
                  <span style={{ fontSize: '11px', color: roundDiff < 0 ? '#b45309' : roundDiff > 0 ? '#0369a1' : '#15803d', fontWeight: '600' }}>
                    {roundDiff === 0 ? 'Exact cycle match' : roundDiff < 0 ? `-₹${Math.abs(roundDiff)} less than cycle` : `+₹${roundDiff} extra`}
                  </span>
                </div>

                {shortfall > 0 && (
                  <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #7dd3fc' }}>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: '#0f172a', marginBottom: '5px' }}>
                      Remaining ₹{shortfall.toLocaleString('en-IN')} Difference:
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setRentPaymentForm(prev => ({ ...prev, shortfall_handling: 'waive' }))}
                        style={{
                          flex: 1,
                          padding: '5px 8px',
                          borderRadius: '5px',
                          border: rentPaymentForm.shortfall_handling === 'waive' ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                          background: rentPaymentForm.shortfall_handling === 'waive' ? '#dcfce7' : 'white',
                          color: rentPaymentForm.shortfall_handling === 'waive' ? '#15803d' : '#475569',
                          fontSize: '11px',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        ✓ Round-Off / Waive (Due ₹0)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRentPaymentForm(prev => ({ ...prev, shortfall_handling: 'carry_forward' }))}
                        style={{
                          flex: 1,
                          padding: '5px 8px',
                          borderRadius: '5px',
                          border: rentPaymentForm.shortfall_handling === 'carry_forward' ? '1.5px solid #d97706' : '1px solid #cbd5e1',
                          background: rentPaymentForm.shortfall_handling === 'carry_forward' ? '#fef3c7' : 'white',
                          color: rentPaymentForm.shortfall_handling === 'carry_forward' ? '#b45309' : '#475569',
                          fontSize: '11px',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        Keep ₹{shortfall.toLocaleString('en-IN')} Pending Due
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {parseFloat(rental.security_deposit_balance || 0) > 0 && (
                <div style={{ background: '#f8fafc', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '12px', fontSize: '12px' }}>
                  Available Security Deposit: <strong>₹{parseFloat(rental.security_deposit_balance || 0).toLocaleString('en-IN')}</strong> (Select 'Security Deposit' mode below to deduct)
                </div>
              )}

              {renderPaymentRowsBuilder(rentPaymentRows, setRentPaymentRows, refAmount, parseFloat(rental.security_deposit_balance || 0) > 0)}

              <div style={{ marginBottom: '14px' }}>
                <input
                  type="text"
                  placeholder="Schedule / Adjustment note (optional, e.g. Shifted to Tuesday cycle)"
                  value={rentPaymentForm.remarks}
                  onChange={(e) => setRentPaymentForm(prev => ({ ...prev, remarks: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setRentPaymentModalOpen(false)}
                  style={{ flex: 1, padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1', background: 'white', color: '#475569', cursor: 'pointer', fontWeight: '600' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRentPayment}
                  style={{ flex: 2, padding: '9px', borderRadius: '6px', border: 'none', background: '#0284c7', color: 'white', fontWeight: '700', cursor: 'pointer' }}
                >
                  {submittingRentPayment
                    ? 'Saving...'
                    : totalEntered > 0
                      ? `Confirm ₹${totalEntered.toLocaleString('en-IN')} & Set ${selectedTargetShort || 'Cycle'}`
                      : `Update Cycle to ${selectedTargetShort || 'Selected Date'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* ============================================================ */}
      {/* MODAL: ASSIGN SLOT TO ADVANCE BOOKING (2-STEP CARD DESIGN) */}
      {/* ============================================================ */}
      {assignSlotModalOpen && selectedBookingForSlot && (() => {
        const pkg = (parseFloat(selectedBookingForSlot.plan_price || 0) + parseFloat(selectedBookingForSlot.plan_deposit || 3500)) 
          || (selectedBookingForSlot.base_package ? parseFloat(selectedBookingForSlot.base_package) : 0) 
          || 5100;
        const prevPaid = parseFloat(selectedBookingForSlot.total_cost || selectedBookingForSlot.collected_amount || 0);
        let prevDue = (selectedBookingForSlot.status === 'active' || selectedBookingForSlot.vehicle_id)
          ? parseFloat(selectedBookingForSlot.due_amount || 0)
          : Math.max(0, pkg - prevPaid);
        if (prevDue <= 10) prevDue = 0;
        const addedPaid = assignSlotPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
        const currentAddedPayment = addedPaid;
        const remainingDueAfter = Math.max(0, prevDue - currentAddedPayment);

        const filteredVehiclesForSlot = vehicles.filter(v => {
          const s = (v.status || 'available').toLowerCase().trim();
          const isRented = Boolean(v.renter) || s === 'rented' || s === 'in_use';
          const isMaintenance = s === 'maintenance';
          const isUnassigned = !isRented && !isMaintenance;
          const isCurrentVeh = selectedBookingForSlot && v.id === selectedBookingForSlot.vehicle_id;

          if (assignSlotOnlyUnassigned && !isUnassigned && !isCurrentVeh) return false;
          if (!assignSlotEvSearch) return true;

          const q = assignSlotEvSearch.toLowerCase().trim();
          const rawDigits = q.replace(/\D/g, '');
          const normQ = q.replace(/[^a-z0-9]/gi, '');

          const idStr = String(v.id || '').toLowerCase();
          const modelStr = String(v.model || '').toLowerCase();
          const renterStr = String(v.renter || '').toLowerCase();
          const codeStr = getVehicleCode(v).toLowerCase();
          const plateStr = String(v.registration_number || '').toLowerCase();
          const locStr = String(v.location || '').toLowerCase();

          const idNorm = idStr.replace(/[^a-z0-9]/gi, '');
          const codeNorm = codeStr.replace(/[^a-z0-9]/gi, '');
          const modelNorm = modelStr.replace(/[^a-z0-9]/gi, '');

          const stripZeros = s => (s || '').replace(/0+/g, '');
          const matchDirect = codeStr.includes(q) || idStr.includes(q) || modelStr.includes(q) || renterStr.includes(q) || plateStr.includes(q) || locStr.includes(q);
          const matchNorm = normQ && (idNorm.includes(normQ) || codeNorm.includes(normQ) || modelNorm.includes(normQ));
          const matchLoose = normQ && (stripZeros(codeNorm).includes(stripZeros(normQ)) || stripZeros(idNorm).includes(stripZeros(normQ)));
          const matchDigits = rawDigits && (codeStr.includes(rawDigits) || idStr.includes(rawDigits) || modelStr.includes(rawDigits));

          return matchDirect || matchNorm || matchLoose || matchDigits;
        });

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
            <div style={{ background: 'white', width: '100%', maxWidth: '560px', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
              
              {/* Header */}
              <div style={{ padding: '18px 22px 14px 22px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
                    Assign EV Scooter — Booking #{selectedBookingForSlot.id?.slice(-6) || selectedBookingForSlot.id}
                  </h3>
                  <button onClick={() => setAssignSlotModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                    <X size={18} />
                  </button>
                </div>

                {/* Step Navigation Tabs */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setAssignSlotStep(1)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid',
                      borderColor: assignSlotStep === 1 ? '#0284c7' : '#e2e8f0',
                      background: assignSlotStep === 1 ? '#f0f9ff' : '#ffffff',
                      color: assignSlotStep === 1 ? '#0284c7' : '#64748b',
                      fontWeight: '700',
                      fontSize: '13px',
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    Step 1: Payment Confirmation
                  </button>

                  <button
                    type="button"
                    onClick={() => setAssignSlotStep(2)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid',
                      borderColor: assignSlotStep === 2 ? '#0284c7' : '#e2e8f0',
                      background: assignSlotStep === 2 ? '#f0f9ff' : '#ffffff',
                      color: assignSlotStep === 2 ? '#0284c7' : '#64748b',
                      fontWeight: '700',
                      fontSize: '13px',
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    Step 2: Select & Assign EV
                  </button>
                </div>
              </div>

              {/* Body */}
              <div style={{ padding: '20px 22px', overflowY: 'auto', flex: 1 }}>
                {assignSlotStep === 1 && (
                  <div style={{ display: 'grid', gap: '16px' }}>
                    {/* Rider Info Strip */}
                    <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div className="mgmt-form-grid-2" style={{ fontSize: '13px', marginBottom: '12px' }}>
                        <div>
                          <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '600', textTransform: 'uppercase' }}>Rider Name</span>
                          <strong style={{ color: '#0f172a' }}>{selectedBookingForSlot.user_name}</strong>
                        </div>
                        <div>
                          <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '600', textTransform: 'uppercase' }}>Mobile Number</span>
                          <strong style={{ color: '#0f172a', fontFamily: 'monospace' }}>{selectedBookingForSlot.user_phone || 'No Phone Recorded'}</strong>
                        </div>
                      </div>

                      {/* Financial Math Overview */}
                      <div className="mgmt-form-grid-3" style={{ background: '#ffffff', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>PACKAGE RATE</div>
                          <div style={{ fontSize: '14px', fontWeight: '700', color: '#0f172a' }}>₹{pkg.toLocaleString('en-IN')}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>PREVIOUS ADVANCE</div>
                          <div style={{ fontSize: '14px', fontWeight: '700', color: '#16a34a' }}>₹{prevPaid.toLocaleString('en-IN')}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', color: '#dc2626', fontWeight: '600' }}>CURRENT DUE</div>
                          <div style={{ fontSize: '14px', fontWeight: '700', color: '#dc2626' }}>₹{prevDue.toLocaleString('en-IN')}</div>
                        </div>
                      </div>
                    </div>

                    {renderPaymentRowsBuilder(assignSlotPaymentRows, setAssignSlotPaymentRows, prevDue)}

                    {/* Remaining Due Preview */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f1f5f9', padding: '10px 14px', borderRadius: '6px', fontSize: '13px' }}>
                      <span style={{ color: '#475569' }}>Remaining Due After This Payment:</span>
                      <strong style={{ color: remainingDueAfter > 0 ? '#dc2626' : '#16a34a', fontSize: '15px' }}>
                        ₹{remainingDueAfter.toLocaleString('en-IN')}
                      </strong>
                    </div>

                    {/* Handover Payment Distribution Preview */}
                    {(() => {
                      const currentTotal = prevPaid + addedPaid;
                      const prevDeposit = Math.min(3500, prevPaid);
                      const targetDeposit = Math.min(3500, currentTotal);
                      const depositCreditNow = Math.max(0, targetDeposit - prevDeposit);
                      const cycleCreditNow = Math.max(0, currentTotal - targetDeposit);

                      return (
                        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <ShieldCheck size={14} color="#00a66c" /> Handover Payment Distribution
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              Package Target: ₹3,500 Deposit + ₹1,600 Cycle Rent
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#00a66c' }}>🛡️ Security Deposit</span>
                                <span style={{ fontSize: '10px', color: '#64748b' }}>Prev: ₹{prevDeposit.toLocaleString('en-IN')}</span>
                              </div>
                              <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', margin: '4px 0 2px 0' }}>
                                +₹{depositCreditNow.toLocaleString('en-IN')} <span style={{ fontSize: '11px', fontWeight: '600', color: '#16a34a' }}>(→ ₹{targetDeposit.toLocaleString('en-IN')})</span>
                              </div>
                              <div style={{ fontSize: '10px', color: targetDeposit >= 3500 ? '#16a34a' : '#d97706' }}>
                                {targetDeposit >= 3500 ? '✓ Reaches Full ₹3,500 Deposit' : `₹${(3500 - targetDeposit).toLocaleString('en-IN')} still remaining`}
                              </div>
                            </div>

                            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#0284c7' }}>⚡ 1st Week Rental Pass</span>
                                <span style={{ fontSize: '10px', color: '#64748b' }}>Target: ₹1,600</span>
                              </div>
                              <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', margin: '4px 0 2px 0' }}>
                                +₹{cycleCreditNow.toLocaleString('en-IN')}
                              </div>
                              <div style={{ fontSize: '10px', color: cycleCreditNow >= 1600 ? '#16a34a' : '#d97706' }}>
                                {cycleCreditNow >= 1600 ? '✓ 1st Week Rental Pass Cleared' : `₹${(1600 - cycleCreditNow).toLocaleString('en-IN')} rent due`}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* MORE OPTIONS: ASSIGNMENT DATE & TIME + CUSTOM REMARKS */}
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', background: '#ffffff', overflow: 'hidden' }}>
                      <button
                        type="button"
                        onClick={() => setShowMoreSlotOptions(!showMoreSlotOptions)}
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          background: '#f8fafc',
                          border: 'none',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          cursor: 'pointer',
                          fontSize: '13px',
                          fontWeight: '600',
                          color: '#334155'
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Clock size={15} color="#0284c7" /> More Options (Date & Time, Custom Notes)
                        </span>
                        <span style={{ fontSize: '12px', color: '#0284c7', fontWeight: '700' }}>
                          {showMoreSlotOptions ? '▲ Hide Options' : '▼ Show More Options'}
                        </span>
                      </button>

                      {showMoreSlotOptions && (
                        <div style={{ padding: '14px', display: 'grid', gap: '12px', borderTop: '1px solid #e2e8f0', background: '#ffffff' }}>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                              <label style={{ fontSize: '12px', fontWeight: '600', color: '#475569' }}>
                                Assignment & Billing Date & Time
                              </label>
                              <button
                                type="button"
                                onClick={() => setAssignSlotForm(prev => ({ ...prev, assignment_date: getLocalDatetimeString() }))}
                                style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '11px', fontWeight: '600', cursor: 'pointer', padding: 0 }}
                              >
                                ↺ Reset to Current Time
                              </button>
                            </div>
                            <input
                              type="datetime-local"
                              value={assignSlotForm.assignment_date}
                              onChange={(e) => setAssignSlotForm(prev => ({ ...prev, assignment_date: e.target.value }))}
                              style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                            />
                            <p style={{ fontSize: '11px', color: '#64748b', margin: '4px 0 0 0' }}>
                              Rental billing timestamp and 7-day payment cycle will start from this selected date & time.
                            </p>
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                              Handover Remarks / Notes
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Handover balance collected at stand"
                              value={assignSlotForm.remarks}
                              onChange={(e) => setAssignSlotForm(prev => ({ ...prev, remarks: e.target.value }))}
                              style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {assignSlotStep === 2 && (
                  <div style={{ display: 'grid', gap: '14px' }}>
                    {/* Search & Filter Bar */}
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '8px 12px', flex: 1, minWidth: '220px' }}>
                        <Search size={16} color="#94a3b8" />
                        <input
                          type="text"
                          placeholder="Search EV by LT number (e.g. LT025, 025), model..."
                          value={assignSlotEvSearch}
                          onChange={(e) => setAssignSlotEvSearch(e.target.value)}
                          style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', fontSize: '13px' }}
                        />
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer', userSelect: 'none', padding: '6px 10px', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                          <input
                            type="checkbox"
                            checked={assignSlotOnlyUnassigned}
                            onChange={(e) => setAssignSlotOnlyUnassigned(e.target.checked)}
                            style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                          />
                          Available Only ({availableVehicles.length})
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            if (token) {
                              axios.get(`${API_BASE}/api/vehicles`, authHeaders)
                                .then(res => { if (res.data) setVehicles(res.data); })
                                .catch(err => console.error('Error refreshing vehicles:', err));
                            }
                          }}
                          style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#f1f5f9', border: '1px solid #cbd5e1', padding: '6px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer' }}
                          title="Refresh Fleet List"
                        >
                          <RefreshCw size={13} /> Refresh Fleet
                        </button>
                      </div>
                    </div>

                    {/* EV Results Table */}
                    <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', maxHeight: '240px', overflowY: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                        <thead style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1', position: 'sticky', top: 0, zIndex: 1 }}>
                          <tr style={{ color: '#475569', fontWeight: '700', textTransform: 'uppercase' }}>
                            <th style={{ padding: '8px 10px', width: '40px', textAlign: 'center' }}>Select</th>
                            <th style={{ padding: '8px 10px' }}>EV Number</th>
                            <th style={{ padding: '8px 10px' }}>Location</th>
                            <th style={{ padding: '8px 10px' }}>Status</th>
                            <th style={{ padding: '8px 10px' }}>Assignment</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredVehiclesForSlot.map(v => {
                            const isSelected = assignSlotForm.vehicle_id === v.id;
                            const isAssigned = Boolean(v.renter);
                            const vehCode = getVehicleCode(v);

                            return (
                              <tr
                                key={v.id}
                                onClick={() => setAssignSlotForm(prev => ({ 
                                  ...prev, 
                                  vehicle_id: v.id,
                                  initial_swaps: getVehicleSwapCount(v.id)
                                }))}
                                style={{
                                  borderBottom: '1px solid #f1f5f9',
                                  cursor: 'pointer',
                                  background: isSelected ? '#eff6ff' : 'transparent'
                                }}
                              >
                                <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                                  <input
                                    type="radio"
                                    name="selected_slot_ev"
                                    checked={isSelected}
                                    onChange={() => setAssignSlotForm(prev => ({ 
                                      ...prev, 
                                      vehicle_id: v.id,
                                      initial_swaps: getVehicleSwapCount(v.id)
                                    }))}
                                    style={{ cursor: 'pointer' }}
                                  />
                                </td>
                                <td style={{ padding: '8px 10px', fontWeight: '700', color: '#0284c7' }}>
                                  {vehCode}
                                </td>
                                <td style={{ padding: '8px 10px', color: '#475569' }}>
                                  📍 {v.location || 'Stand'}
                                </td>
                                <td style={{ padding: '8px 10px' }}>
                                  <span style={{
                                    fontSize: '11px',
                                    fontWeight: '700',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: isAssigned ? '#fef3c7' : '#dcfce7',
                                    color: isAssigned ? '#b45309' : '#15803d'
                                  }}>
                                    {isAssigned ? 'ASSIGNED' : 'AVAILABLE'}
                                  </span>
                                </td>
                                <td style={{ padding: '8px 10px', color: isAssigned ? '#b45309' : '#64748b' }}>
                                  {isAssigned ? `Assigned to: ${v.renter}` : 'Not Assigned (Free)'}
                                </td>
                              </tr>
                            );
                          })}

                          {filteredVehiclesForSlot.length === 0 && (
                            <tr>
                              <td colSpan="5" style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>
                                No EVs match the search. Uncheck <strong>"Not Assigned EV"</strong> to view all vehicles.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Selected EV Notice & Battery Swap Tracker */}
                    {assignSlotForm.vehicle_id && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ background: '#f8fafc', padding: '10px 14px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}>
                          Selected EV: <strong style={{ color: '#0284c7' }}>{getVehicleCode(assignSlotForm.vehicle_id)}</strong>
                        </div>

                        {/* Battery Swap Quota & Manual Allocation */}
                        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                            <span style={{ fontSize: '13px', fontWeight: '700', color: '#166534', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              🔋 Monthly Battery Swap Status ({getMonthDisplayName()})
                            </span>
                            <span style={{ fontSize: '11px', fontWeight: '600', color: '#15803d', background: '#dcfce7', padding: '2px 8px', borderRadius: '10px' }}>
                              Free: {getSwapSettings().monthly_free_swaps} / Max: {getSwapSettings().monthly_max_swaps}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <label style={{ fontSize: '12.5px', color: '#374151', fontWeight: '600', flex: 1, minWidth: '200px' }}>
                              Swaps Already Done This Month:
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="200"
                              value={assignSlotForm.initial_swaps !== undefined ? assignSlotForm.initial_swaps : 0}
                              onChange={(e) => setAssignSlotForm(prev => ({ ...prev, initial_swaps: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                              style={{
                                width: '80px',
                                padding: '6px 10px',
                                borderRadius: '6px',
                                border: '1px solid #86efac',
                                background: '#ffffff',
                                fontWeight: '700',
                                fontSize: '14px',
                                textAlign: 'center',
                                color: '#15803d'
                              }}
                            />
                          </div>
                          <p style={{ margin: 0, fontSize: '11px', color: '#15803d', opacity: 0.85 }}>
                            Keep 0 if fresh monthly assignment. If vehicle already swapped batteries this month, enter the count here.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div style={{ padding: '14px 22px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
                {assignSlotStep === 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setAssignSlotModalOpen(false)}
                      style={{ background: '#ffffff', color: '#475569', border: '1px solid #cbd5e1', padding: '8px 16px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: '600' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignSlotStep(2)}
                      style={{ background: '#0284c7', color: '#ffffff', border: 'none', padding: '8px 20px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: '600' }}
                    >
                      Next: Select EV Scooter →
                    </button>
                  </>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <button
                      type="button"
                      onClick={() => setAssignSlotStep(1)}
                      style={{ background: '#ffffff', color: '#475569', border: '1px solid #cbd5e1', padding: '8px 16px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: '600' }}
                    >
                      ← Back to Payment
                    </button>

                    <div className="mgmt-tabs-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={!assignSlotForm.vehicle_id}
                        onClick={() => {
                          const addedPaid = assignSlotPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
                          const prevPaid = parseFloat(selectedBookingForSlot.advance_paid !== null && selectedBookingForSlot.advance_paid !== undefined ? selectedBookingForSlot.advance_paid : (selectedBookingForSlot.collected_amount || selectedBookingForSlot.total_cost || 0));
                          const selectedVeh = vehicles.find(v => v.id === assignSlotForm.vehicle_id);
                          handleOpenInvoiceWindow({
                            id: selectedBookingForSlot.id,
                            user_name: selectedBookingForSlot.user_name || selectedBookingForSlot.customer_name,
                            user_phone: selectedBookingForSlot.user_phone || selectedBookingForSlot.customer_phone || selectedBookingForSlot.phone,
                            user_email: selectedBookingForSlot.user_email || selectedBookingForSlot.email || '',
                            vehicle_id: getVehicleCode(assignSlotForm.vehicle_id),
                            vehicle_name: getVehicleCode(assignSlotForm.vehicle_id),
                            vehicle_model: selectedVeh?.model || selectedBookingForSlot.vehicle_model || 'LT Commercial EV',
                            location: selectedVeh?.location || 'Khajpura Stand, Patna',
                            plan_name: selectedBookingForSlot.plan_name || 'Weekly Commercial Rental',
                            total_cost: (prevPaid + addedPaid) || pkg,
                            advance_paid: prevPaid,
                            handover_amount: addedPaid,
                            advance_payment_mode: selectedBookingForSlot.advance_payment_mode || selectedBookingForSlot.payment_mode || 'cash',
                            handover_payment_mode: assignSlotPaymentRows.length === 1 ? assignSlotPaymentRows[0].mode : 'mixed',
                            advance_remarks: selectedBookingForSlot.advance_remarks || selectedBookingForSlot.remarks || '',
                            handover_remarks: assignSlotPaymentRows.map(r => `${r.mode}: ₹${r.amount}`).join(' + '),
                            payment_mode: assignSlotPaymentRows.length === 1 ? assignSlotPaymentRows[0].mode : 'mixed',
                            payment_status: 'paid',
                            pre_booking_date: selectedBookingForSlot.pre_booking_date || selectedBookingForSlot.created_at,
                            assignment_date: assignSlotForm.assignment_date,
                            advance_booking_id: selectedBookingForSlot.id,
                            handover_id: selectedBookingForSlot.handover_id || (`HND-${(selectedBookingForSlot.id || '').replace(/\D/g, '') || Date.now().toString().slice(-6)}`),
                            remarks: assignSlotForm.remarks || ''
                          }, 'booking_confirm');
                        }}
                        style={{
                          background: assignSlotForm.vehicle_id ? '#f0f9ff' : '#f8fafc',
                          color: assignSlotForm.vehicle_id ? '#0284c7' : '#94a3b8',
                          border: `1px solid ${assignSlotForm.vehicle_id ? '#bae6fd' : '#cbd5e1'}`,
                          padding: '8px 16px',
                          borderRadius: '6px',
                          fontSize: '13px',
                          cursor: assignSlotForm.vehicle_id ? 'pointer' : 'not-allowed',
                          fontWeight: '700',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px'
                        }}
                      >
                        <FileText size={15} /> Preview Handover Receipt
                      </button>

                      <button
                        type="button"
                        disabled={!assignSlotForm.vehicle_id || submittingAssignSlot}
                        onClick={handleSubmitAssignSlot}
                        style={{
                          background: assignSlotForm.vehicle_id ? '#0284c7' : '#94a3b8',
                          color: '#ffffff',
                          border: 'none',
                          padding: '8px 20px',
                          borderRadius: '6px',
                          fontSize: '13px',
                          cursor: assignSlotForm.vehicle_id ? 'pointer' : 'not-allowed',
                          fontWeight: '600'
                        }}
                      >
                        {submittingAssignSlot ? 'Assigning EV...' : '✓ Confirm & Assign EV Scooter'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>
        );
      })()}

      {/* ============================================================ */}
      {/* MODAL: RETURN VEHICLE TO STAND */}
      {/* ============================================================ */}
      {returnVehicleModalOpen && selectedVehicleToReturn && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <div style={{ background: 'white', width: '100%', maxWidth: '420px', borderRadius: '10px', overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>Return Vehicle & Free Slot</h3>
              <button onClick={() => setReturnVehicleModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitReturnVehicle} style={{ padding: '20px' }}>
              <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', marginBottom: '14px', fontSize: '13px' }}>
                <div>Vehicle: <strong>{selectedVehicleToReturn.id}</strong></div>
                <div style={{ color: '#64748b', marginTop: '2px' }}>Rider: <strong>{selectedVehicleToReturn.renter}</strong></div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '6px' }}>
                  Return to Stand
                </label>
                <select
                  value={returnVehicleForm.stand_location}
                  onChange={(e) => setReturnVehicleForm(prev => ({ ...prev, stand_location: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                >
                  {stands.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                </select>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setReturnVehicleModalOpen(false)}
                  style={{ flex: 1, padding: '9px', borderRadius: '6px', border: '1px solid #cbd5e1', background: 'white', color: '#475569', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReturn}
                  style={{ flex: 2, padding: '9px', borderRadius: '6px', border: 'none', background: '#0f172a', color: 'white', fontWeight: '600', cursor: 'pointer' }}
                >
                  {submittingReturn ? 'Checking in...' : 'Confirm Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: NEW ADVANCE BOOKING */}
      {/* ============================================================ */}
      {createBookingModalOpen && (() => {
        const isDirectMode = createBookingForm.booking_type === 'direct';
        const totalPaid = createBookingPaymentRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
        const selectedPlan = plans.find(p => String(p.id) === String(createBookingForm.plan_id));
        const basePlanPrice = selectedPlan ? parseFloat(selectedPlan.price || 0) : 1600;
        const cycleDaysNum = isDirectMode && createBookingForm.cycle_days ? Math.max(1, parseInt(createBookingForm.cycle_days, 10) || 7) : 7;
        const planPrice = isDirectMode && cycleDaysNum !== 7
          ? Math.round((basePlanPrice / 7) * cycleDaysNum)
          : basePlanPrice;
        const targetDeposit = createBookingForm.security_deposit !== '' && !isNaN(parseFloat(createBookingForm.security_deposit))
          ? Math.max(0, parseFloat(createBookingForm.security_deposit))
          : (selectedPlan ? parseFloat(selectedPlan.security_deposit ?? 3500) : 3500);
        const pkg = planPrice + targetDeposit;
        let due = Math.max(0, pkg - totalPaid);
        if (due <= 10) due = 0;

        const filteredEvListForCreate = vehicles.filter(v => {
          const s = (v.status || 'available').toLowerCase().trim();
          const isRented = Boolean(v.renter) || s === 'rented' || s === 'in_use';
          const isMaintenance = s === 'maintenance';
          const isUnassigned = !isRented && !isMaintenance;
          if (createBookingOnlyAvailable && !isUnassigned) return false;
          if (!createBookingEvSearch) return true;
          const q = createBookingEvSearch.toLowerCase().trim();
          const code = getVehicleCode(v).toLowerCase();
          return (
            code.includes(q) ||
            String(v.id || '').toLowerCase().includes(q) ||
            String(v.model || '').toLowerCase().includes(q) ||
            String(v.location || '').toLowerCase().includes(q)
          );
        });

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
            <div style={{ background: '#ffffff', borderRadius: '10px', width: '100%', maxWidth: '640px', maxHeight: '92vh', display: 'flex', flexDirection: 'column', border: '1px solid #cbd5e1', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)' }}>
              
              {/* Modal Header */}
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: isDirectMode ? '#dcfce7' : '#e0f2fe', color: isDirectMode ? '#059669' : '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {isDirectMode ? <Zap size={20} /> : <CalendarPlus size={20} />}
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
                        {isDirectMode ? 'Direct Booking & Immediate EV Assignment' : 'New Advance Pre-Booking'}
                      </h3>
                      <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                        {isDirectMode
                          ? 'Assign EV scooter directly to rider, collect payment & print Handover Invoice'
                          : 'Reserve a booking slot & collect advance token / security deposit'}
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setCreateBookingModalOpen(false)} 
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '4px' }}
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Mode Switcher: Pre-Booking vs Direct Booking */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setCreateBookingForm(prev => ({ ...prev, booking_type: 'pre_booking', vehicle_id: '' }))}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1.5px solid',
                      borderColor: !isDirectMode ? '#0284c7' : '#e2e8f0',
                      background: !isDirectMode ? '#f0f9ff' : '#f8fafc',
                      color: !isDirectMode ? '#0369a1' : '#64748b',
                      fontSize: '12.5px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    <Clock size={14} /> Advance Pre-Booking
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const defVeh = createBookingForm.vehicle_id || availableVehicles[0]?.id || '';
                      setCreateBookingForm(prev => ({
                        ...prev,
                        booking_type: 'direct',
                        vehicle_id: defVeh,
                        initial_swaps: defVeh ? getVehicleSwapCount(defVeh) : 0
                      }));
                    }}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1.5px solid',
                      borderColor: isDirectMode ? '#059669' : '#e2e8f0',
                      background: isDirectMode ? '#ecfdf5' : '#f8fafc',
                      color: isDirectMode ? '#047857' : '#64748b',
                      fontSize: '12.5px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    <Zap size={14} /> Direct Assign EV Now
                  </button>
                </div>
              </div>

              {/* Scrollable Form Body */}
              <form onSubmit={handleCreateAdvanceBookingSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto' }}>
                <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  
                  {/* Financial Math Summary Banner */}
                  <div className="mgmt-form-grid-3" style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>PACKAGE RATE</div>
                      <div style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a', marginTop: '2px' }}>₹{pkg.toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.5px' }}>INITIAL ADVANCE</div>
                      <div style={{ fontSize: '15px', fontWeight: '800', color: '#16a34a', marginTop: '2px' }}>₹{totalPaid.toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: '700', color: due > 0 ? '#dc2626' : '#16a34a', textTransform: 'uppercase', letterSpacing: '0.5px' }}>BALANCE DUE AT HANDOVER</div>
                      <div style={{ fontSize: '15px', fontWeight: '800', color: due > 0 ? '#dc2626' : '#16a34a', marginTop: '2px' }}>₹{due.toLocaleString('en-IN')}</div>
                    </div>
                  </div>

                  {/* SECTION 1: RIDER DETAILS (NEW RIDER BY DEFAULT) */}
                  <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <User size={13} /> 1. Rider Information (New Rider)
                    </div>

                    {/* Direct Inputs: Name & Phone as Primary */}
                    <div className="mgmt-form-grid-2">
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                          Full Name <span style={{ color: '#ef4444' }}>*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Ramesh Kumar"
                          value={createBookingForm.name}
                          onChange={(e) => setCreateBookingForm(prev => ({ ...prev, name: e.target.value }))}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                          Mobile Number <span style={{ color: '#ef4444' }}>*</span>
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="e.g. 9876543210"
                          value={createBookingForm.phone}
                          onChange={(e) => setCreateBookingForm(prev => ({ ...prev, phone: e.target.value }))}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>

                    <div className="mgmt-form-grid-2">
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                          Email Address <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'normal' }}>(Optional)</span>
                        </label>
                        <input
                          type="email"
                          placeholder="e.g. ramesh@gmail.com"
                          value={createBookingForm.email}
                          onChange={(e) => setCreateBookingForm(prev => ({ ...prev, email: e.target.value }))}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                          KYC Status
                        </label>
                        <select
                          value={createBookingForm.kyc_status}
                          onChange={(e) => setCreateBookingForm(prev => ({ ...prev, kyc_status: e.target.value }))}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box', background: '#ffffff' }}
                        >
                          <option value="verified">✓ Verified</option>
                          <option value="pending">⏳ Pending</option>
                        </select>
                      </div>
                    </div>

                    {/* Secondary Option: Autofill from existing registered riders */}
                    <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: '8px', marginTop: '2px' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '500', color: '#64748b', marginBottom: '4px' }}>
                        Or select from already registered riders (Optional):
                      </label>
                      <select
                        value={createBookingForm.user_id}
                        onChange={(e) => {
                          const selId = e.target.value;
                          const foundUser = users.find(u => String(u.raw_id || u.user_id || u.id) === String(selId));
                          if (foundUser) {
                            setCreateBookingForm(prev => ({
                              ...prev,
                              user_id: String(foundUser.raw_id || foundUser.user_id || foundUser.id),
                              name: foundUser.name || '',
                              phone: foundUser.phone || '',
                              email: foundUser.email || '',
                              kyc_status: foundUser.kyc_status || 'verified'
                            }));
                          } else {
                            setCreateBookingForm(prev => ({ ...prev, user_id: '', name: '', phone: '', email: '' }));
                          }
                        }}
                        style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '11px', background: '#f8fafc', color: '#334155', boxSizing: 'border-box' }}
                      >
                        <option value="">-- New Rider (Default - No user selected) --</option>
                        {users.map(u => (
                          <option key={u.id} value={u.raw_id || u.user_id || u.id}>
                            {u.name || 'Rider'} ({u.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* SECTION 2: PLAN & SCHEDULE */}
                  <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Calendar size={13} /> 2. Plan & Target Schedule
                    </div>

                    <div className="mgmt-form-grid-2">
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                          Subscription Plan <span style={{ color: '#ef4444' }}>*</span>
                        </label>
                        <select
                          value={createBookingForm.plan_id}
                          onChange={(e) => {
                            const nextPlan = plans.find(p => String(p.id) === String(e.target.value));
                            setCreateBookingForm(prev => ({
                              ...prev,
                              plan_id: e.target.value,
                              security_deposit: nextPlan?.security_deposit !== undefined && nextPlan?.security_deposit !== null
                                ? String(nextPlan.security_deposit)
                                : prev.security_deposit
                            }));
                          }}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                          required
                        >
                          {plans.map(p => (
                            <option key={p.id} value={p.id}>{p.name} - ₹{p.price}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                          Target Handover Date & Time <span style={{ color: '#ef4444' }}>*</span>
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={createBookingForm.pre_booking_date}
                          onChange={(e) => setCreateBookingForm(prev => ({ ...prev, pre_booking_date: e.target.value }))}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>

                    {/* Security Deposit for Pre-Booking */}
                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '10px 12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                        <label style={{ fontSize: '12px', fontWeight: '700', color: '#166534', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <ShieldCheck size={14} color="#16a34a" /> Security Deposit Amount (₹)
                        </label>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {[0, 1500, 2000, 3500, 5000].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setCreateBookingForm(prev => ({ ...prev, security_deposit: String(preset) }))}
                              style={{
                                fontSize: '11px',
                                fontWeight: '700',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                border: '1px solid',
                                borderColor: String(createBookingForm.security_deposit) === String(preset) ? '#16a34a' : '#bbf7d0',
                                background: String(createBookingForm.security_deposit) === String(preset) ? '#16a34a' : '#ffffff',
                                color: String(createBookingForm.security_deposit) === String(preset) ? '#ffffff' : '#15803d',
                                cursor: 'pointer'
                              }}
                            >
                              ₹{preset.toLocaleString('en-IN')}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="number"
                          min="0"
                          step="50"
                          placeholder="Enter security deposit (e.g. 3500)"
                          value={createBookingForm.security_deposit}
                          onChange={(e) => setCreateBookingForm(prev => ({ ...prev, security_deposit: e.target.value }))}
                          style={{
                            flex: 1,
                            minWidth: '160px',
                            padding: '8px 10px',
                            borderRadius: '6px',
                            border: '1px solid #86efac',
                            fontSize: '14px',
                            fontWeight: '700',
                            color: '#15803d',
                            background: '#ffffff',
                            boxSizing: 'border-box'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const depVal = parseFloat(createBookingForm.security_deposit || 0) || 0;
                            setCreateBookingPaymentRows([{ mode: createBookingPaymentRows[0]?.mode || 'cash', amount: String(depVal), remarks: 'Security deposit advance' }]);
                          }}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '6px',
                            border: '1px solid #16a34a',
                            background: '#ffffff',
                            color: '#15803d',
                            fontSize: '11.5px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          Collect ₹{targetDeposit.toLocaleString('en-IN')} Now
                        </button>
                      </div>
                      <div style={{ fontSize: '11px', color: '#15803d', marginTop: '4px' }}>
                        Payments collected below fill the rider's refundable Security Deposit first (up to ₹{targetDeposit.toLocaleString('en-IN')}).
                      </div>
                    </div>
                  </div>

                  {/* SECTION 2B: DIRECT EV SCOOTER ASSIGNMENT (ONLY IN DIRECT MODE) */}
                  {isDirectMode && (
                    <div style={{ background: '#ffffff', border: '1.5px solid #6ee7b7', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ fontSize: '11px', fontWeight: '700', color: '#047857', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Bike size={14} /> Direct EV Scooter Selection *
                        </div>
                        <button
                          type="button"
                          onClick={() => setCreateBookingPaymentRows([{ mode: createBookingPaymentRows[0]?.mode || 'cash', amount: String(pkg), remarks: 'Full package handover' }])}
                          style={{ background: '#ecfdf5', border: '1px solid #6ee7b7', color: '#047857', borderRadius: '6px', padding: '3px 10px', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                        >
                          Fill Full Package (₹{pkg.toLocaleString('en-IN')})
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '6px 10px', flex: 1, minWidth: '180px' }}>
                          <Search size={14} color="#94a3b8" />
                          <input
                            type="text"
                            placeholder="Search EV (e.g. LT025, model)..."
                            value={createBookingEvSearch}
                            onChange={(e) => setCreateBookingEvSearch(e.target.value)}
                            style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', fontSize: '12.5px' }}
                          />
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '600', color: '#334155', cursor: 'pointer', padding: '6px 10px', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                          <input
                            type="checkbox"
                            checked={createBookingOnlyAvailable}
                            onChange={(e) => setCreateBookingOnlyAvailable(e.target.checked)}
                          />
                          Available Only ({availableVehicles.length})
                        </label>
                      </div>

                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '6px', maxHeight: '180px', overflowY: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                          <thead style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0 }}>
                            <tr style={{ color: '#475569', fontWeight: '700' }}>
                              <th style={{ padding: '6px 8px', width: '34px', textAlign: 'center' }}>Pick</th>
                              <th style={{ padding: '6px 8px' }}>EV Code</th>
                              <th style={{ padding: '6px 8px' }}>Location</th>
                              <th style={{ padding: '6px 8px' }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredEvListForCreate.map(v => {
                              const isSelected = createBookingForm.vehicle_id === v.id;
                              const isAssigned = Boolean(v.renter);
                              return (
                                <tr
                                  key={v.id}
                                  onClick={() => setCreateBookingForm(prev => ({
                                    ...prev,
                                    vehicle_id: v.id,
                                    initial_swaps: getVehicleSwapCount(v.id)
                                  }))}
                                  style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', background: isSelected ? '#ecfdf5' : 'transparent' }}
                                >
                                  <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                                    <input
                                      type="radio"
                                      name="direct_assign_ev"
                                      checked={isSelected}
                                      onChange={() => setCreateBookingForm(prev => ({
                                        ...prev,
                                        vehicle_id: v.id,
                                        initial_swaps: getVehicleSwapCount(v.id)
                                      }))}
                                    />
                                  </td>
                                  <td style={{ padding: '6px 8px', fontWeight: '700', color: '#047857' }}>{getVehicleCode(v)}</td>
                                  <td style={{ padding: '6px 8px', color: '#475569' }}>📍 {v.location || 'Stand'}</td>
                                  <td style={{ padding: '6px 8px' }}>
                                    <span style={{ fontSize: '10.5px', fontWeight: '700', padding: '2px 6px', borderRadius: '4px', background: isAssigned ? '#fef3c7' : '#dcfce7', color: isAssigned ? '#b45309' : '#15803d' }}>
                                      {isAssigned ? `ASSIGNED (${v.renter})` : 'AVAILABLE'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                            {filteredEvListForCreate.length === 0 && (
                              <tr>
                                <td colSpan="4" style={{ padding: '16px', textAlign: 'center', color: '#94a3b8' }}>
                                  No EVs matched. Uncheck "Available Only" to view all EVs.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      {createBookingForm.vehicle_id && (
                        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '6px', padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ fontSize: '12px', color: '#166534', fontWeight: '600' }}>
                            🔋 Swaps Done This Month ({getMonthDisplayName()}):
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="200"
                            value={createBookingForm.initial_swaps ?? 0}
                            onChange={(e) => setCreateBookingForm(prev => ({ ...prev, initial_swaps: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                            style={{ width: '72px', padding: '5px 8px', borderRadius: '6px', border: '1px solid #86efac', fontWeight: '700', fontSize: '13px', textAlign: 'center', color: '#15803d', background: '#ffffff' }}
                          />
                        </div>
                      )}

                      <div className="mgmt-form-grid-2" style={{ gap: '10px', marginTop: '4px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '11.5px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                            Advance Booking Amount (₹)
                          </label>
                          <input
                            type="number"
                            min="0"
                            placeholder="e.g. 1500 (optional)"
                            value={createBookingForm.advance_booking_amount || ''}
                            onChange={(e) => setCreateBookingForm(prev => ({ ...prev, advance_booking_amount: e.target.value }))}
                            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '11.5px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                            Cycle Duration (Days)
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="365"
                            placeholder="e.g. 4, 5, 7, 14"
                            value={createBookingForm.cycle_days ?? '7'}
                            onChange={(e) => setCreateBookingForm(prev => ({ ...prev, cycle_days: e.target.value }))}
                            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', background: 'white', boxSizing: 'border-box' }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SECTION 3: PAYMENT COLLECTION */}
                  <div>
                    {renderPaymentRowsBuilder(createBookingPaymentRows, setCreateBookingPaymentRows, pkg)}

                    {/* Package Payment Distribution Breakdown */}
                    {(() => {
                      const allocatedDeposit = Math.min(targetDeposit, totalPaid);
                      const allocatedCycle = Math.max(0, totalPaid - targetDeposit);

                      return (
                        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                            <div style={{ fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <ShieldCheck size={14} color="#00a66c" /> Package Payment Distribution
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              Package: ₹{targetDeposit.toLocaleString('en-IN')} Deposit + ₹{planPrice.toLocaleString('en-IN')} Cycle Rent
                            </div>
                          </div>

                          <div className="mgmt-form-grid-2" style={{ gap: '8px' }}>
                            {/* Security Deposit Allocation */}
                            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#00a66c' }}>🛡️ Security Deposit</span>
                                <span style={{ fontSize: '11px', color: '#64748b' }}>Target: ₹{targetDeposit.toLocaleString('en-IN')}</span>
                              </div>
                              <div style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a', margin: '4px 0 2px 0' }}>
                                ₹{allocatedDeposit.toLocaleString('en-IN')}
                              </div>
                              <div style={{ fontSize: '11px', color: allocatedDeposit >= targetDeposit ? '#16a34a' : '#d97706' }}>
                                {allocatedDeposit >= targetDeposit ? '✓ Full Deposit Covered' : `₹${(targetDeposit - allocatedDeposit).toLocaleString('en-IN')} remaining due`}
                              </div>
                              <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                                * Stored in rider's security deposit account
                              </div>
                            </div>

                            {/* 1st Cycle Pass Allocation */}
                            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#0284c7' }}>⚡ 1st Cycle Rental</span>
                                <span style={{ fontSize: '11px', color: '#64748b' }}>Target: ₹{planPrice.toLocaleString('en-IN')}</span>
                              </div>
                              <div style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a', margin: '4px 0 2px 0' }}>
                                ₹{allocatedCycle.toLocaleString('en-IN')}
                              </div>
                              <div style={{ fontSize: '11px', color: allocatedCycle >= planPrice ? '#16a34a' : '#d97706' }}>
                                {allocatedCycle >= planPrice ? '✓ 1st Cycle Pass Cleared' : `₹${(planPrice - allocatedCycle).toLocaleString('en-IN')} due at handover`}
                              </div>
                              <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                                * Activates initial rental cycle
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* SECTION 4: NOTES */}
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#475569', marginBottom: '4px' }}>
                      Notes / Remarks
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Booking taken by stand manager"
                      value={createBookingForm.remarks}
                      onChange={(e) => setCreateBookingForm(prev => ({ ...prev, remarks: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                </div>

                {/* Sticky Footer */}
                <div style={{ borderTop: '1px solid #e2e8f0', background: '#f8fafc', padding: '14px 20px', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setCreateBookingModalOpen(false)}
                    style={{ padding: '8px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontWeight: '600', fontSize: '13px', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCreateBooking}
                    style={{ padding: '8px 20px', borderRadius: '6px', border: 'none', background: isDirectMode ? '#059669' : '#0284c7', color: '#ffffff', fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: isDirectMode ? '0 2px 4px rgba(5, 150, 105, 0.25)' : '0 2px 4px rgba(2, 132, 199, 0.2)' }}
                  >
                    <CalendarCheck size={16} />
                    {submittingCreateBooking
                      ? 'Saving...'
                      : (isDirectMode ? 'Confirm Direct Assign & Handover Invoice' : 'Create Pre-Booking & Receipt')}
                  </button>
                </div>

              </form>
            </div>
          </div>
        );
      })()}

      {/* ============================================================ */}
      {/* MODAL: PAYMENT SUCCESS RECEIPT */}
      {/* ============================================================ */}
      {paymentSuccessReceipt && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: '16px' }}>
          <div style={{ background: 'white', width: '100%', maxWidth: '400px', borderRadius: '10px', padding: '24px', textAlign: 'center' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px auto' }}>
              <CheckCircle size={24} />
            </div>

            <h3 style={{ margin: '0 0 4px 0', fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
              {paymentSuccessReceipt.amount > 0 ? 'Payment Recorded' : 'Weekly Cycle Updated'}
            </h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '13px', color: '#64748b' }}>
              {paymentSuccessReceipt.amount > 0
                ? `₹${paymentSuccessReceipt.amount.toLocaleString('en-IN')} received from ${paymentSuccessReceipt.riderName}.`
                : `Schedule aligned for ${paymentSuccessReceipt.riderName} (Next Due: ${new Date(paymentSuccessReceipt.nextDueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}).`}
            </p>
            {paymentSuccessReceipt.autoApprovedCount > 0 && (
              <div style={{ background: '#dcfce7', color: '#15803d', fontSize: '12px', fontWeight: '700', padding: '6px 10px', borderRadius: '6px', marginBottom: '12px' }}>
                ✓ {paymentSuccessReceipt.autoApprovedCount} uploaded proof(s) auto-approved in Admin Panel
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                onClick={() => {
                  const phone = (paymentSuccessReceipt.phone || '').replace(/\D/g, '').slice(-10);
                  const dateFormatted = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
                  const nextDueFormatted = new Date(paymentSuccessReceipt.nextDueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
                  const text = encodeURIComponent(`*LT EV Payment Receipt*
Date: ${dateFormatted}
Rider: ${paymentSuccessReceipt.riderName}
Vehicle: ${paymentSuccessReceipt.vehicleId}
Amount: ₹${paymentSuccessReceipt.amount} (${paymentSuccessReceipt.mode})
Next Due: ${nextDueFormatted}
Helpline: +91 78705 7249`);
                  if (phone) window.open(`https://wa.me/91${phone}?text=${text}`, '_blank');
                  else window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
                }}
                style={{ width: '100%', padding: '9px', borderRadius: '6px', background: '#25D366', color: 'white', border: 'none', fontWeight: '600', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <Send size={14} /> Send WhatsApp Receipt
              </button>

              <button
                onClick={() => setPaymentSuccessReceipt(null)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', background: '#f1f5f9', color: '#475569', border: 'none', fontSize: '12px', cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: UPDATE SERVICE PAYMENT & SETTLEMENT */}
      {/* ============================================================ */}
      {paymentModalOpen && selectedServiceForPayment && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: '16px' }}>
          <div style={{ background: 'white', width: '100%', maxWidth: '460px', borderRadius: '14px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
            
            {/* Modal Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '800', color: '#0f172a' }}>
                  Update Service Payment
                </h3>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                  Job Card #{selectedServiceForPayment.id} • EV {getVehicleCode(selectedServiceForPayment.vehicle_id)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSubmitPaymentUpdate} style={{ padding: '20px' }}>
              {/* Bill Details Summary Card */}
              <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: '#0369a1', fontWeight: '700', textTransform: 'uppercase' }}>Total Bill Amount</div>
                    <div style={{ fontSize: '20px', fontWeight: '900', color: '#0369a1' }}>
                      ₹{parseFloat(selectedServiceForPayment.cost || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '12px', color: '#334155' }}>
                    <div>Rider: <strong>{selectedServiceForPayment.user_name || 'Fleet'}</strong></div>
                    <div>Service: <strong>{selectedServiceForPayment.service_type || 'General'}</strong></div>
                  </div>
                </div>
              </div>

              {/* Payment Status Option */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Payment Status
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setPaymentUpdateForm(prev => ({ ...prev, payment_status: 'paid' }))}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: paymentUpdateForm.payment_status === 'paid' ? '2px solid #16a34a' : '1px solid #cbd5e1',
                      background: paymentUpdateForm.payment_status === 'paid' ? '#f0fdf4' : 'white',
                      color: paymentUpdateForm.payment_status === 'paid' ? '#166534' : '#64748b',
                      fontWeight: '700',
                      fontSize: '12px',
                      cursor: 'pointer'
                    }}
                  >
                    ✓ Paid & Settled
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentUpdateForm(prev => ({ ...prev, payment_status: 'pending' }))}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: paymentUpdateForm.payment_status === 'pending' ? '2px solid #ea580c' : '1px solid #cbd5e1',
                      background: paymentUpdateForm.payment_status === 'pending' ? '#fff7ed' : 'white',
                      color: paymentUpdateForm.payment_status === 'pending' ? '#c2410c' : '#64748b',
                      fontWeight: '700',
                      fontSize: '12px',
                      cursor: 'pointer'
                    }}
                  >
                    ⚠️ Payment Pending / Due
                  </button>
                </div>
              </div>

              {/* Payment Method / Mode */}
              {paymentUpdateForm.payment_status === 'paid' && (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                      Payment Method
                    </label>
                    <select
                      value={paymentUpdateForm.payment_mode}
                      onChange={(e) => setPaymentUpdateForm(prev => ({ ...prev, payment_mode: e.target.value }))}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box', fontWeight: '600' }}
                    >
                      <option value="cash">💵 Cash Payment (Collected at Stand)</option>
                      <option value="upi">📱 UPI / Online (GPay / PhonePe / Paytm / Bank)</option>
                      <option value="deposit">🛡️ Deduct from Rider Security Deposit</option>
                      <option value="company">🏢 Company Fleet Expense</option>
                    </select>
                  </div>

                  {/* Payment Date & Time */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                      Payment Received Date & Time
                    </label>
                    <input
                      type="datetime-local"
                      value={paymentUpdateForm.paid_at}
                      onChange={(e) => setPaymentUpdateForm(prev => ({ ...prev, paid_at: e.target.value }))}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </>
              )}

              {/* Remarks / UTR Reference */}
              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Payment Reference / Remarks (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. UTR #123456789 or Cash received by Manoj"
                  value={paymentUpdateForm.payment_remarks}
                  onChange={(e) => setPaymentUpdateForm(prev => ({ ...prev, payment_remarks: e.target.value }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              {/* Modal Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: 'white', color: '#64748b', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPaymentUpdate}
                  style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#0284c7', color: 'white', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {submittingPaymentUpdate ? 'Saving...' : 'Save & Update Invoice'}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* DIRECT ADD PRODUCT / SPARE PART MODAL */}
      {/* ============================================================ */}
      {addProductModalOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 130,
          padding: '16px'
        }}>
          <div style={{
            background: 'white',
            width: '100%',
            maxWidth: '520px',
            maxHeight: '90vh',
            borderRadius: '16px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            overflowY: 'auto',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Package size={18} color="#0284c7" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#0f172a' }}>
                    Add Product / Spare Part
                  </h3>
                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '1px' }}>
                    Directly add a component to LocalToto parts catalog & inventory
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddProductModalOpen(false)}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Mode Tabs: Catalog Item vs One-Off Item */}
            <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', background: '#ffffff', padding: '0 20px' }}>
              <button
                type="button"
                onClick={() => setProductModalTab('catalog')}
                style={{
                  padding: '10px 14px',
                  border: 'none',
                  borderBottom: productModalTab === 'catalog' ? '2.5px solid #0284c7' : '2.5px solid transparent',
                  background: 'none',
                  fontSize: '12px',
                  fontWeight: productModalTab === 'catalog' ? '700' : '500',
                  color: productModalTab === 'catalog' ? '#0284c7' : '#64748b',
                  cursor: 'pointer'
                }}
              >
                📦 Save to Catalog & Inventory
              </button>
              <button
                type="button"
                onClick={() => setProductModalTab('adhoc')}
                style={{
                  padding: '10px 14px',
                  border: 'none',
                  borderBottom: productModalTab === 'adhoc' ? '2.5px solid #0284c7' : '2.5px solid transparent',
                  background: 'none',
                  fontSize: '12px',
                  fontWeight: productModalTab === 'adhoc' ? '700' : '500',
                  color: productModalTab === 'adhoc' ? '#0284c7' : '#64748b',
                  cursor: 'pointer'
                }}
              >
                ⚡ Quick Ad-Hoc Item (This Bill Only)
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={productModalTab === 'catalog' ? handleSaveProductDirectly : handleAddAdhocProductToBill} style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              
              {/* Product Name */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                  Product / Spare Part Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Front Disc Brake Pad, 90/100-10 Tyre Tube, LED Headlight"
                  value={productForm.name}
                  onChange={(e) => setProductForm(prev => ({ ...prev, name: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '13px',
                    fontWeight: '600',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {productModalTab === 'catalog' && (
                <>
                  {/* Category & SKU */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                        Category
                      </label>
                      <select
                        value={productForm.category}
                        onChange={(e) => setProductForm(prev => ({ ...prev, category: e.target.value }))}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          fontSize: '12px',
                          background: '#f8fafc',
                          boxSizing: 'border-box'
                        }}
                      >
                        <option value="Brakes & Cables">Brakes & Cables</option>
                        <option value="Tyres & Wheels">Tyres & Wheels</option>
                        <option value="Electrical & Lights">Electrical & Lights</option>
                        <option value="Battery & Charger">Battery & Charger</option>
                        <option value="Body & Fiber Guards">Body & Fiber Guards</option>
                        <option value="Motor & Suspension">Motor & Suspension</option>
                        <option value="General & Consumables">General & Consumables</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                        Part / SKU Code
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. PRT-5012"
                        value={productForm.part_number}
                        onChange={(e) => setProductForm(prev => ({ ...prev, part_number: e.target.value }))}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          fontSize: '12px',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Pricing & Stock */}
              <div style={{ display: 'grid', gridTemplateColumns: productModalTab === 'catalog' ? '1fr 1fr 1fr' : '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                    Selling Price / MRP (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="1"
                    placeholder="e.g. 350"
                    value={productForm.mrp}
                    onChange={(e) => setProductForm(prev => ({ ...prev, mrp: e.target.value, price: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1.5px solid #0284c7',
                      fontSize: '13px',
                      fontWeight: '700',
                      color: '#0369a1',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                {productModalTab === 'catalog' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                      Purchase Cost (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Optional"
                      value={productForm.price}
                      onChange={(e) => setProductForm(prev => ({ ...prev, price: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '13px',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                )}

                {productModalTab === 'catalog' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                      Initial Stock Qty
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="50"
                      value={productForm.stock_quantity}
                      onChange={(e) => setProductForm(prev => ({ ...prev, stock_quantity: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '13px',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Product Image (Upload or URL) */}
              {productModalTab === 'catalog' && (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                    Product Photo (Optional)
                  </label>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {productForm.image_url ? (
                      <div style={{ position: 'relative', width: '48px', height: '48px', borderRadius: '8px', overflow: 'hidden', border: '1.5px solid #0284c7', flexShrink: 0 }}>
                        <img
                          src={productForm.image_url.startsWith('http') || productForm.image_url.startsWith('/') ? productForm.image_url : `/${productForm.image_url}`}
                          alt="Product"
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <button
                          type="button"
                          onClick={() => setProductForm(prev => ({ ...prev, image_url: '' }))}
                          style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,0.6)', border: 'none', color: 'white', borderRadius: '50%', width: '16px', height: '16px', fontSize: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <div style={{ width: '48px', height: '48px', borderRadius: '8px', background: '#f1f5f9', border: '1px dashed #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <ImageIcon size={20} color="#94a3b8" />
                      </div>
                    )}

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        padding: '6px 12px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: '600',
                        color: '#475569',
                        cursor: uploadingProductImage ? 'not-allowed' : 'pointer',
                        width: 'fit-content'
                      }}>
                        <Upload size={12} />
                        <span>{uploadingProductImage ? 'Uploading image...' : 'Upload Image File'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={handleProductImageUpload}
                          disabled={uploadingProductImage}
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Or paste image URL (e.g. https://...)..."
                        value={productForm.image_url}
                        onChange={(e) => setProductForm(prev => ({ ...prev, image_url: e.target.value }))}
                        style={{ width: '100%', padding: '5px 8px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '11px', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Description / Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                  Description / Specifications (Optional)
                </label>
                <textarea
                  rows="2"
                  placeholder="e.g. Compatible with LocalToto EV 2.0 and Gen1 scooters."
                  value={productForm.description}
                  onChange={(e) => setProductForm(prev => ({ ...prev, description: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Checkbox: Also add to active service bill */}
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <input
                  type="checkbox"
                  id="also_add_to_bill"
                  checked={productForm.also_add_to_bill}
                  onChange={(e) => setProductForm(prev => ({ ...prev, also_add_to_bill: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: '#16a34a', cursor: 'pointer' }}
                />
                <label htmlFor="also_add_to_bill" style={{ fontSize: '12px', fontWeight: '700', color: '#166534', cursor: 'pointer', margin: 0 }}>
                  Add this product to the current service bill right now
                  <div style={{ fontSize: '11px', fontWeight: '400', color: '#15803d' }}>
                    The bill cost will automatically recalculate with this product's price (₹{parseFloat(productForm.mrp || 0)}).
                  </div>
                </label>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setAddProductModalOpen(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: 'white',
                    color: '#64748b',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#0284c7',
                    color: 'white',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: savingProduct ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 6px rgba(2, 132, 199, 0.3)'
                  }}
                >
                  <Plus size={14} />
                  <span>{savingProduct ? 'Saving Product...' : (productModalTab === 'catalog' ? 'Save & Add Product' : 'Add to Bill')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: RIDER PAYMENT PROOF PREVIEW LIGHTBOX */}
      {/* ============================================================ */}
      {rentProofLightbox.open && rentProofLightbox.proof && (() => {
        const p = rentProofLightbox.proof;
        const r = rentProofLightbox.rental;
        const imgSrc = p.proof_image
          ? (p.proof_image.startsWith('http') ? p.proof_image : `${API_BASE}${p.proof_image}`)
          : null;

        return (
          <div
            onClick={() => setRentProofLightbox({ open: false, proof: null, rental: null })}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.86)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 140,
              padding: '16px'
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: '#0f172a',
                borderRadius: '16px',
                border: '1px solid #334155',
                maxWidth: '92vw',
                width: '540px',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 25px 50px -12px rgba(0,0,0,0.6)'
              }}
            >
              <div style={{ padding: '14px 18px', background: '#1e293b', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: '800', color: 'white' }}>
                    Rider Payment Proof #{p.id}
                  </div>
                  <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                    {r?.user_name || 'Rider'} • <strong style={{ color: '#4ade80' }}>₹{parseFloat(p.amount || 0).toLocaleString('en-IN')}</strong> • {new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRentProofLightbox({ open: false, proof: null, rental: null })}
                  style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', width: '32px', height: '32px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ padding: '14px 18px', background: '#020617', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '100%', background: '#1e293b', padding: '10px 12px', borderRadius: '8px', fontSize: '12px', color: '#e2e8f0', fontFamily: 'monospace', wordBreak: 'break-word' }}>
                  {p.utr || 'No UTR text attached'}
                </div>

                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={`Payment Proof #${p.id}`}
                    style={{ maxWidth: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: '8px', border: '1px solid #334155' }}
                  />
                ) : (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: '#94a3b8', fontSize: '13px', border: '1px dashed #334155', borderRadius: '10px', width: '100%', boxSizing: 'border-box' }}>
                    No screenshot image attached — UTR / manual reference only.
                  </div>
                )}
              </div>

              <div style={{ padding: '12px 18px', background: '#1e293b', borderTop: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {imgSrc ? (
                  <a
                    href={imgSrc}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#38bdf8', fontSize: '12px', fontWeight: '700', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <ExternalLink size={13} /> Open Full Image
                  </a>
                ) : <span />}

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setRentProofLightbox({ open: false, proof: null, rental: null })}
                    style={{ padding: '8px 14px', borderRadius: '7px', border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                  >
                    Close
                  </button>
                  {r && (
                    <button
                      type="button"
                      onClick={() => {
                        setRentProofLightbox({ open: false, proof: null, rental: null });
                        handleOpenRentPaymentModal(r, 'proof');
                      }}
                      style={{ padding: '8px 14px', borderRadius: '7px', border: 'none', background: '#059669', color: 'white', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      Collect & Auto-Approve ₹{Math.round(parseFloat(p.amount || 0)).toLocaleString('en-IN')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
