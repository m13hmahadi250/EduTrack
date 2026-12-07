import React, { useState, useRef, useEffect } from 'react';
import { Upload, FileText, CheckCircle, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth } from '../lib/firebase';

interface FileUploadProps {
  currentFileUrl?: string;
  onUpload: (url: string) => void;
  allowedTypes?: string[];
  maxSizeMB?: number;
  label?: string;
  folder?: 'nid' | 'documents' | 'homework' | 'profiles';
}

export default function FileUpload({ 
  currentFileUrl, 
  onUpload, 
  allowedTypes = ['image/*', 'application/pdf'],
  maxSizeMB = 5,
  label = 'Upload File',
  folder = 'documents',
}: FileUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ url: string; isImage: boolean } | null>(null);
  const [remoteImgError, setRemoteImgError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);

  useEffect(() => {
    setRemoteImgError(false);
  }, [currentFileUrl]);

  useEffect(() => {
    return () => {
      if (localPreview?.url) {
        try {
          URL.revokeObjectURL(localPreview.url);
        } catch {}
      }
    };
  }, [localPreview]);

  const explicitAccept = allowedTypes
    .flatMap((t) => {
      if (t === 'image/*') return ['image/jpeg', 'image/png', 'image/webp', '.jpg', '.jpeg', '.png', '.webp'];
      if (t === 'application/pdf') return ['application/pdf', '.pdf'];
      return [t];
    })
    .join(',');

  const uploadViaServerEndpoint = (
    file: File,
    idToken: string,
    targetFolder: string,
    isImg: boolean
  ) => {
    return new Promise<void>((resolve, reject) => {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('folder', targetFolder);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/storage/upload', true);
      xhr.timeout = 45000;
      xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          setProgress((e.loaded / e.total) * 100);
        }
      };

      xhr.onload = () => {
        if (xhr.status === 200) {
          try {
            const data = JSON.parse(xhr.responseText);
            if (data.publicUrl) {
              lastFileRef.current = null;
              const previewUrl = URL.createObjectURL(file);
              setLocalPreview({ url: previewUrl, isImage: isImg });
              onUpload(data.publicUrl);
              setIsUploading(false);
              setProgress(0);
              resolve();
            } else {
              reject(new Error('Server did not return a valid upload URL.'));
            }
          } catch {
            reject(new Error('Failed to parse upload response.'));
          }
        } else {
          let errMsg = `Upload failed with status ${xhr.status}.`;
          try {
            const errJson = JSON.parse(xhr.responseText);
            if (errJson?.error) errMsg = String(errJson.error);
          } catch {}
          reject(new Error(errMsg));
        }
      };

      xhr.onerror = () => {
        reject(new Error('Upload failed due to a network error. Please try again.'));
      };

      xhr.ontimeout = () => {
        reject(new Error('Upload timed out due to a slow connection. Please tap Retry.'));
      };

      xhr.send(formData);
    });
  };

  const handleUpload = async (file: File) => {
    const isAllowed = allowedTypes.some(type => {
      if (type.endsWith('/*')) {
        const prefix = type.replace('/*', '');
        if (prefix === 'image') {
          return file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name);
        }
        return file.type.startsWith(prefix);
      }
      if (type === 'application/pdf') {
        return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      }
      return file.type === type;
    });

    if (!isAllowed) {
      setError(`Invalid file type. Allowed: JPG, PNG, WEBP, PDF`);
      return;
    }

    if (file.size > maxSizeMB * 1024 * 1024) {
      setError(`File must be under ${maxSizeMB}MB`);
      return;
    }

    if (!auth.currentUser) {
      setError('You must be logged in to upload files');
      return;
    }

    lastFileRef.current = file;
    setIsUploading(true);
    setError(null);
    setProgress(0);

    const resolveEffectiveFileType = (selectedFile: File): string => {
      if (selectedFile.type) return selectedFile.type;
      const lowerName = selectedFile.name.toLowerCase();
      if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
      if (lowerName.endsWith('.png')) return 'image/png';
      if (lowerName.endsWith('.webp')) return 'image/webp';
      if (lowerName.endsWith('.gif')) return 'image/gif';
      if (lowerName.endsWith('.pdf')) return 'application/pdf';
      return 'application/octet-stream';
    };

    try {
      const idToken = await auth.currentUser.getIdToken();
      const effectiveFileType = resolveEffectiveFileType(file);
      const isImg = effectiveFileType.startsWith('image/');
      const targetFolder = folder || 'documents';
      // Vercel serverless payload limit is ~4.5MB; prefer reliable server upload <= 4MB (avoids R2 CORS issues for PDFs & images)
      const canUseServerUpload = file.size <= 4 * 1024 * 1024;

      if (canUseServerUpload) {
        await uploadViaServerEndpoint(file, idToken, targetFolder, isImg);
        return;
      }

      // Larger files (> 4MB): use presigned direct upload to R2
      const response = await fetch('/api/storage/presign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          fileType: effectiveFileType,
          folder: targetFolder,
        })
      });

      const responseText = await response.text();
      let responseData: any;
      try {
        responseData = responseText ? JSON.parse(responseText) : {};
      } catch {
        throw new Error(`Server returned an unexpected response (${response.status}).`);
      }

      if (!response.ok) {
        const errorDetail = responseData.message || responseData.error || responseData.details || 'Storage presign failed';
        throw new Error(`Storage error (${response.status}): ${errorDetail}`);
      }

      const { uploadUrl, publicUrl } = responseData;
      if (!uploadUrl || !publicUrl) {
        throw new Error('Server did not return upload URLs');
      }

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl, true);
        xhr.timeout = 60000;
        xhr.setRequestHeader('Content-Type', effectiveFileType);

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setProgress((e.loaded / e.total) * 100);
          }
        };

        xhr.onload = () => {
          if (xhr.status === 200 || xhr.status === 204) {
            lastFileRef.current = null;
            const previewUrl = URL.createObjectURL(file);
            setLocalPreview({ url: previewUrl, isImage: isImg });
            onUpload(publicUrl);
            setIsUploading(false);
            setProgress(0);
            resolve();
          } else {
            reject(new Error(`Upload failed with status ${xhr.status}.`));
          }
        };

        xhr.onerror = () => {
          reject(new Error('Network/CORS error during direct upload. Please compress the file under 4MB and try again.'));
        };

        xhr.ontimeout = () => {
          reject(new Error('Direct upload timed out. Please compress the file under 4MB or tap Retry.'));
        };

        xhr.send(file);
      });
    } catch (err: any) {
      setError(err.message || 'Upload failed. Please try again.');
      setIsUploading(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) handleUpload(e.dataTransfer.files[0]);
  };

  const isPdfUrl = Boolean(currentFileUrl?.split('?')[0]?.toLowerCase().endsWith('.pdf'));
  const isRemoteImage = Boolean(
    currentFileUrl &&
      !isPdfUrl &&
      (/\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(currentFileUrl) || /image\//i.test(currentFileUrl))
  );
  const previewImgSrc = localPreview?.isImage
    ? localPreview.url
    : !remoteImgError && isRemoteImage && folder !== 'nid' && folder !== 'documents'
      ? currentFileUrl
      : null;

  return (
    <div className="space-y-3 w-full">
      <div 
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative w-full p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer group flex flex-col items-center justify-center text-center min-h-[140px] ${
          dragActive
            ? 'border-[#0D5BFF] bg-blue-50 dark:bg-blue-950/30'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <input 
          ref={fileInputRef}
          type="file" 
          className="hidden" 
          accept={explicitAccept}
          onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
        />

        {currentFileUrl ? (
          <div className="space-y-3">
            {previewImgSrc ? (
              <img 
                src={previewImgSrc} 
                alt="Uploaded" 
                onError={() => setRemoteImgError(true)}
                className="w-24 h-24 object-cover rounded-xl mx-auto shadow-sm"
                referrerPolicy="no-referrer"
              />
            ) : isPdfUrl || (localPreview && !localPreview.isImage) ? (
              <div className="w-16 h-16 bg-blue-50 dark:bg-blue-950/50 rounded-xl flex items-center justify-center mx-auto">
                <FileText className="w-8 h-8 text-[#0D5BFF]" />
              </div>
            ) : (
              <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/50 rounded-xl flex items-center justify-center mx-auto border border-emerald-200/70 dark:border-emerald-800/50">
                <ShieldCheck className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
              </div>
            )}
            <div className="flex items-center justify-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider">
              <CheckCircle className="w-4 h-4" />
              <span>{folder === 'nid' || folder === 'documents' ? 'Private Document Saved' : 'File Uploaded'}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Tap to replace file</p>
          </div>
        ) : (
          <div className="flex flex-col items-center text-slate-500 dark:text-slate-400">
             <div className="w-12 h-12 rounded-full bg-white dark:bg-slate-800 flex items-center justify-center mb-3 shadow-sm group-hover:scale-110 transition-transform border border-slate-100 dark:border-slate-700">
               <Upload className="w-5 h-5 group-hover:text-[#0D5BFF] transition-colors" />
             </div>
             <span className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">{label}</span>
             <p className="text-xs text-slate-500 dark:text-slate-400">Tap to choose JPG, PNG or PDF</p>
          </div>
        )}

        {isUploading && (
          <div className="absolute inset-0 bg-white/95 dark:bg-slate-950/95 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 rounded-2xl z-10">
             <Loader2 className="w-8 h-8 text-[#0D5BFF] animate-spin mb-3" />
             <div className="w-full max-w-[140px] h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mb-2">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${progress}%` }}
                  className="h-full bg-[#0D5BFF]"
                />
             </div>
             <span className="text-xs font-bold uppercase text-[#0B132B] dark:text-white">{Math.round(progress)}% Uploading</span>
          </div>
        )}
      </div>

      <AnimatePresence>
        {error && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="flex items-center justify-between gap-2 p-3 bg-rose-50 dark:bg-rose-950/50 rounded-xl border border-rose-200 dark:border-rose-800 overflow-hidden"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">{error}</p>
            </div>
            {lastFileRef.current && !isUploading && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (lastFileRef.current) handleUpload(lastFileRef.current);
                }}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
              >
                Retry
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
