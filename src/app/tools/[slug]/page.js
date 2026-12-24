
import { notFound } from "next/navigation";
import Message from "@/components/Message";
import PDFConverter from "@/components/PDFConverter";
import CompressPDF from "@/components/CompressPDF";
import PageNumber from "@/components/PageNumber";
import ImageConverter from "@/components/ImageConverter";
import PDFSplitter from "@/components/PDFSplitter";
import { tools } from "@/data/tools";

const find = async (params) => {
  const { slug } = await params;
  return tools.find((tool) => tool.id === slug);
};

export const generateStaticParams = () =>
  tools.map((tool) => ({
    slug: tool.id,
  }));

export async function generateMetadata({ params }) {
  const tool = await find(params);

  return {
    title: tool?.name || "Tool Not Found",
    description: tool?.description || "AllinOneTools",
  };
}

export default async function ToolPage({ params }) {
  const tool = await find(params);

  if (!tool) {
    notFound();
  }

  if (tool.id === "pdf-converter") {
    return <PDFConverter />;
  }

  if (tool.id === "compress-pdf") {
    return <CompressPDF />;
  }

  if (tool.id === "page-number") {
    return <PageNumber />;
  }

  if (tool.id === "image-converter") {
    return <ImageConverter />;
  }

  if (tool.id === "pdf-splitter") {
    return <PDFSplitter />;
  }

  return (
    <Message title={`${tool.name} is coming soon`}>
      {tool.description} This tool is not available yet.
    </Message>
  );
}
