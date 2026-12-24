import React from 'react';
import PageHeader from '../components/ui/PageHeader';

/** Title and content for pages not yet moved to Page. The frame itself is AppShell. */
export const DashboardLayout = ({ children, title = '', breadcrumbs = [] }) => (
  <>
    <div className="mx-auto max-w-7xl px-6 pt-6 md:px-8">
      <PageHeader title={title} breadcrumbs={breadcrumbs} />
    </div>
    {children}
  </>
);

export default DashboardLayout;
