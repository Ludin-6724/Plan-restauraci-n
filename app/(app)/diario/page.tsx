import { DiarioScreen } from "@/features/diario/components/DiarioScreen";
import { parseDiarioTab } from "@/features/diario/constants";

export default async function DiarioPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const rawDate = typeof params.date === "string" ? params.date : null;
  return (
    <DiarioScreen
      initialDate={rawDate}
      initialTab={parseDiarioTab(params.tab)}
    />
  );
}
