import { SharedRoutineWorkspace } from "@/features/routine-sharing/components/SharedRoutineWorkspace";

export default async function AcompanarTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedRoutineWorkspace token={token} />;
}
