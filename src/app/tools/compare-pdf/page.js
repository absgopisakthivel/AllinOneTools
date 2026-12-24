import ComparePdfTool from "./ComparePdfTool";

export const metadata = {
  title: "Compare PDF",
  description:
    "Compare two PDF documents side by side to highlight added, removed, and modified text and download a comparison report.",
};

export default function ComparePdfPage() {
  return <ComparePdfTool />;
}
