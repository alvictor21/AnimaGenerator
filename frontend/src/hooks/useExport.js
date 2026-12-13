import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelExportJob,
  createExportJob,
  getExportDownloadUrl,
  getExportJobStatus
} from '../services/exportApi.js';

export function useExport() {
  const [job, setJob] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const pollTimerRef = useRef(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(
    async (jobId) => {
      try {
        const statusData = await getExportJobStatus(jobId);
        setJob(statusData);
        if (['completed', 'failed', 'cancelled'].includes(statusData.status)) {
          stopPolling();
        }
      } catch (err) {
        setError(err.message || 'Failed to poll export status.');
        stopPolling();
      }
    },
    [stopPolling]
  );

  const startExport = useCallback(
    async (payload) => {
      stopPolling();
      setIsSubmitting(true);
      setError(null);
      setJob(null);

      try {
        const created = await createExportJob(payload);
        setJob(created);
        if (created.jobId && !['completed', 'failed', 'cancelled'].includes(created.status)) {
          pollTimerRef.current = setInterval(() => {
            pollStatus(created.jobId);
          }, 500);
        }
      } catch (err) {
        setError(err.message || 'Export request failed.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [pollStatus, stopPolling]
  );

  const cancelExport = useCallback(async () => {
    if (!job?.jobId) return;
    try {
      const updated = await cancelExportJob(job.jobId);
      setJob((prev) => (prev ? { ...prev, ...updated } : updated));
    } catch (err) {
      setError(err.message || 'Failed to cancel export.');
    } finally {
      stopPolling();
    }
  }, [job?.jobId, stopPolling]);

  const resetExport = useCallback(() => {
    stopPolling();
    setJob(null);
    setError(null);
  }, [stopPolling]);

  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const downloadUrl = job?.status === 'completed' && job?.jobId ? getExportDownloadUrl(job.jobId) : null;

  return {
    job,
    isSubmitting,
    error,
    downloadUrl,
    startExport,
    cancelExport,
    resetExport
  };
}
