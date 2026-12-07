import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Loader2,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import ModalPortal from '../ModalPortal';
import {
  fetchAuthorizedVerificationDoc,
  VerificationDocKind,
  VerificationDocResponse,
} from '../../lib/authorizedMedia';
import { useBackHandler } from '../../utils/mobileWebView';

export interface VerificationDocDescriptor {
  tutorId: string;
  docKind: VerificationDocKind;
  index?: number;
  sourceHint?: string | null;
  label: string;
}

interface DocLoadState {
  loading: boolean;
  result: VerificationDocResponse | null;
}

function useAuthorizedVerificationDoc(
  doc: VerificationDocDescriptor | null,
  enabled = true
) {
  const [state, setState] = useState<DocLoadState>({ loading: false, result: null });
  const [reloadNonce, setReloadNonce] = useState(0);
  const forceNextRef = useRef(false);

  const retry = useCallback(() => {
    forceNextRef.current = true;
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !doc || !doc.tutorId) {
      setState({ loading: false, result: null });
      return;
    }

    let cancelled = false;
    const forceRefresh = forceNextRef.current;
    forceNextRef.current = false;

    setState((prev) => ({
      loading: true,
      result: forceRefresh ? null : prev.result,
    }));

    fetchAuthorizedVerificationDoc({
      tutorId: doc.tutorId,
      docKind: doc.docKind,
      index: doc.index ?? 0,
      sourceHint: doc.sourceHint,
      forceRefresh,
    }).then((res) => {
      if (cancelled) return;
      setState({ loading: false, result: res });
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, doc?.tutorId, doc?.docKind, doc?.index, doc?.sourceHint, reloadNonce]);

  return { ...state, retry };
}

interface VerificationDocThumbnailProps {
  doc: VerificationDocDescriptor;
  onInspect: (doc: VerificationDocDescriptor) => void;
  className?: string;
  compact?: boolean;
  inspectLabel?: string;
}

export function VerificationDocThumbnail({
  doc,
  onInspect,
  className = 'h-32',
  compact = false,
  inspectLabel = 'Inspect',
}: VerificationDocThumbnailProps) {
  const { loading, result, retry } = useAuthorizedVerificationDoc(doc, true);
  const [imgRenderFailed, setImgRenderFailed] = useState(false);

  useEffect(() => {
    setImgRenderFailed(false);
  }, [doc.tutorId, doc.docKind, doc.index, doc.sourceHint, result]);

  const handleOpen = () => {
    onInspect(doc);
  };

  if (loading && !result) {
    return (
      <div
        className={`w-full ${className} rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400`}
      >
        <Loader2 className="w-5 h-5 animate-spin text-[#0D5BFF]" />
        {!compact && (
          <span className="text-[10px] font-bold uppercase tracking-wider">
            Decrypting Document...
          </span>
        )}
      </div>
    );
  }

  if (!result || !result.ok || imgRenderFailed) {
    const errorMsg = imgRenderFailed
      ? 'Image preview could not be decoded.'
      : result && 'error' in result
        ? result.error
        : 'Document unavailable.';

    return (
      <div
        className={`w-full ${className} rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-3 flex flex-col items-center justify-center text-center gap-2`}
      >
        <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0" />
        <p className="text-[10px] font-bold text-rose-700 dark:text-rose-300 line-clamp-2 leading-snug max-w-[240px]">
          {errorMsg}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setImgRenderFailed(false);
              retry();
            }}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={handleOpen}
            className="px-2.5 py-1 rounded-lg bg-[#0B132B] text-white text-[10px] font-bold hover:bg-[#0D5BFF] cursor-pointer transition-colors"
          >
            Open Viewer
          </button>
        </div>
      </div>
    );
  }

  if (result.isPdf) {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={`w-full ${className} rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-950/30 hover:border-[#0D5BFF] p-3 flex flex-col items-center justify-center text-center gap-1.5 group cursor-pointer transition-all relative`}
      >
        <div className="w-10 h-10 rounded-xl bg-[#0D5BFF]/10 text-[#0D5BFF] flex items-center justify-center shrink-0">
          <FileText className="w-5 h-5" />
        </div>
        <span className="text-[11px] font-extrabold text-[#0B132B] dark:text-white truncate max-w-full">
          {doc.label}
        </span>
        <span className="text-[10px] font-bold text-[#0D5BFF] uppercase tracking-wider">
          PDF Document • Click to Preview
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpen}
      className={`w-full ${className} rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 relative group cursor-zoom-in block hover:border-[#0D5BFF] transition-colors`}
    >
      <img
        src={result.blobUrl}
        alt={doc.label}
        loading="lazy"
        decoding="async"
        onError={() => setImgRenderFailed(true)}
        className="w-full h-full object-contain bg-slate-50 dark:bg-slate-900"
      />
      <span className="absolute inset-0 bg-[#0B132B]/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1.5">
        <ZoomIn className="w-4 h-4" />
        <span>{inspectLabel}</span>
      </span>
      <span className="sm:hidden absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-[#0B132B]/80 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow-sm">
        <ZoomIn className="w-3 h-3" />
        <span>{inspectLabel}</span>
      </span>
    </button>
  );
}

