import { Navbar } from "@/components/Navbar";
import { PasteEditor } from "@/components/PasteEditor";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <PasteEditor />
      </main>
    </div>
  );
}
