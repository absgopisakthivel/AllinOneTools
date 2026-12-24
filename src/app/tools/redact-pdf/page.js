import RedactPdfTool from "./RedactPdfTool";

export const metadata = {
  title: "Redact PDF",
  description:
    "Permanently remove confidential text, names, emails, phone numbers, and bank details from PDF documents.",
};

export default function RedactPdfPage() {
  return <RedactPdfTool />;
}
