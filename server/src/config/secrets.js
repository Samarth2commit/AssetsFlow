/** Stop at once if the keys that sign sessions are missing, shared or the published examples. */
export const checkSecrets = (env = process.env) => {
  const names = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  for (const name of names) if (!env[name]) throw new Error(`${name} is not set.`);
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.');
  if (env.NODE_ENV !== 'production') return;
  for (const name of names) {
    if (env[name].startsWith('replace-with')) throw new Error(`${name} still has the example value.`);
    if (env[name].length < 32) console.warn(`[Security] ${name} is short. Use a random value of 32 characters or more.`);
  }
};
