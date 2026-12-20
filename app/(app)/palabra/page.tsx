import { PalabraScreen } from "@/features/palabra/components/PalabraScreen";
import { parsePalabraTab } from "@/features/palabra/constants";

export default async function PalabraPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { tab } = await searchParams;
  return <PalabraScreen initialTab={parsePalabraTab(tab)} />;
}
