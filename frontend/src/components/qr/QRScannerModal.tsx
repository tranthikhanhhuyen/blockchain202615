import React, { useEffect, useId, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, Upload, AlertCircle } from "lucide-react";
import { Modal } from "../ui/Primitives";

export function QRScannerModal({
  open,
  onClose,
  onDetected
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (decodedText: string) => void;
}) {
  const rawId = useId();
  const containerId = `qr-reader-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = async () => {
    try {
      if (scannerRef.current && scannerRef.current.isScanning) {
        await scannerRef.current.stop();
      }
      scannerRef.current?.clear();
    } catch {
      // ignore cleanup error
    } finally {
      setCameraActive(false);
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  const startCamera = async () => {
    setError(null);
    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(containerId);
      }
      setCameraActive(true);
      await scannerRef.current.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          stopCamera();
          onDetected(decodedText);
          onClose();
        },
        () => {
          // ignore per-frame scan miss
        }
      );
    } catch (err: any) {
      setCameraActive(false);
      setError(
        err?.message ||
          "Camera permission denied or no webcam available. You can upload a QR code PNG image instead."
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      await stopCamera();
      const reader = new Html5Qrcode(containerId);
      const decoded = await reader.scanFile(file, false);
      reader.clear();
      onDetected(decoded);
      onClose();
    } catch {
      setError("Could not decode a valid QR code from that image. Try a clearer PNG/JPG QR label.");
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title="Scan TRUSTCHAIN Product QR Code"
      subtitle="Use your device camera or upload a downloaded product QR label image"
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div
          id={containerId}
          className="w-full min-h-[240px] bg-slate-900 rounded-md overflow-hidden flex items-center justify-center text-slate-300 text-xs"
        >
          {!cameraActive && (
            <div className="text-center p-6">
              <Camera className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="text-slate-300">Camera preview inactive</p>
              <p className="text-slate-500 mt-1">Click &ldquo;Start Camera&rdquo; or upload a QR image below</p>
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {!cameraActive ? (
            <button type="button" onClick={startCamera} className="tc-btn-primary">
              <Camera className="w-4 h-4" />
              Start Camera Scanner
            </button>
          ) : (
            <button type="button" onClick={stopCamera} className="tc-btn-secondary">
              Stop Camera
            </button>
          )}

          <label className="tc-btn-secondary cursor-pointer">
            <Upload className="w-4 h-4" />
            Decode QR Image File
            <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
          </label>
        </div>
      </div>
    </Modal>
  );
}
