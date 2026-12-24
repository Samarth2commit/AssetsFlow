import React from 'react';
import { useSearchParams } from 'react-router-dom';
import Page from '../layouts/Page';
import { Tabs } from '../components/ui';
import { Kits } from '../components/people/Kits';
import { Offboard } from '../components/people/Offboard';
import { Onboard } from '../components/people/Onboard';

const TABS = [{ id: 'onboard', label: 'Joining' }, { id: 'offboard', label: 'Leaving' }, { id: 'kits', label: 'Kits' }];
const PANELS = { onboard: Onboard, offboard: Offboard, kits: Kits };

export const Onboarding = () => {
  const [params, setParams] = useSearchParams();
  const tab = Object.hasOwn(PANELS, params.get('tab') ?? '') ? params.get('tab') : 'onboard';
  const Panel = PANELS[tab];
  return (
    <Page title="Onboarding" description="Equip people who join and collect from people who leave">
      <Tabs label="Onboarding" items={TABS} value={tab} onChange={(id) => setParams({ tab: id }, { replace: true })} />
      <Panel />
    </Page>
  );
};

export default Onboarding;
