import React from 'react';
import { useSearchParams } from 'react-router-dom';
import Page from '../layouts/Page';
import { Tabs } from '../components/ui';
import { Categories } from '../components/org/Categories';
import { Departments } from '../components/org/Departments';
import { People } from '../components/org/People';

const TABS = [{ id: 'departments', label: 'Departments' }, { id: 'categories', label: 'Asset categories' }, { id: 'people', label: 'People' }];
const PANELS = { departments: Departments, categories: Categories, people: People };

export const OrgSetup = () => {
  const [params, setParams] = useSearchParams();
  const tab = Object.hasOwn(PANELS, params.get('tab') ?? '') ? params.get('tab') : 'departments';
  const Panel = PANELS[tab];
  return (
    <Page title="Organization" description="Departments, asset categories and people">
      <Tabs label="Organization" items={TABS} value={tab} onChange={(id) => setParams({ tab: id }, { replace: true })} />
      <Panel />
    </Page>
  );
};

export default OrgSetup;
