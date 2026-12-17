import { useCallback, useState } from 'react';
import { exportImage, getImageExportDownloadUrl } from '../services/exportApi.js';

export function useImageExport() {
  const [imageResult, setImageResult] = useState(null);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [imageError, setImageError] = useState(null);

  const startImageExport = useCallback(async (payload) => {
    setIsExportingImage(true);
    setImageError(null);
    setImageResult(null);

    try {
      const result = await exportImage(payload);
      setImageResult(result);
    } catch (err) {
      setImageError(err.message || 'Image export request failed.');
    } finally {
      setIsExportingImage(false);
    }
  }, []);

  const resetImageExport = useCallback(() => {
    setImageResult(null);
    setImageError(null);
  }, []);

  const imageDownloadUrl =
    imageResult?.status === 'completed' && imageResult?.imageId
      ? getImageExportDownloadUrl(imageResult.imageId)
      : null;

  return {
    imageResult,
    isExportingImage,
    imageError,
    imageDownloadUrl,
    startImageExport,
    resetImageExport
  };
}
