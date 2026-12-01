"use client";

import Link from "next/link";
import { useState } from "react";
import { ShieldCheck, Plus, Info, X, Lock, KeyRound, ServerOff } from "lucide-react";
import { isRemoteApiConfigured } from "@/lib/api";

export function Navbar() {
  const [showInfo, setShowInfo] = useState(false);
  const remote = isRemoteApiConfigured();

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-semibold tracking-tight text-zinc-100 hover:text-white transition-colors"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <span className="text-base font-bold">ZeroBin</span>
            </Link>

          </div>

          <div className="flex items-center gap-2.5">
            {!remote && (
              <span
                className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300"
                title="Almacenamiento cifrado local (IndexedDB) para pruebas sin backend"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Modo Local Demo
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowInfo(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
            >
              <Info className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cómo funciona</span>
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo Paste
            </Link>
          </div>
        </div>
      </header>

      {showInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShowInfo(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-zinc-100 font-semibold">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                Arquitectura Zero-Knowledge
              </div>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-sm text-zinc-300">
              <div className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                <Lock className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
                <div>
                  <p className="font-medium text-zinc-100">
                    Cifrado 100% en tu navegador
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Notas y código se cifran con{" "}
                    <code className="text-emerald-300">AES-256-GCM</code> usando
                    Web Crypto API antes de salir de tu dispositivo.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                <KeyRound className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
                <div>
                  <p className="font-medium text-zinc-100">
                    La clave vive en el #hash de la URL
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Los navegadores nunca envían el fragmento{" "}
                    <code className="text-amber-300">#clave</code> al servidor.
                    Si agregas contraseña, se combina con{" "}
                    <code className="text-amber-300">PBKDF2 + HKDF</code>.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                <ServerOff className="h-5 w-5 shrink-0 text-sky-400 mt-0.5" />
                <div>
                  <p className="font-medium text-zinc-100">
                    El servidor nunca ve texto plano
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Solo recibe <code className="text-sky-300">ciphertext</code>,{" "}
                    <code className="text-sky-300">iv</code>,{" "}
                    <code className="text-sky-300">salt</code> y fecha de
                    expiración.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
