"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Image as ImageIcon, Paperclip, X } from "lucide-react";
import { formatBytes } from "@/lib/formatters";
import type { PasteAttachment } from "@/types/paste";

const imageTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);
const videoTypes = new Set(["video/mp4", "video/webm", "video/ogg"]);

export function canPreviewImage(type: string) {
  return imageTypes.has(type);
}

function useMediaSource<T extends HTMLImageElement | HTMLVideoElement>(blob: Blob) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return ref;
}

export function AttachmentImage({ blob, name, className }: { blob: Blob; name: string; className: string }) {
  const ref = useMediaSource<HTMLImageElement>(blob);
  // eslint-disable-next-line @next/next/no-img-element -- This file exists only in the browser.
  return <img ref={ref} alt={name} className={className} />;
}

function AttachmentVideo({ blob, name }: { blob: Blob; name: string }) {
  const ref = useMediaSource<HTMLVideoElement>(blob);
  return <video ref={ref} controls aria-label={name} className="max-h-96 w-full rounded-lg" />;
}

function ImageDialog({ blob, name, close, download }: { blob: Blob; name: string; close: () => void; download: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={name}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      className="m-auto max-h-[90vh] max-w-[min(90vw,64rem)] overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-0 backdrop:bg-black/85 backdrop:backdrop-blur-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <span className="truncate text-xs font-medium text-zinc-200">{name} ({formatBytes(blob.size)})</span>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Descargar imagen" onClick={download} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer">
            <Download className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Cerrar vista previa" onClick={close} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <AttachmentImage blob={blob} name={name} className="max-h-[82vh] w-auto object-contain" />
    </dialog>
  );
}

function AttachmentItem({ file, load }: { file: PasteAttachment; load: () => Promise<Blob> }) {
  const [preview, setPreview] = useState<Blob | null>(null);
  const [showImage, setShowImage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const isImage = canPreviewImage(file.type);
  const isVideo = videoTypes.has(file.type);
  const size = file.size ?? preview?.size;

  async function open(mode: "preview" | "download") {
    setError(false);
    setLoading(true);
    try {
      const blob = preview ?? await load();
      if (mode === "preview") {
        setPreview(blob);
        if (isImage) setShowImage(true);
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  const description = isImage
    ? size !== undefined ? formatBytes(size) : ""
    : [file.type, size !== undefined ? formatBytes(size) : ""].filter(Boolean).join(" · ");

  return (
    <li className="group min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      {isImage && (
        <button
          type="button"
          disabled={loading}
          aria-label={`Ver ${file.name}`}
          onClick={() => void open("preview")}
          className="block w-full overflow-hidden cursor-zoom-in disabled:cursor-wait"
        >
          {preview ? (
            <AttachmentImage blob={preview} name={file.name} className="h-52 w-full object-cover transition-transform group-hover:scale-[1.02]" />
          ) : (
            <span className="flex h-52 items-center justify-center text-sm text-zinc-400">{loading ? "Cargando…" : "Ver imagen"}</span>
          )}
        </button>
      )}
      <div className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${isImage ? "border-t border-zinc-800" : ""}`}>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-zinc-200" title={file.name}>{file.name}</p>
          {description && <p className="truncate text-[11px] text-zinc-500">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {isVideo && !preview && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void open("preview")}
              className="rounded-lg px-2 py-1.5 text-xs font-medium text-emerald-300 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
            >
              Ver video
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            aria-label={`Descargar ${file.name}`}
            onClick={() => void open("download")}
            className={isImage
              ? "rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer disabled:opacity-50"
              : "inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer disabled:opacity-50"}
          >
            <Download className="h-3.5 w-3.5" />
            {!isImage && (loading ? "Cargando…" : "Descargar")}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="px-3.5 pb-2.5 text-xs text-rose-300">No se pudo abrir el adjunto.</p>}
      {preview && isVideo && <AttachmentVideo blob={preview} name={file.name} />}
      {preview && showImage && (
        <ImageDialog blob={preview} name={file.name} close={() => setShowImage(false)} download={() => void open("download")} />
      )}
    </li>
  );
}

export function PasteAttachments({ files, load }: { files: PasteAttachment[]; load: (file: PasteAttachment) => Promise<Blob> }) {
  const groups = [
    { label: "Imágenes", icon: ImageIcon, iconClass: "text-emerald-400", grid: "gap-4 sm:grid-cols-2 lg:grid-cols-3", files: files.filter(file => canPreviewImage(file.type)) },
    { label: "Videos", icon: null, iconClass: "", grid: "gap-2.5", files: files.filter(file => videoTypes.has(file.type)) },
    { label: "Archivos adjuntos", icon: Paperclip, iconClass: "text-sky-400", grid: "gap-2.5 sm:grid-cols-2", files: files.filter(file => !canPreviewImage(file.type) && !videoTypes.has(file.type)) },
  ];
  return groups.map(({ label, icon: Icon, iconClass, grid, files }) => files.length > 0 && (
    <section key={label} className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-200">
        {Icon && <Icon className={`h-4 w-4 ${iconClass}`} />}
        {label} ({files.length})
      </h2>
      <ul className={`grid grid-cols-1 ${grid}`}>
        {files.map((file) => <AttachmentItem key={file.id} file={file} load={() => load(file)} />)}
      </ul>
    </section>
  ));
}
