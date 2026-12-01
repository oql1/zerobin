"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Lock,
  Copy,
  Check,
  Download,
  Trash2,
  Flame,
  Clock,
  Eye,
  Code2,
  FileText,
  AlertTriangle,
  Plus,
} from "lucide-react";
import { getPaste, deletePaste } from "@/lib/api";
import { downloadAttachment } from "@/lib/attachments";
import { PasteAttachments } from "@/components/PasteAttachments";
import { decryptPaste } from "@/lib/crypto";
import { takeCreatedPaste } from "@/lib/creation";
import { CodeViewer } from "@/components/CodeViewer";
import {
  formatRelativeDate,
  formatRemainingTime,
} from "@/lib/formatters";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import type {
  EncryptedPasteEnvelope,
  PastePayload,
} from "@/types/paste";

interface PasteViewerProps {
  id: string;
}

export function PasteViewer({ id }: PasteViewerProps) {
  const [loading, setLoading] = useState(true);
  const [envelope, setEnvelope] = useState<EncryptedPasteEnvelope | null>(null);
  const [urlKey, setUrlKey] = useState("");
  const [notFound, setNotFound] = useState(false);

  const [password, setPassword] = useState("");
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);

  const [payload, setPayload] = useState<PastePayload | null>(null);
  const [burnedNotice, setBurnedNotice] = useState(false);
  const burnedAttachments = useRef(new Map<string, Blob>());
  const [isCreatorView, setIsCreatorView] = useState(false);
  const [viewMode, setViewMode] = useState<"rendered" | "raw">("rendered");
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const creator = useRef<{ id: string; isCreator: boolean; payload: PastePayload | null } | null>(null);

  const runDecryption = useCallback(
    async (
      env: EncryptedPasteEnvelope,
      key: string,
      pass?: string
    ): Promise<boolean> => {
      try {
        setIsDecrypting(true);
        setDecryptError(null);
        const decrypted = await decryptPaste({
          iv: env.iv,
          ciphertext: env.ciphertext,
          urlKey: key,
          salt: env.salt,
          password: pass,
        });
        if (env.burnAfterReading && !creator.current?.isCreator) {
          const files = new Map<string, Blob>();
          for (const file of decrypted.attachments ?? []) {
            files.set(file.id, await downloadAttachment(env.id, file, key));
          }
          await deletePaste(env.id, key);
          burnedAttachments.current = files;
          setBurnedNotice(true);
        }
        setPayload(decrypted);
        return true;
      } catch {
        if (!env.hasPassword) {
          setNotFound(true);
        } else {
          setDecryptError(
            "No se pudo descifrar el contenido. Verifica los datos e intenta de nuevo."
          );
        }
        return false;
      } finally {
        setIsDecrypting(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function init() {
      if (creator.current?.id !== id) {
        const result = takeCreatedPaste(id);
        creator.current = { id, ...result };
      }
      setLoading(true);
      setNotFound(false);
      const hash =
        typeof window !== "undefined"
          ? window.location.hash.replace(/^#/, "").trim()
          : "";
      setUrlKey(hash);

      const env = await getPaste(id, hash).catch(() => null);
      if (!active) return;

      if (!env || !hash) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      setEnvelope(env);
      setIsCreatorView(creator.current?.isCreator ?? false);
      setLoading(false);

      if (creator.current?.payload) {
        setPayload(creator.current.payload);
      } else if (!env.hasPassword) {
        await runDecryption(env, hash);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, [id, runDecryption]);

  const handleManualUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!envelope || !urlKey) {
      setNotFound(true);
      return;
    }
    await runDecryption(envelope, urlKey, password || undefined);
  };

  const handleCopyContent = async () => {
    if (!payload) return;
    await navigator.clipboard.writeText(payload.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 1800);
  };

  const handleDownloadText = () => {
    if (!payload) return;
    const ext = payload.format === "markdown" ? "md" : "txt";
    const blob = new Blob([payload.content], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${payload.title || `zerobin-${id}`}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBurnNow = async () => {
    await deletePaste(id, urlKey);
    // Reload the editor so Next.js does not restore its previous draft.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  };

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 p-12 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
        <p className="mt-4 text-sm text-zinc-400">
          Cargando paste...
        </p>
      </div>
    );
  }

  if (notFound || !envelope) {
    return (
      <div className="mx-auto w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-zinc-100">
          No se encontró
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          El contenido solicitado no está disponible o el enlace es inválido.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Crear un nuevo paste
        </Link>
      </div>
    );
  }

  // Needs password
  if (!payload) {
    return (
      <div className="mx-auto w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-100">
              Paste protegido con contraseña
            </h1>
            <p className="text-xs text-zinc-400">
              Ingresa la contraseña para abrirlo.
            </p>
          </div>
        </div>

        <form onSubmit={handleManualUnlock} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              Contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Ingresa la contraseña..."
              autoFocus
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {decryptError && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {decryptError}
            </p>
          )}

          <button
            type="submit"
            disabled={isDecrypting}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isDecrypting ? "Descifrando..." : "Descifrar contenido"}
          </button>
        </form>
      </div>
    );
  }

  const lines = payload.content.split("\n");

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      {burnedNotice && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-200">
          <Flame className="h-4 w-4 shrink-0 text-rose-400" />
          <span>
            <strong>Quemado al leer:</strong> Este paste ya fue eliminado del
            almacenamiento. Si cierras esta pestaña no podrás volver a abrirlo.
          </span>
        </div>
      )}

      {envelope.burnAfterReading && isCreatorView && !burnedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <Flame className="h-4 w-4 shrink-0" />
          Se eliminará después de la próxima lectura.
        </div>
      )}

      {/* Header Metadata & Actions */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base sm:text-lg font-semibold text-zinc-100">
              {payload.title || `Paste #${id}`}
            </h1>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <FileText className="h-3.5 w-3.5" />
              {payload.format === "code"
                ? `Código (${payload.language || "texto"})`
                : payload.format === "markdown"
                  ? "Markdown"
                  : "Texto plano"}
            </span>
            <span>Creado: {formatRelativeDate(envelope.createdAt)}</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {formatRemainingTime(envelope.expiresAt)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!burnedNotice && (
            <button type="button" onClick={handleCopyLink} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 cursor-pointer">
              {linkCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {linkCopied ? "Enlace copiado" : "Copiar enlace"}
            </button>
          )}
          {payload.format === "markdown" && (
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("rendered")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  viewMode === "rendered"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Renderizado
              </button>
              <button
                type="button"
                onClick={() => setViewMode("raw")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  viewMode === "raw"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Raw
              </button>
            </div>
          )}

          {payload.content && (
            <>
              <button
                type="button"
                onClick={handleCopyContent}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadText}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar
              </button>
            </>
          )}

          {!burnedNotice && (
            <button
              type="button"
              onClick={handleBurnNow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Eliminar
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {payload.content && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 overflow-hidden">
          {payload.format === "markdown" && viewMode === "rendered" ? (
            <div className="p-6">
              <MarkdownRenderer content={payload.content} />
            </div>
          ) : payload.format === "code" ? (
            <CodeViewer code={payload.content} language={payload.language} />
          ) : (
            <div className="overflow-x-auto bg-zinc-950/70 p-4 font-mono text-xs sm:text-sm">
              <table className="w-full border-collapse">
                <tbody>
                  {lines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-zinc-900/60">
                      <td className="w-10 select-none pr-4 text-right text-xs leading-6 text-zinc-600 align-top">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre-wrap break-words leading-6 text-zinc-200">
                        {line || " "}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(payload.attachments?.length ?? 0) > 0 && (
        <PasteAttachments
          files={payload.attachments ?? []}
          load={async (file) => burnedAttachments.current.get(file.id) ?? downloadAttachment(id, file, urlKey)}
        />
      )}

    </div>
  );
}
