import React from 'react';
import PageHeader from '../components/ui/PageHeader';

/** Width, spacing and header shared by every page. */
export const Page = ({ children, ...header }) => (
  <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
    {header.title && <PageHeader {...header} />}
    {children}
  </div>
);

export default Page;
