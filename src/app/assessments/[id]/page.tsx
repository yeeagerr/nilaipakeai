import { Suspense } from "react";
import { AssessmentWorkspace } from "@/components/assessment/AssessmentWorkspace";

async function AssessmentContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AssessmentWorkspace id={id} />;
}

export default function AssessmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-8 text-sm text-slate-500">
          Memuat ruang kerja penilaian...
        </div>
      }
    >
      <AssessmentContent params={params} />
    </Suspense>
  );
}
