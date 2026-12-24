/** What an asset cost and who sold it are for the people who manage it, not for every account. */
const PRIVATE = ['acquisitionCost', 'vendor', 'remarks'];

export const forViewer = (asset, user) => {
  if (!asset || user.role !== 'EMPLOYEE') return asset;
  const visible = { ...asset };
  for (const field of PRIVATE) delete visible[field];
  if (visible.documents) visible.documents = visible.documents.filter((d) => d.fileType !== 'invoice');
  return visible;
};
