import { LecturasScreen } from "@/features/lecturas/components/LecturasScreen";
import { parseBookStatusFilter, parseLecturasTab } from "@/features/lecturas/constants";

export default async function LecturasPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  return (
    <LecturasScreen
      initialTab={parseLecturasTab(params.tab)}
      initialStatus={parseBookStatusFilter(params.status)}
      initialBookId={typeof params.book === "string" ? params.book : null}
    />
  );
}
