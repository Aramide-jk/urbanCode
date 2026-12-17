import { DetailWrapper } from "@/libs";

interface IProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDetailPage({ params }: IProps) {
  const { id } = await params;
  return <DetailWrapper slug={id} />;
}
