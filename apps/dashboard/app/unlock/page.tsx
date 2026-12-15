import { Suspense } from "react";
import { UnlockScreen } from "@/components/UnlockScreen";

// `useSearchParams` (for ?next=) needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <UnlockScreen />
    </Suspense>
  );
}
