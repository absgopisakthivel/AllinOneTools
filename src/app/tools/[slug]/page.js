
import { notFound } from "next/navigation";
import Message from "@/components/Message";
import PDFConverter from "@/components/PDFConverter";
import { tools } from "@/data/tools";

const find = async (params) => {
  const { slug } = await params;
  return tools.find((t) => t.id === slug);
};

export const generateStaticParams = () =>
  tools
    .filter((t) => t.status !== "live")
    .map((t) => ({ slug: t.id }));

export async function generateMetadata({ params }) {
  const t = await find(params);

  return {
    title: t?.name,
    description: t?.description,
  };
}

export default async function ToolPage({ params }) {
  const t = await find(params);

  if (!t) notFound();

  if (t.id === "pdf-converter") {
    return <PDFConverter />;
  }

  return (
    <Message title={`${t.name} is coming soon`}>
      {t.description} This tool is not available yet.
    </Message>
  );
}