import { Navigate } from 'react-router-dom';
import FullPageLoading from '../components/FullPageLoading';
import { useAuth } from '../contexts/AuthContext';

/**
 * Route protection wrapper for pages that should only be accessible to non-logged-in users.
 */
export const PublicRoute = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <FullPageLoading />;

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

export default PublicRoute;
