import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, KeyRound } from 'lucide-react';
import { Button } from '../ui/Primitives';

interface QrScannerPanelProps {
  onVerifyPayload: (payload: string) => Promise<void>;
  onVerifyShortCode: (shortCode: string) => Promise<void>;
  loading?: boolean;
}

export const QrScannerPanel: React.FC<QrScannerPanelProps> = ({
  onVerifyPayload,
  onVerifyShortCode,
  loading = false,
}) => {
  const [scanning, setScanning] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [shortCode, setShortCode] = useState('');
  const [rawJson, setRawJson] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = 'rsetq-qr-reader';

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        await scannerRef.current.clear();
      } catch {
        // Ignore stop errors
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const startCamera = async () => {
    setCamError(null);
    try {
      const qr = new Html5Qrcode(regionId);
      scannerRef.current = qr;
      setScanning(true);
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          await stopCamera();
          await onVerifyPayload(decodedText);
        },
        () => {}
      );
    } catch (err: any) {
      setScanning(false);
      setCamError(err?.message || 'Camera unavailable or permission denied. Use the 6-character code fallback below.');
    }
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleShortSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortCode.trim()) return;
    await onVerifyShortCode(shortCode.trim().toUpperCase());
    setShortCode('');
  };

  const handleRawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawJson.trim()) return;
    await onVerifyPayload(rawJson.trim());
    setRawJson('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">Camera QR Scanner</h3>
            <p className="text-xs text-slate-500">Scan student collection QR code using device camera</p>
          </div>
          {!scanning ? (
            <Button size="sm" onClick={startCamera}>
              <Camera className="w-4 h-4" /> Start Camera
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={stopCamera}>
              <CameraOff className="w-4 h-4" /> Stop
            </Button>
          )}
        </div>

        <div
          id={regionId}
          className="w-full min-h-[240px] rounded-xl bg-slate-900/5 border border-dashed border-slate-300 flex items-center justify-center overflow-hidden"
        >
          {!scanning && <span className="text-xs text-slate-500 px-4 text-center">Camera preview appears here when started.</span>}
        </div>
        {camError && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">{camError}</p>}
      </div>

      <div className="space-y-5">
        <form onSubmit={handleShortSubmit} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600" />
            <h3 className="font-semibold text-slate-900">Manual Verification Fallback</h3>
          </div>
          <p className="text-xs text-slate-500">
            Enter the 6-character collection code shown on the student or walk-in guest screen.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value.toUpperCase())}
              placeholder="e.g. A7K9P2"
              maxLength={10}
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <Button type="submit" loading={loading} disabled={!shortCode.trim()}>
              Verify Code
            </Button>
          </div>
        </form>

        <form onSubmit={handleRawSubmit} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-semibold text-slate-900 text-sm">Test / Paste QR Token Payload</h3>
          <p className="text-xs text-slate-500">Useful when evaluating single-use verification and replay protection without a camera.</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='{"v":1,"type":"collection","token":"..."}'
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <Button type="submit" variant="outline" loading={loading} disabled={!rawJson.trim()}>
              Verify Payload
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
