"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  ImagePlus,
  Paperclip,
  Trash2,
  Eye,
  EyeOff,
  Flame,
  Clock,
  FileCode2,
  FileText,
  SplitSquareHorizontal,
  AlertCircle,
} from "lucide-react";
import { encryptPaste, toBase64Url } from "@/lib/crypto";
import { attachmentsEnabled, uploadAttachments, validAttachmentSelection } from "@/lib/attachments";
import { rememberCreatedPaste } from "@/lib/creation";
import { computeExpiresAt, createPaste, deletePaste } from "@/lib/api";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { AttachmentImage, canPreviewImage } from "@/components/PasteAttachments";
import { formatBytes } from "@/lib/formatters";
import { CodeEditor } from "@/components/CodeEditor";
import type {
  ExpirationOption,
  PasteFormat,
} from "@/types/paste";

const EXPIRATION_OPTIONS: { value: ExpirationOption; label: string }[] = [
  { value: "10m", label: "10 minutos" },
  { value: "1h", label: "1 hora" },
  { value: "24h", label: "24 horas" },
  { value: "7d", label: "7 días" },
  { value: "30d", label: "30 días" },
  { value: "never", label: "Sin expiración" },
];

const CODE_LANGUAGES = [
  "typescript",
  "javascript",
  "go",
  "python",
  "sql",
  "bash",
  "json",
  "html",
  "css",
  "rust",
  "java",
];

