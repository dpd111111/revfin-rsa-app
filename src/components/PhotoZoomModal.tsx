import React from 'react';
import { X } from 'lucide-react';

interface PhotoZoomModalProps {
  imageUrl: string | null;
  caption?: string;
  onClose: () => void;
}

export const PhotoZoomModal: React.FC<PhotoZoomModalProps> = ({
  imageUrl,
  caption,
  onClose,
}) => {
  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-w-2xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 text-white">
          <div className="text-xs font-semibold truncate">
            {caption || 'Verification Photo Proof'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            aria-label="Close zoom view"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 flex items-center justify-center bg-slate-950 max-h-[80vh] overflow-auto">
          <img
            src={imageUrl}
            alt={caption || 'Verification proof'}
            referrerPolicy="no-referrer"
            className="max-h-[72vh] w-auto rounded-lg object-contain"
          />
        </div>
      </div>
    </div>
  );
};
