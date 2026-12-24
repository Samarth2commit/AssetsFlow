import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import api from '../services/api';
import { errorMessage } from '../services/format';
import Page from '../layouts/Page';
import Scanner from '../components/scan/Scanner';
import { Card } from '../components/ui';

/** Opens the asset behind a label. Its page then offers what this person may do with it. */
export const Scan = () => {
  const navigate = useNavigate();
  const find = useMutation({
    mutationFn: async (code) => (await api.get('/api/assets/lookup', { params: { code } })).data.data,
    onSuccess: (asset) => navigate(`/assets/${asset.id}`),
  });
  return (
    <Page title="Scan an asset" description="Open an asset to return it, report a problem or check it in an audit">
      <Card className="mx-auto max-w-lg">
        <Scanner busy={find.isPending} onCode={(code) => !find.isPending && find.mutate(code)} />
        {find.error && <p role="alert" className="mt-4 text-sm text-danger">{errorMessage(find.error, 'The code could not be looked up. Check your connection.')} ({find.variables})</p>}
      </Card>
    </Page>
  );
};

export default Scan;