export function PasteEditor() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [format, setFormat] = useState<PasteFormat>("markdown");
  const [language, setLanguage] = useState("typescript");
  const [expiration, setExpiration] = useState<ExpirationOption>("24h");
  const [burnAfterReading, setBurnAfterReading] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [editorTab, setEditorTab] = useState<"write" | "preview" | "split">(
    "write"
  );
  const [isEncrypting, setIsEncrypting] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const [allowAttachments, setAllowAttachments] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setTitle("");
    setContent("");
    setFormat("markdown");
    setLanguage("typescript");
    setExpiration("24h");
    setBurnAfterReading(false);
    setPassword("");
    setShowPassword(false);
    setEditorTab("write");
    setFiles([]);
    setError(null);
    if (fileInput.current) {
      fileInput.current.value = "";
    }
  };

  const addFiles = (incoming: File[]) => {
    if (submitting.current || incoming.length === 0) return;
    const selected = [...files, ...incoming];
    if (!validAttachmentSelection(selected)) {
      setError("Puedes adjuntar hasta 3 archivos y 25 MiB en total.");
      return;
    }
    setError(null);
    setFiles(selected);
  };

  useEffect(() => {
    let active = true;
    void attachmentsEnabled().then((enabled) => {
      if (active) setAllowAttachments(enabled);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const handleShortcut = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.key !== "Enter" ||
      (!event.ctrlKey && !event.metaKey) ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }

    event.preventDefault();
    if (!event.repeat && !submitting.current) {
      event.currentTarget.requestSubmit();
    }
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);

    if (!content.trim() && files.length === 0) {
      setError("Escribe una nota antes de crear el enlace.");
      return;
    }

    submitting.current = true;
    setIsEncrypting(true);

    try {
      const urlKey = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
      const attachments = await uploadAttachments(files, urlKey);
      const payload = {
        version: 2 as const,
        title: title.trim() || undefined,
        format,
        language: format === "code" ? language : undefined,
        content,
        ...(attachments.length > 0 ? { attachments } : {}),
      };
      const encrypted = await encryptPaste(payload, password, urlKey);

      const envelope = await createPaste({
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
        salt: encrypted.salt,
        hasPassword: encrypted.hasPassword,
        expiresAt: computeExpiresAt(expiration),
        burnAfterReading,
        ...(attachments.length > 0 ? { attachmentIds: attachments.map((file) => file.id) } : {}),
      }, encrypted.urlKey);

      try {
        rememberCreatedPaste(envelope.id, payload);
      } catch {
        await deletePaste(envelope.id, encrypted.urlKey).catch(() => {});
        throw new Error("No se pudo abrir el paste. Comprueba que el almacenamiento del navegador esté habilitado.");
      }
      resetForm();
      router.replace(`/p/${envelope.id}#${encrypted.urlKey}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ocurrió un error al cifrar el contenido."
      );
    } finally {
      submitting.current = false;
      setIsEncrypting(false);
    }
  };

  return (
    <form
      onSubmit={handleCreate}
      onKeyDown={handleShortcut}
      className="mx-auto w-full max-w-6xl space-y-4"
    >
      {/* Top Options Bar (PrivateBin / Pastebin style) */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {/* Format */}
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            <FileText className="h-3.5 w-3.5 text-emerald-400" />
            Formato
          </label>
          <div className="flex gap-1.5">
            <select
              value={format}
              onChange={(e) => {
                const next = e.target.value as PasteFormat;
                setFormat(next);
                if (next !== "markdown" && editorTab !== "write") {
                  setEditorTab("write");
                }
              }}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="markdown">Markdown</option>
              <option value="plain">Texto plano</option>
              <option value="code">Código</option>
            </select>

            {format === "code" && (
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-28 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {CODE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Expiration */}
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            Expiración
          </label>
          <select
            value={expiration}
            onChange={(e) => setExpiration(e.target.value as ExpirationOption)}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
          >
            {EXPIRATION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Optional Password */}
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            <Lock className="h-3.5 w-3.5 text-amber-400" />
            Contraseña (opcional)
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Sin contraseña"
              autoComplete="new-password"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-2.5 pr-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Burn After Reading */}
        <div className="flex flex-col justify-end">
          <label className="flex h-[34px] items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-300 cursor-pointer hover:border-zinc-700 transition-colors">
            <span className="flex items-center gap-1.5">
              <Flame
                className={`h-3.5 w-3.5 ${
                  burnAfterReading ? "text-rose-400" : "text-zinc-500"
                }`}
              />
              Quemar al leer
            </span>
            <input
              type="checkbox"
              checked={burnAfterReading}
              onChange={(e) => setBurnAfterReading(e.target.checked)}
              className="h-4 w-4 accent-rose-500 rounded cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Main Editor Card */}
      <div
        className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden shadow-xl"
        onPaste={(event) => {
          if (!allowAttachments || submitting.current || !(event.target instanceof HTMLTextAreaElement)) return;
          const images = Array.from(event.clipboardData.files).filter((file) => canPreviewImage(file.type));
          if (!images.length) return;
          event.preventDefault();
          addFiles(images);
        }}
      >
        {/* Title + Editor Mode Tabs */}
        <div className="flex flex-col gap-2 border-b border-zinc-800 bg-zinc-900/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título opcional (también se cifra)..."
            className="w-full sm:max-w-md bg-transparent text-sm font-medium text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />

          {format === "markdown" && (
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setEditorTab("write")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  editorTab === "write"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Escribir
              </button>
              <button
                type="button"
                onClick={() => setEditorTab("preview")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  editorTab === "preview"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Vista previa
              </button>
              <button
                type="button"
                onClick={() => setEditorTab("split")}
                className={`hidden md:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  editorTab === "split"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <SplitSquareHorizontal className="h-3.5 w-3.5" />
                Dividido
              </button>
            </div>
          )}
        </div>

        {/* Editor / Markdown Preview */}
        {format === "code" ? (
          <CodeEditor
            value={content}
            onChange={setContent}
            language={language}
            placeholder="Escribe o pega aquí tu código..."
          />
        ) : (
          <div
            className={`grid ${
              editorTab === "split" && format === "markdown"
                ? "md:grid-cols-2 md:divide-x md:divide-zinc-800"
                : "grid-cols-1"
            }`}
          >
            {(editorTab === "write" || editorTab === "split") &&
              (format === "markdown" ? (
                <CodeEditor
                  value={content}
                  onChange={setContent}
                  language="markdown"
                  placeholder="# Escribe tu nota en Markdown..."
                />
              ) : (
                <CodeEditor
                  value={content}
                  onChange={setContent}
                  language="plaintext"
                  placeholder="Pega aquí tu texto privado..."
                />
              ))}

            {(editorTab === "preview" || editorTab === "split") &&
              format === "markdown" && (
                <div className="min-h-[360px] max-h-[600px] overflow-y-auto bg-zinc-950/30 p-5">
                  {content.trim() ? (
                    <MarkdownRenderer content={content} />
                  ) : (
                    <p className="text-sm italic text-zinc-600">
                      Nada que previsualizar aún...
                    </p>
                  )}
                </div>
              )}
          </div>
        )}

        {allowAttachments && (
          <div
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = isEncrypting ? "none" : "copy";
              if (!isEncrypting) setIsDragging(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setIsDragging(false);
              }
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              setIsDragging(false);
              addFiles(Array.from(event.dataTransfer.files));
            }}
            className={`border-t border-zinc-800 p-4 transition-colors ${
              isDragging ? "bg-emerald-500/10 border-emerald-500/40" : "bg-zinc-900/40"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <ImagePlus className="h-4 w-4 text-emerald-400" />
                <span>Imágenes y archivos adjuntos</span>
              </div>
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                disabled={isEncrypting}
                onChange={(event) => {
                  addFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = "";
                }}
              />
              <button
                type="button"
                disabled={isEncrypting}
                onClick={() => fileInput.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Paperclip className="h-3.5 w-3.5" />
                Adjuntar archivos / imágenes
              </button>
            </div>
            {files.length > 0 && (
              <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {files.map((file, index) => (
                  <li key={index} className="flex min-w-0 items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5">
                    {canPreviewImage(file.type) ? (
                      <AttachmentImage blob={file} name={file.name} className="h-11 w-11 shrink-0 rounded-lg border border-zinc-800 object-cover" />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400">
                        <Paperclip className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-zinc-200">{file.name}</p>
                      <p className="text-[11px] text-zinc-500">{formatBytes(file.size)}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isEncrypting}
                      aria-label={`Quitar ${file.name}`}
                      title="Quitar adjunto"
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                      onClick={() => setFiles((current) => current.filter((_, position) => position !== index))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Submit Bar */}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isEncrypting}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-emerald-500/10 hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Lock className="h-4 w-4" />
          {isEncrypting ? "Creando enlace..." : "Crear enlace"}
          {!isEncrypting && (
            <kbd aria-hidden="true" className="ml-1 rounded-md bg-zinc-950/10 px-1.5 py-0.5 text-xs">
              Ctrl / ⌘ + Enter
            </kbd>
          )}
        </button>
      </div>
    </form>
  );
}
