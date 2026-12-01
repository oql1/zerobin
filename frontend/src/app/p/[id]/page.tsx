import { Suspense } from "react";
import { Navbar } from "@/components/Navbar";
import { PasteViewer } from "@/components/PasteViewer";

async function PasteViewerLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PasteViewer id={id} />;
}

export default function PastePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <Suspense
          fallback={
            <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 p-12 text-center">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
              <p className="mt-4 text-sm text-zinc-400">Cargando paste...</p>
            </div>
          }
        >
          <PasteViewerLoader params={params} />
        </Suspense>
      </main>
    </div>
  );
}
