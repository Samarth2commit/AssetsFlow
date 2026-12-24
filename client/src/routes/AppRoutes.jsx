import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login from '../pages/Login';
import Signup from '../pages/Signup';
import ForgotPassword from '../pages/ForgotPassword';
import ResetPassword from '../pages/ResetPassword';
import Notifications from '../pages/Notifications';
import Reports from '../pages/Reports';
import Dashboard from '../pages/Dashboard';
import OrgSetup from '../pages/OrgSetup';
import AssetsDirectory from '../pages/AssetsDirectory';
import AssetDetails from '../pages/AssetDetails';
import AllocationsDashboard from '../pages/AllocationsDashboard';
import TransferRequests from '../pages/TransferRequests';
import ReturnRequests from '../pages/ReturnRequests';
import AllocationHistory from '../pages/AllocationHistory';
import ResourceBooking from '../pages/ResourceBooking';
import MaintenanceBoard from '../pages/MaintenanceBoard';
import AuditDirectory from '../pages/AuditDirectory';
import AuditScan from '../pages/AuditScan';
import Onboarding from '../pages/Onboarding';
import Scan from '../pages/Scan';
import Assistant from '../pages/Assistant';
import ServiceSchedules from '../pages/ServiceSchedules';
import ActivityTrail from '../pages/ActivityTrail';
import AppShell from '../layouts/AppShell';
import PrivateRoute from './PrivateRoute';
import PublicRoute from './PublicRoute';

export const AppRoutes = () => {
  return (
    <Routes>
      {/* Public Routes */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicRoute>
            <Signup />
          </PublicRoute>
        }
      />

      <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
      {/* Works whether or not someone is logged in here */}
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Everything inside the app frame needs a signed-in user */}
      <Route element={<PrivateRoute><AppShell /></PrivateRoute>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/assets" element={<AssetsDirectory />} />
        <Route path="/assets/:id" element={<AssetDetails />} />
        <Route path="/allocations" element={<AllocationsDashboard />} />
        <Route path="/allocations/transfers" element={<TransferRequests />} />
        <Route path="/allocations/returns" element={<ReturnRequests />} />
        <Route path="/allocations/history" element={<AllocationHistory />} />
        <Route path="/resource-booking" element={<ResourceBooking />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/maintenance" element={<MaintenanceBoard />} />
        <Route path="/maintenance/schedules" element={<PrivateRoute allowedRoles={['ADMIN', 'ASSET_MANAGER']}><ServiceSchedules /></PrivateRoute>} />
        <Route path="/onboarding" element={<PrivateRoute allowedRoles={['ADMIN', 'ASSET_MANAGER']}><Onboarding /></PrivateRoute>} />
        <Route path="/scan" element={<Scan />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="/audits/:id/scan" element={<AuditScan />} />
        <Route path="/audits" element={<AuditDirectory />}>
          {/* Opened from notifications. AuditDirectory reads these from the URL. */}
          <Route path=":id" element={null} />
          <Route path=":id/report" element={null} />
        </Route>
        <Route path="/reports" element={<PrivateRoute allowedRoles={['ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD']}><Reports /></PrivateRoute>} />
        <Route path="/organization-setup" element={<PrivateRoute allowedRoles={['ADMIN']}><OrgSetup /></PrivateRoute>} />
        <Route path="/activity-logs" element={<PrivateRoute allowedRoles={['ADMIN']}><ActivityTrail /></PrivateRoute>} />
      </Route>

      {/* Fallback routing */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};

export default AppRoutes;
