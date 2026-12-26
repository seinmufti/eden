import { GuidePage } from "@/components/GuidePage";
import { GUIDES } from "@/lib/guides";
import { pageMetadata } from "@/lib/site";

const guide = GUIDES.strangers;

export const metadata = pageMetadata(guide.path, guide.title, guide.description);

export default function Page() {
  return <GuidePage guide={guide} />;
}
