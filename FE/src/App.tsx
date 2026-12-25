// File: src/App.tsx
import { QueryProvider } from "@/app/providers/query-provider";
import { Routes } from "@/app/routes";
import { Toaster } from "@/components/ui/toaster";

export default function App() {
  return (
    <QueryProvider>
      <Routes />
      <Toaster />
    </QueryProvider>
  );
}
