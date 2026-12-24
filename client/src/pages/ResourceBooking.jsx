import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { employeeLabel, fetchDepartments, fetchEmployees } from '../services/lookups';
import { humanize } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import Drawer from '../components/Drawer';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import { Clock, Plus, Search, MapPin, Users, Info, AlertCircle, Copy, X, ChevronLeft, ChevronRight, Laptop, Car, Monitor, DoorOpen } from 'lucide-react';

export const ResourceBooking = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'ASSET_MANAGER';
  const isEmployee = user?.role === 'EMPLOYEE';

  // Search & Filter state
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [searchParams] = useSearchParams();
  const [activeResource, setActiveResource] = useState(null);

  // Calendar state
  const [calendarView, setCalendarView] = useState('week'); // day, week, month
  const [currentDate, setCurrentDate] = useState(new Date());

  // Form Drawer state
  const [isBookDrawerOpen, setIsBookDrawerOpen] = useState(false);
  const [isResourceDrawerOpen, setIsResourceDrawerOpen] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  // Overlap conflict warnings
  const [conflictError, setConflictError] = useState(null);

  // Form states
  // 1. Resource Form
  const [resourceForm, setResourceForm] = useState({
    name: '',
    category: 'Meeting Rooms',
    description: '',
    departmentId: '',
    location: '',
    capacity: '',
    bookable: true,
    status: 'ACTIVE',
  });

  // 2. Booking Form
  const [bookingForm, setBookingForm] = useState({
    resourceId: '',
    employeeId: user?.uuid || '',
    departmentId: user?.departmentId || '',
    title: '',
    purpose: '',
    startDate: '',
    startTime: '09:00',
    endDate: '',
    endTime: '10:00',
    notes: '',
  });

  // Fetch Departments
  const { data: departments } = useQuery({
    queryKey: ['lookup', 'departments'],
    queryFn: fetchDepartments,
  });

  // Fetch Active Employees
  const { data: employees } = useQuery({
    queryKey: ['lookup', 'employees', 'bookable', user?.departmentId],
    queryFn: () => fetchEmployees(user?.role === 'DEPARTMENT_HEAD' ? { departmentId: user.departmentId } : undefined),
  });

  // Fetch Resources
  const { data: resourcesData, isLoading: isResourcesLoading } = useQuery({
    queryKey: ['resources', search, categoryFilter, locationFilter],
    queryFn: async () => {
      const params = { limit: 100, search, category: categoryFilter, location: locationFilter };
      const res = await api.get('/api/resources', { params });
      return res.data.data;
    },
  });

  // Fetch Bookings
  const { data: bookingsData, isLoading: isBookingsLoading } = useQuery({
    queryKey: ['bookings', activeResource?.id],
    queryFn: async () => {
      const params = { limit: 200, sortBy: 'startDateTime', order: 'desc' };
      if (activeResource) {
        params.resourceId = activeResource.id;
      }
      const res = await api.get('/api/bookings', { params });
      return res.data.data;
    },
  });

  // Set first resource as active by default
  useEffect(() => {
    if (resourcesData && resourcesData.length > 0 && !activeResource) {
      setActiveResource(resourcesData.find((r) => r.id === searchParams.get('resource')) ?? resourcesData[0]);
    }
  }, [resourcesData, activeResource]);

  // Mutations
  const createResourceMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/api/resources', payload);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Resource registered successfully!', 'success');
      queryClient.invalidateQueries({ queryKey: ['resources'] });
      setIsResourceDrawerOpen(false);
      resetResourceForm();
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to create resource', 'error');
    },
  });

  const createBookingMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/api/bookings', payload);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Booking created successfully!', 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsBookDrawerOpen(false);
      resetBookingForm();
    },
    onError: (err) => {
      if (err.response?.status === 409) {
        const conflict = err.response?.data?.errors?.[0];
        setConflictError(conflict ?? null);
        if (!conflict) addToast(err.response.data.message, 'error');
      } else {
        addToast(err.response?.data?.message || 'Failed to reserve resource', 'error');
      }
    },
  });

  const cancelBookingMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.patch(`/api/bookings/${id}/cancel`);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Booking cancelled successfully', 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to cancel booking', 'error');
    },
  });

  const duplicateBookingMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/api/bookings', payload);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Booking duplicated successfully!', 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to duplicate booking', 'error');
    },
  });

  // Form Reset Helpers
  const resetResourceForm = () => {
    setResourceForm({
      name: '',
      category: 'Meeting Rooms',
      description: '',
      departmentId: '',
      location: '',
      capacity: '',
      bookable: true,
      status: 'ACTIVE',
    });
  };

  const resetBookingForm = () => {
    setBookingForm({
      resourceId: activeResource?.id || '',
      employeeId: user?.uuid || '',
      departmentId: user?.departmentId || '',
      title: '',
      purpose: '',
      startDate: new Date().toLocaleDateString('en-CA'),
      startTime: '09:00',
      endDate: new Date().toLocaleDateString('en-CA'),
      endTime: '10:00',
      notes: '',
    });
    setConflictError(null);
  };

  // Sync Booking resourceId with activeResource
  useEffect(() => {
    if (activeResource) {
      setBookingForm(prev => ({ ...prev, resourceId: activeResource.id }));
    }
  }, [activeResource]);

  const handleBookingSubmit = (e) => {
    e.preventDefault();
    setConflictError(null);

    const startDateTime = new Date(`${bookingForm.startDate}T${bookingForm.startTime}:00`).toISOString();
    const endDateTime = new Date(`${bookingForm.endDate}T${bookingForm.endTime}:00`).toISOString();

    const payload = {
      resourceId: bookingForm.resourceId,
      employeeId: bookingForm.employeeId,
      departmentId: bookingForm.departmentId,
      title: bookingForm.title,
      purpose: bookingForm.purpose,
      startDateTime,
      endDateTime,
      notes: bookingForm.notes,
    };

    createBookingMutation.mutate(payload);
  };

  const handleResourceSubmit = (e) => {
    e.preventDefault();
    if (!resourceForm.name || !resourceForm.category) {
      addToast('Please fill in name and category', 'error');
      return;
    }
    const payload = {
      ...resourceForm,
      capacity: resourceForm.capacity ? parseInt(resourceForm.capacity) : null,
    };
    createResourceMutation.mutate(payload);
  };

  // Sync department when employee holder changes in reservation
  useEffect(() => {
    if (bookingForm.employeeId && employees) {
      const emp = employees.find(e => e.uuid === bookingForm.employeeId);
      if (emp?.departmentId) {
        setBookingForm(prev => ({ ...prev, departmentId: emp.departmentId }));
      }
    }
  }, [bookingForm.employeeId, employees]);

  const applySuggestedSlot = () => {
    if (!conflictError) return;
    const startObj = new Date(conflictError.suggestedStart);
    const endObj = new Date(conflictError.suggestedEnd);

    // format to YYYY-MM-DD
    const pad = (n) => String(n).padStart(2, '0');
    const startD = `${startObj.getFullYear()}-${pad(startObj.getMonth()+1)}-${pad(startObj.getDate())}`;
    const startT = `${pad(startObj.getHours())}:${pad(startObj.getMinutes())}`;
    const endD = `${endObj.getFullYear()}-${pad(endObj.getMonth()+1)}-${pad(endObj.getDate())}`;
    const endT = `${pad(endObj.getHours())}:${pad(endObj.getMinutes())}`;

    setBookingForm(prev => ({
      ...prev,
      startDate: startD,
      startTime: startT,
      endDate: endD,
      endTime: endT,
    }));
    setConflictError(null);
    addToast('Suggested slot values applied. Please click book again.', 'info');
  };

  const getCategoryIcon = (category) => {
    switch (category) {
      case 'Meeting Rooms':
      case 'Conference Rooms':
        return DoorOpen;
      case 'Vehicles':
        return Car;
      case 'Shared Laptops':
        return Laptop;
      case 'Projectors':
      case 'Shared Equipment':
      default:
        return Monitor;
    }
  };

  // A booking uses the person's own department. Managers choose one only for people who have none.
  const needsDepartment = isAdminOrManager && Boolean(employees) &&
    !employees.find((e) => e.uuid === bookingForm.employeeId)?.departmentId;

  // Date manipulation helpers
  const getDaysInMonth = (date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    return new Date(year, month + 1, 0).getDate();
  };

  const getDaysArray = () => {
    if (calendarView === 'day') {
      return [new Date(currentDate)];
    }
    if (calendarView === 'week') {
      const startOfWeek = new Date(currentDate);
      const day = startOfWeek.getDay();
      const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
      startOfWeek.setDate(diff);

      const days = [];
      for (let i = 0; i < 7; i++) {
        const nextDay = new Date(startOfWeek);
        nextDay.setDate(startOfWeek.getDate() + i);
        days.push(nextDay);
      }
      return days;
    }
    // Month view
    const daysInMonth = getDaysInMonth(currentDate);
    const days = [];
    for (let i = 1; i <= daysInMonth; i++) {
      days.push(new Date(currentDate.getFullYear(), currentDate.getMonth(), i));
    }
    return days;
  };

  const changeDate = (direction) => {
    const newDate = new Date(currentDate);
    if (calendarView === 'day') {
      newDate.setDate(currentDate.getDate() + direction);
    } else if (calendarView === 'week') {
      newDate.setDate(currentDate.getDate() + (direction * 7));
    } else {
      newDate.setMonth(currentDate.getMonth() + direction);
    }
    setCurrentDate(newDate);
  };

  // Everyone sees when a resource is taken. Titles and names come only with bookings the user may read.
  const days = getDaysArray();
  const rangeStart = new Date(days[0]);
  rangeStart.setHours(0, 0, 0, 0);
  const rangeEnd = new Date(days[days.length - 1]);
  rangeEnd.setHours(24, 0, 0, 0);

  const { data: busySlots } = useQuery({
    queryKey: ['bookings', 'availability', activeResource?.id, rangeStart.toISOString(), rangeEnd.toISOString()],
    queryFn: async () => {
      const params = { resourceId: activeResource.id, start: rangeStart.toISOString(), end: rangeEnd.toISOString() };
      return (await api.get('/api/bookings/availability', { params })).data.data;
    },
    enabled: Boolean(activeResource),
  });

  const readable = bookingsData || [];
  const readableIds = new Set(readable.map((b) => b.id));
  const calendarEntries = [
    ...readable.filter((b) => b.status !== 'CANCELLED'),
    ...(busySlots || []).filter((slot) => !readableIds.has(slot.id)).map((slot) => ({ ...slot, isPrivate: true })),
  ].sort((a, b) => new Date(a.startDateTime) - new Date(b.startDateTime));

  const getBookingsForDate = (date) => {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date);
    dayEnd.setHours(24, 0, 0, 0);
    return calendarEntries.filter((b) => new Date(b.startDateTime) < dayEnd && new Date(b.endDateTime) > dayStart);
  };

  const canManage = (booking) =>
    isAdminOrManager || booking.employeeId === user?.uuid || booking.createdBy === user?.uuid;

  return (
    <DashboardLayout
      title="Bookings"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Bookings' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left column: What you can book */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-surface border border-line rounded-card p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-medium text-sm text-fg">What you can book</h2>
              {isAdminOrManager && (
                <button
                  onClick={() => { resetResourceForm(); setIsResourceDrawerOpen(true); }}
                  className="p-1.5 bg-primary text-white rounded-lg hover:bg-primary-hover transition-colors shadow"
                  title="Add new shared resource"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Filter controls */}
            <div className="space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted" />
                <input
                  type="text"
                  placeholder="Search resources..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-line rounded-lg text-xs bg-canvas focus-ring"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="All Categories"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-lg text-xs focus-ring font-semibold text-fg bg-surface"
                >
                  <option value="">All Categories</option>
                  <option value="Meeting Rooms">Meeting Rooms</option>
                  <option value="Conference Rooms">Conference Rooms</option>
                  <option value="Vehicles">Vehicles</option>
                  <option value="Projectors">Projectors</option>
                  <option value="Shared Laptops">Shared Laptops</option>
                  <option value="Shared Equipment">Shared Equipment</option>
                </select>

                <input
                  type="text"
                  placeholder="Location..."
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-lg text-xs focus-ring bg-surface"
                />
              </div>
            </div>
          </div>

          {/* Resource list container */}
          <div className="bg-surface border border-line rounded-card shadow-sm overflow-hidden divide-y divide-line max-h-[500px] overflow-y-auto">
            {isResourcesLoading ? (
              <div className="p-6 text-center text-xs text-muted">Loading resources...</div>
            ) : resourcesData?.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted italic">No resources found matching filter criteria.</div>
            ) : (
              resourcesData?.map((res) => {
                const Icon = getCategoryIcon(res.category);
                const isActive = activeResource?.id === res.id;
                return (
                  <div
                    key={res.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isActive}
                    onClick={() => setActiveResource(res)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveResource(res); } }}
                    className={`p-4 flex gap-3 cursor-pointer transition-colors ${
                      isActive ? 'bg-primary-light border-l-4 border-primary' : 'hover:bg-canvas/50'
                    }`}
                  >
                    <div className={`p-2.5 rounded-lg border ${
                      isActive ? 'bg-surface border-primary/20 text-primary' : 'bg-canvas border-line text-muted'
                    }`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-xs text-fg truncate">{res.name}</span>
                        <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                          res.status === 'ACTIVE' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
                        }`}>
                          {humanize(res.status)}
                        </span>
                      </div>
                      <span className="text-xs text-muted block mt-0.5 truncate">{res.category}</span>
                      <div className="flex items-center gap-3 mt-2 text-xs text-muted font-semibold">
                        <span className="flex items-center gap-1"><MapPin className="w-3 h-3 text-primary" /> {res.location || 'No location'}</span>
                        {res.capacity && <span className="flex items-center gap-1"><Users className="w-3 h-3 text-warning" /> Max: {res.capacity}</span>}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right column: Scheduler & Booking Timeline */}
        <div className="lg:col-span-8 space-y-4">
          
          {/* Active Resource Details Header card */}
          {activeResource && (
            <div className="bg-surface border border-line rounded-card p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-medium text-primary bg-primary-light/50 px-2 py-0.5 rounded border border-primary/20">
                  {activeResource.category}
                </span>
                <h1 className="text-base font-semibold text-fg">{activeResource.name}</h1>
                {activeResource.asset && <Link to={`/assets/${activeResource.asset.id}`} className="asset-tag mt-1">{activeResource.asset.assetTag}</Link>}
                {activeResource.unavailableReason && <p role="status" className="mt-1 text-sm text-warning">{activeResource.unavailableReason}.</p>}
                <p className="text-xs text-muted font-semibold flex items-center gap-3">
                  <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-primary" /> {activeResource.location || 'Physical location not specified'}</span>
                  {activeResource.capacity && <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5 text-warning" /> Capacity: up to {activeResource.capacity} persons</span>}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => { resetBookingForm(); setIsBookDrawerOpen(true); }}
                  disabled={!activeResource.bookable || activeResource.status !== 'ACTIVE' || Boolean(activeResource.unavailableReason)}
                  className="px-4 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center gap-2 shadow transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" />
                  Reserve Slot
                </button>
              </div>
            </div>
          )}

          {/* Calendar Controller & Scheduler container */}
          <div className="bg-surface border border-line rounded-card p-6 shadow-sm space-y-6">
            
            {/* View Selector controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
              <div className="flex items-center gap-1.5 bg-canvas border border-line p-1 rounded-lg">
                <button
                  onClick={() => setCalendarView('day')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                    calendarView === 'day' ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-fg'
                  }`}
                >
                  Day
                </button>
                <button
                  onClick={() => setCalendarView('week')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                    calendarView === 'week' ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-fg'
                  }`}
                >
                  Week
                </button>
                <button
                  onClick={() => setCalendarView('month')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                    calendarView === 'month' ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-fg'
                  }`}
                >
                  Month
                </button>
              </div>

              {/* Date navigation */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => changeDate(-1)}
                  aria-label="Earlier"
                  className="p-2 border border-line rounded-lg bg-surface hover:bg-sunken text-muted"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-medium text-fg min-w-[120px] text-center">
                  {calendarView === 'day' && currentDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
                  {calendarView === 'week' && `Week of ${getDaysArray()[0]?.toLocaleDateString([], { month: 'short', day: 'numeric' })}`}
                  {calendarView === 'month' && currentDate.toLocaleDateString([], { month: 'long', year: 'numeric' })}
                </span>
                <button
                  onClick={() => changeDate(1)}
                  aria-label="Later"
                  className="p-2 border border-line rounded-lg bg-surface hover:bg-sunken text-muted"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Grid Schedule representation */}
            <div className="space-y-4">
              {isBookingsLoading ? (
                <div className="py-12 text-center text-xs text-muted">Loading scheduler booking slots...</div>
              ) : (
                <div className="divide-y divide-line">
                  {getDaysArray().map((date, idx) => {
                    const dayBookings = getBookingsForDate(date);
                    const isToday = new Date().toDateString() === date.toDateString();
                    return (
                      <div key={idx} className={`py-4 flex flex-col md:flex-row gap-4 items-start ${
                        isToday ? 'bg-primary-light/10 border-r-2 border-primary/30' : ''
                      }`}>
                        <div className="w-24 text-left shrink-0">
                          <span className={`text-xs font-semibold block ${isToday ? 'text-primary' : 'text-muted'}`}>
                            {date.toLocaleDateString([], { weekday: 'short' })}
                          </span>
                          <span className={`text-xl font-semibold ${isToday ? 'text-primary' : 'text-fg'}`}>
                            {date.getDate()}
                          </span>
                        </div>

                        <div className="flex-1 w-full space-y-2">
                          {dayBookings.length === 0 ? (
                            <span className="text-xs text-muted italic block py-2">No bookings scheduled for this date.</span>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {dayBookings.map((b) => {
                                const start = new Date(b.startDateTime);
                                const end = new Date(b.endDateTime);
                                const time = { hour: '2-digit', minute: '2-digit' };
                                if (b.isPrivate) {
                                  return (
                                    <div key={b.id} className="p-3 bg-sunken border border-dashed border-line rounded-xl flex flex-col gap-1.5 text-xs text-muted">
                                      <span className="font-medium">Busy</span>
                                      <span className="flex items-center gap-1.5">
                                        <Clock className="w-3 h-3 shrink-0" />
                                        {start.toLocaleTimeString([], time)} - {end.toLocaleTimeString([], time)}
                                      </span>
                                    </div>
                                  );
                                }
                                return (
                                  <div
                                    key={b.id}
                                    onClick={() => { setSelectedBooking(b); setIsDetailsOpen(true); }}
                                    className="p-3 bg-surface border border-line hover:border-primary rounded-xl cursor-pointer shadow-sm transition-all hover:-translate-y-0.5 flex flex-col gap-1.5"
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-medium text-xs text-fg truncate">{b.title}</span>
                                      <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                                        b.status === 'UPCOMING' ? 'bg-info-soft text-info' :
                                        b.status === 'ONGOING' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
                                      }`}>
                                        {humanize(b.status)}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-xs text-muted font-semibold">
                                      <Clock className="w-3 h-3 text-primary shrink-0" />
                                      <span>
                                        {start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    </div>
                                    <span className="text-xs text-muted font-medium">Holder: {b.employee.name}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>

        </div>

      </div>

      {/* Book slot Drawer */}
      <Drawer
        isOpen={isBookDrawerOpen}
        onClose={() => { setIsBookDrawerOpen(false); resetBookingForm(); }}
        title={`Reserve ${activeResource?.name}`}
      >
        <form onSubmit={handleBookingSubmit} className="p-6 space-y-4 text-xs pb-20">
          
          {conflictError && (
            <div className="bg-danger-soft border border-danger-line rounded-xl p-4 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium text-danger">This resource is already booked.</p>
                  {conflictError.bookedBy && <p className="text-xs text-danger">
                    Booked by: <span className="font-medium">{conflictError.bookedBy}</span> ({conflictError.title})
                  </p>}
                  <p className="text-xs text-danger">
                    Time Slot: <span className="font-mono">{new Date(conflictError.start).toLocaleString()} - {new Date(conflictError.end).toLocaleString()}</span>
                  </p>
                </div>
              </div>
              <div className="border-t border-danger-line pt-2 flex items-center justify-between">
                <span className="text-xs font-medium text-danger">Next available slot: {new Date(conflictError.suggestedStart).toLocaleString()} - {new Date(conflictError.suggestedEnd).toLocaleString()}</span>
                <button
                  type="button"
                  onClick={applySuggestedSlot}
                  className="px-2.5 py-1 bg-danger text-surface rounded text-xs font-medium hover:bg-danger transition-colors"
                >
                  Use Suggestion
                </button>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="resourcebooking-1" className="block font-medium text-muted mb-1.5">Booking Title *</label>
            <input id="resourcebooking-1"
              type="text"
              required
              placeholder="e.g. Weekly Standup, Client demo, etc."
              value={bookingForm.title}
              onChange={(e) => setBookingForm(prev => ({ ...prev, title: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          <div>
            <label htmlFor="resourcebooking-2" className="block font-medium text-muted mb-1.5">Purpose *</label>
            <textarea id="resourcebooking-2"
              required
              rows="2"
              placeholder="Provide a brief explanation..."
              value={bookingForm.purpose}
              onChange={(e) => setBookingForm(prev => ({ ...prev, purpose: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          {!isEmployee ? (
            <div>
              <label htmlFor="resourcebooking-3" className="block font-medium text-muted mb-1.5">Reserve For (Employee) *</label>
              <select id="resourcebooking-3"
                value={bookingForm.employeeId}
                onChange={(e) => setBookingForm(prev => ({ ...prev, employeeId: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring text-fg font-semibold"
                required
              >
                <option value="">Select Employee</option>
                {employees?.map(emp => (
                  <option key={emp.uuid} value={emp.uuid}>
                    {employeeLabel(emp)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block font-medium text-muted mb-1.5">Booked for</label>
              <div className="w-full px-3 py-2 bg-canvas border border-line rounded-lg text-sm text-fg font-medium">
                {user?.name}
              </div>
            </div>
          )}

          {needsDepartment && (
          <div>
            <label htmlFor="resourcebooking-4" className="block font-medium text-muted mb-1.5">Department *</label>
            <select id="resourcebooking-4"
              value={bookingForm.departmentId}
              onChange={(e) => setBookingForm(prev => ({ ...prev, departmentId: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring text-fg font-semibold"
              required
            >
              <option value="">Select Department</option>
              {departments?.map(dept => (
                <option key={dept.id} value={dept.id}>{dept.name}</option>
              ))}
            </select>
          </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="resourcebooking-5" className="block font-medium text-muted mb-1.5">Start Date *</label>
              <input id="resourcebooking-5"
                type="date"
                required
                value={bookingForm.startDate}
                onChange={(e) => setBookingForm(prev => ({ ...prev, startDate: e.target.value, endDate: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              />
            </div>
            <div>
              <label htmlFor="resourcebooking-6" className="block font-medium text-muted mb-1.5">Start Time *</label>
              <input id="resourcebooking-6"
                type="time"
                required
                value={bookingForm.startTime}
                onChange={(e) => setBookingForm(prev => ({ ...prev, startTime: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="resourcebooking-7" className="block font-medium text-muted mb-1.5">End Date *</label>
              <input id="resourcebooking-7"
                type="date"
                required
                value={bookingForm.endDate}
                onChange={(e) => setBookingForm(prev => ({ ...prev, endDate: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              />
            </div>
            <div>
              <label htmlFor="resourcebooking-8" className="block font-medium text-muted mb-1.5">End Time *</label>
              <input id="resourcebooking-8"
                type="time"
                required
                value={bookingForm.endTime}
                onChange={(e) => setBookingForm(prev => ({ ...prev, endTime: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              />
            </div>
          </div>

          <div>
            <label htmlFor="resourcebooking-9" className="block font-medium text-muted mb-1.5">Notes / Additional Info</label>
            <textarea id="resourcebooking-9"
              rows="2"
              placeholder="Specify requirements, etc."
              value={bookingForm.notes}
              onChange={(e) => setBookingForm(prev => ({ ...prev, notes: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          <div className="absolute bottom-0 right-0 max-w-md w-full bg-surface border-t border-line p-4 flex gap-3 z-10 shrink-0">
            <button
              type="button"
              onClick={() => setIsBookDrawerOpen(false)}
              className="flex-1 py-2.5 border border-line text-fg hover:bg-sunken text-xs font-medium rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createBookingMutation.isPending}
              className="flex-1 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center justify-center gap-1.5"
            >
              {createBookingMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
              Confirm Reservation
            </button>
          </div>
        </form>
      </Drawer>

      {/* Resource Registration Drawer */}
      <Drawer
        isOpen={isResourceDrawerOpen}
        onClose={() => { setIsResourceDrawerOpen(false); resetResourceForm(); }}
        title="Register New Shared Resource"
      >
        <form onSubmit={handleResourceSubmit} className="p-6 space-y-4 text-xs pb-20">
          <div>
            <label htmlFor="resourcebooking-10" className="block font-medium text-muted mb-1.5">Resource Name *</label>
            <input id="resourcebooking-10"
              type="text"
              required
              placeholder="e.g. Conference Room A, Ford Transit Van"
              value={resourceForm.name}
              onChange={(e) => setResourceForm(prev => ({ ...prev, name: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          <div>
            <label htmlFor="resourcebooking-11" className="block font-medium text-muted mb-1.5">Category *</label>
            <select id="resourcebooking-11"
              value={resourceForm.category}
              onChange={(e) => setResourceForm(prev => ({ ...prev, category: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring text-fg font-semibold"
              required
            >
              <option value="Meeting Rooms">Meeting Rooms</option>
              <option value="Conference Rooms">Conference Rooms</option>
              <option value="Vehicles">Vehicles</option>
              <option value="Projectors">Projectors</option>
              <option value="Shared Laptops">Shared Laptops</option>
              <option value="Shared Equipment">Shared Equipment</option>
            </select>
          </div>

          <div>
            <label htmlFor="resourcebooking-12" className="block font-medium text-muted mb-1.5">Physical Location</label>
            <input id="resourcebooking-12"
              type="text"
              placeholder="e.g. Block B, 2nd Floor, Room 204"
              value={resourceForm.location}
              onChange={(e) => setResourceForm(prev => ({ ...prev, location: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="resourcebooking-13" className="block font-medium text-muted mb-1.5">Max Capacity</label>
              <input id="resourcebooking-13"
                type="number"
                placeholder="e.g. 10 (seats)"
                value={resourceForm.capacity}
                onChange={(e) => setResourceForm(prev => ({ ...prev, capacity: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              />
            </div>
            <div>
              <label htmlFor="resourcebooking-14" className="block font-medium text-muted mb-1.5">Category Department</label>
              <select id="resourcebooking-14"
                value={resourceForm.departmentId}
                onChange={(e) => setResourceForm(prev => ({ ...prev, departmentId: e.target.value }))}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              >
                <option value="">None (Global)</option>
                {departments?.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="resourcebooking-15" className="block font-medium text-muted mb-1.5">Resource Description</label>
            <textarea id="resourcebooking-15"
              rows="3"
              placeholder="Add physical specs, instructions, etc."
              value={resourceForm.description}
              onChange={(e) => setResourceForm(prev => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          <div className="absolute bottom-0 right-0 max-w-md w-full bg-surface border-t border-line p-4 flex gap-3 z-10 shrink-0">
            <button
              type="button"
              onClick={() => setIsResourceDrawerOpen(false)}
              className="flex-1 py-2.5 border border-line text-fg hover:bg-sunken text-xs font-medium rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createResourceMutation.isPending}
              className="flex-1 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center justify-center gap-1.5"
            >
              {createResourceMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
              Register Resource
            </button>
          </div>
        </form>
      </Drawer>

      {/* Booking Details Modal */}
      {isDetailsOpen && selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setIsDetailsOpen(false)}></div>
          <div className="relative bg-surface border border-line rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in">
            <div className="flex justify-between items-start">
              <div className="space-y-1">
                <span className="text-xs font-medium text-primary bg-primary-light border border-primary/20 px-2 py-0.5 rounded">
                  {selectedBooking.resource.category}
                </span>
                <h3 className="text-sm font-semibold text-fg">{selectedBooking.title}</h3>
              </div>
              <button onClick={() => setIsDetailsOpen(false)} className="p-1 hover:bg-sunken rounded-md text-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-canvas border border-line rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Resource:</span>
                <span className="font-medium text-fg">{selectedBooking.resource.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Booked By:</span>
                <span className="font-medium text-fg">{selectedBooking.employee.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Department:</span>
                <span className="font-medium text-fg">{selectedBooking.department.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Duration:</span>
                <span className="font-medium text-primary">
                  {new Date(selectedBooking.startDateTime).toLocaleString()} - {new Date(selectedBooking.endDateTime).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Status:</span>
                <span className={`font-medium ${
                  selectedBooking.status === 'UPCOMING' ? 'text-info' :
                  selectedBooking.status === 'ONGOING' ? 'text-warning' : 'text-success'
                }`}>{humanize(selectedBooking.status)}</span>
              </div>
              {selectedBooking.purpose && (
                <div className="border-t border-line pt-2 mt-2">
                  <span className="text-muted block font-medium mb-1">Purpose:</span>
                  <span className="text-fg block italic font-semibold">"{selectedBooking.purpose}"</span>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              {/* Cancellation */}
              {canManage(selectedBooking) && ['UPCOMING', 'ONGOING'].includes(selectedBooking.status) && (
                <button
                  onClick={() => cancelBookingMutation.mutate(selectedBooking.id)}
                  disabled={cancelBookingMutation.isPending}
                  className="flex-1 py-2 bg-danger-soft text-danger border border-danger-line rounded-lg text-xs font-medium hover:bg-danger-soft transition-colors"
                >
                  Cancel Booking
                </button>
              )}

              {/* Duplication */}
              {canManage(selectedBooking) && <button
                onClick={() => {
                  const now = new Date();
                  const start = new Date(now.getTime() + 24 * 60 * 60 * 1000); // tomorrow same time
                  const end = new Date(start.getTime() + 60 * 60 * 1000); // + 1 hour
                  duplicateBookingMutation.mutate({
                    resourceId: selectedBooking.resourceId,
                    employeeId: selectedBooking.employeeId,
                    departmentId: selectedBooking.departmentId,
                    title: `Duplicate - ${selectedBooking.title}`,
                    purpose: selectedBooking.purpose,
                    startDateTime: start.toISOString(),
                    endDateTime: end.toISOString(),
                    notes: selectedBooking.notes,
                  });
                }}
                disabled={duplicateBookingMutation.isPending}
                className="flex-1 py-2 bg-primary text-white rounded-lg text-xs font-medium hover:bg-primary-hover transition-colors flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicate
              </button>}
            </div>
          </div>
        </div>
      )}

    </DashboardLayout>
  );
};

export default ResourceBooking;
