import api from './api';

/**
 * Uploads are stored as /uploads/... paths. In development with no VITE_API_URL the Vite proxy
 * serves them. Older return photos were saved with a full server address, so drop that first.
 */
export const fileUrl = (url) => {
  if (!url) return url;
  const path = url.replace(/^https?:\/\/[^/]+(?=\/uploads\/)/, '');
  return path.startsWith('/') ? `${import.meta.env.VITE_API_URL || ''}${path}` : path;
};

const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Download a file made by the API, under the name the API gives it. */
export const saveFile = async (path, params) => {
  const { data, headers } = await api.get(path, { params, responseType: 'blob' });
  saveBlob(data, headers['content-disposition']?.match(/filename="?([^"]+)"?/)?.[1] ?? 'assetflow');
};

/** An <img> or window.open cannot send the access token, so QR codes are fetched as blobs. */
export const fetchQrBlob = async (assetId) =>
  (await api.get(`/api/assets/${assetId}/qr`, { responseType: 'blob' })).data;

export const downloadQr = async (assetId, assetTag) => saveBlob(await fetchQrBlob(assetId), `QR-${assetTag}.png`);

export const printQr = async (assetId, assetTag) => {
  // Open the window first: browsers block pop-ups that are opened after waiting for a request.
  const win = window.open('', '_blank', 'width=450,height=520');
  if (!win) throw new Error('Allow pop-ups to print the QR code');
  try {
    const url = URL.createObjectURL(await fetchQrBlob(assetId));
    win.document.title = assetTag;
    win.document.body.style.cssText = 'text-align:center;font:600 18px sans-serif';
    const img = win.document.createElement('img');
    img.alt = assetTag;
    img.onload = () => { win.print(); URL.revokeObjectURL(url); };
    img.src = url;
    const caption = win.document.createElement('p');
    caption.textContent = assetTag;
    win.document.body.append(img, caption);
  } catch (error) {
    win.close();
    throw error;
  }
};
