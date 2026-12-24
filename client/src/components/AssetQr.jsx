import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchQrBlob } from '../services/files';

export const AssetQr = ({ assetId, alt }) => {
  const { data: blob, isError } = useQuery({
    queryKey: ['asset-qr', assetId],
    queryFn: () => fetchQrBlob(assetId),
    staleTime: Infinity,
  });
  const [src, setSrc] = useState(null);

  useEffect(() => {
    if (!blob) return undefined;
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  if (isError) return <span className="text-xs text-red-600">QR code unavailable</span>;
  if (!src) return <div className="w-full h-full bg-gray-100 animate-pulse rounded" aria-label="Loading QR code"></div>;
  return <img src={src} className="w-full h-full" alt={alt} />;
};

export default AssetQr;