interface SecureDocumentLightboxProps {
  doc: VerificationDocDescriptor | null;
  onClose: () => void;
}

export function SecureDocumentLightbox({ doc, onClose }: SecureDocumentLightboxProps) {
  const isOpen = Boolean(doc);
  const { loading, result, retry } = useAuthorizedVerificationDoc(doc, isOpen);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [imgError, setImgError] = useState(false);

  useBackHandler(isOpen, onClose, 'admin-secure-document-lightbox');

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setImgError(false);
  }, [doc?.tutorId, doc?.docKind, doc?.index, doc?.sourceHint]);

  const safeFilename = doc
    ? `${doc.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document'}.${
        result && result.ok && result.isPdf ? 'pdf' : 'webp'
      }`
    : 'verification-document';

  const zoomPercent = Math.round(zoom * 100);

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      level="top"
      labelledBy="secure-doc-lightbox-title"
      overlayClassName="bg-slate-950/92 backdrop-blur-md p-2 sm:p-5"
    >
      {doc && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-[min(1040px,calc(100vw-16px))] h-[min(92dvh,860px)] flex flex-col gap-3 my-auto bg-[#0B132B] border border-white/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-2xl"
        >
          {/* Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-white shrink-0">
            <div className="min-w-0">
              <span
                id="secure-doc-lightbox-title"
                className="text-xs sm:text-sm font-black uppercase tracking-wider text-white block truncate"
              >
                {doc.label}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-blue-300 block">
                Admin-Only Encrypted Document Stream
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {result && result.ok && !result.isPdf && !imgError && (
                <div className="flex items-center gap-1 bg-white/10 rounded-xl p-1 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    disabled={zoom <= 0.5}
                    className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/15 disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="Zoom out"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="px-2 text-[11px] font-mono font-bold min-w-[46px] text-center">
                    {zoomPercent}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    disabled={zoom >= 3}
                    className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/15 disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="Zoom in"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
                    aria-label="Rotate 90 degrees"
                    title="Rotate 90°"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  {(zoom !== 1 || rotation !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setRotation(0);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg hover:bg-white/15 text-[10px] font-bold uppercase cursor-pointer transition-colors"
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setImgError(false);
                  retry();
                }}
                disabled={loading}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                title="Reload document from secure storage"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Reload</span>
              </button>

              {result && result.ok && (
                <a
                  href={result.blobUrl}
                  download={safeFilename}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0D5BFF] hover:bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
          </div>

          {/* Main Viewer Surface */}
          <div className="flex-1 min-h-0 rounded-2xl border border-white/10 bg-slate-950/80 overflow-auto flex items-center justify-center p-2 sm:p-4 relative">
            {loading && (
              <div className="flex flex-col items-center justify-center gap-3 text-slate-300 py-12">
                <Loader2 className="w-8 h-8 animate-spin text-[#0D5BFF]" />
                <p className="text-xs font-bold uppercase tracking-wider">
                  Verifying Admin Session & Streaming Document...
                </p>
              </div>
            )}

            {!loading && (!result || !result.ok || imgError) && (
              <div className="flex flex-col items-center justify-center text-center gap-3 max-w-md px-4 py-12">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-black text-white uppercase tracking-wider">
                  Unable to Display Document
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {imgError
                    ? 'The image format could not be rendered in browser preview.'
                    : result && 'error' in result
                      ? result.error
                      : 'Document record could not be reached.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setImgError(false);
                    retry();
                  }}
                  className="mt-1 px-5 py-2.5 rounded-xl bg-[#0D5BFF] hover:bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Secure Fetch</span>
                </button>
              </div>
            )}

            {!loading && result && result.ok && !imgError && (
              result.isPdf ? (
                <div className="w-full h-full flex flex-col gap-2">
                  <iframe
                    src={`${result.blobUrl}#toolbar=1&navpanes=0`}
                    title={doc.label}
                    className="w-full flex-1 min-h-[420px] rounded-xl bg-white border border-white/10"
                  />
                  <div className="sm:hidden text-center text-[11px] text-slate-300">
                    If PDF preview is clipped on your mobile browser, tap <strong>Download</strong> above to view full screen.
                  </div>
                </div>
              ) : (
                <div className="w-full h-full overflow-auto flex items-center justify-center">
                  <img
                    src={result.blobUrl}
                    alt={doc.label}
                    onError={() => setImgError(true)}
                    style={{
                      transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      transformOrigin: 'center center',
                    }}
                    className="max-w-full max-h-full object-contain rounded-xl select-none shadow-2xl transition-transform duration-150"
                  />
                </div>
              )
            )}
          </div>
        </div>
      )}
    </ModalPortal>
  );
}
