import api, { setAccessToken, whenAwake } from './api';

const enter = async (path, view) => {
  const { user, accessToken } = (await api.post(path, { view })).data.data;
  setAccessToken(accessToken);
  return user;
};

export const demoService = {
  isOpen: () => whenAwake(async () => (await api.get('/api/demo')).data.data.open),
  start: (view) => enter('/api/demo/start', view),
  switch: (view) => enter('/api/demo/switch', view),
};

export default demoService;
