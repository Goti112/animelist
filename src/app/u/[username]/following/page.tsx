import type { Metadata } from "next";
import { PeoplePage } from "@/components/social/PeoplePage";

type Props = PageProps<"/u/[username]/following">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = (await params).username.toLowerCase();
  return { title: `People ${name} follows`, robots: { index: false } };
}

export default function FollowingPage({ params }: Props) {
  return <PeoplePage params={params} which="following" />;
}
