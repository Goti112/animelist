import type { Metadata } from "next";
import { PeoplePage } from "@/components/social/PeoplePage";

type Props = PageProps<"/u/[username]/followers">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = (await params).username.toLowerCase();
  return { title: `People who follow ${name}`, robots: { index: false } };
}

export default function FollowersPage({ params }: Props) {
  return <PeoplePage params={params} which="followers" />;
}
